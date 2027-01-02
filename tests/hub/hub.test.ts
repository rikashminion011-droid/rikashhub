import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isLocked, lockText, newKey, openKey, unlockText, wrapKey } from "@/features/documents/lock";
import { ensureUserSetup } from "@/features/expenses/server/service";
import type { HubRow } from "@/features/hub/model";
import { deleteItem, listItems, readFile, saveFile, saveItem } from "@/features/hub/server/service";
import { goalFolders, goalPercent, goalsUnder, pathName } from "@/features/milestones/model";
import { balanceWidget, savingsWidget } from "@/features/native-app/server/service";
import { NOTIFY_KINDS, deliveryOf, notifySchema } from "@/features/notify/model";
import { syncMade } from "@/features/notify/server/sync";
import { emiPlan, monthlyAmount } from "@/features/quick-pay/emi";
import { nextRepeatDay } from "@/features/reminders/model";
import { alarmRings, wakeResult, type AlarmRow } from "@/features/sleep/alarms";
import { comingRings, startNap, stopRing } from "@/features/sleep/server/alarms";
import { startTestDatabase, type TestDatabase } from "../db/test-database";

const user = { id: "00000000-0000-4000-8000-0000000000a1", email: "hub@example.com", name: "Hub" };
const other = { id: "00000000-0000-4000-8000-0000000000a2", email: "hub2@example.com", name: "Hub 2" };

describe("the kept records of the newer pages", () => {
  let t: TestDatabase;
  beforeAll(async () => {
    t = await startTestDatabase();
    await ensureUserSetup(t.prisma, user);
    await ensureUserSetup(t.prisma, other);
  }, 120_000);
  afterAll(() => t?.close());
  const folder = (name: string, parentId: string | null = null) => saveItem(t.prisma, user.id, { kind: "folder", id: null, parentId, data: { name } });
  const goal = (name: string, parentId: string, more: object = {}) => saveItem(t.prisma, user.id, { kind: "goal", id: null, parentId, data: { name, ...more } });

  it("keeps folders in folders, with folders or goals in one but never both", async () => {
    const life = await folder("Life");
    const travel = await folder("Travel", life);
    const g = await goal("Munnar", travel, { type: "TRIP", steps: [{ id: "1", text: "Book", done: true }, { id: "2", text: "Pack", done: false }] });
    await expect(goal("Bike", life)).rejects.toThrow("holds folders");
    await expect(folder("Hills", travel)).rejects.toThrow("holds goals");
    await expect(saveItem(t.prisma, user.id, { kind: "folder", id: life, parentId: travel, data: { name: "Life" } })).rejects.toThrow();
    await expect(goal("Nowhere", other.id)).rejects.toThrow("no longer exists");

    const rows = (await listItems(t.prisma, user.id, "folder", "goal")) as HubRow[];
    expect(pathName(rows, travel)).toBe("Life › Travel");
    expect(goalsUnder(rows, life).map((x) => x.id)).toEqual([g]);
    expect(goalPercent(goalsUnder(rows, life)[0]!.data)).toBe(50);
    expect(goalFolders(rows).map((f) => f.id)).toEqual([travel]);
    await deleteItem(t.prisma, other.id, life);
    expect(await listItems(t.prisma, user.id, "goal")).toHaveLength(1);
    await deleteItem(t.prisma, user.id, life);
    expect(await listItems(t.prisma, user.id, "folder", "goal")).toEqual([]);
  });

  it("keeps one look for each challenge", async () => {
    const refId = "00000000-0000-4000-8000-0000000000c1";
    const first = await saveItem(t.prisma, user.id, { kind: "challenge", id: null, refId, data: { look: "HABITS" } });
    const again = await saveItem(t.prisma, user.id, { kind: "challenge", id: null, refId, data: { look: "GENERAL" } });
    expect(again).toBe(first);
    expect(await listItems(t.prisma, user.id, "challenge")).toHaveLength(1);
  });

  it("never keeps a hidden detail as it reads, and opens it only with the PIN", async () => {
    const type = await saveItem(t.prisma, user.id, { kind: "docType", id: null, data: { name: "ID", fields: [{ id: "n", name: "Number", type: "secret" }] } });
    const doc = (value: string) => saveItem(t.prisma, user.id, { kind: "doc", id: null, parentId: type, data: { name: "Licence", values: { n: value } } });
    await expect(doc("1234")).rejects.toThrow("not locked");
    const key = await newKey();
    const check = await wrapKey(key, "secret1");
    const locked = await lockText(key, "1234");
    expect(isLocked(locked)).toBe(true);
    expect(locked).not.toContain("1234");
    await doc(locked);
    expect(await openKey(check, "secret2")).toBeNull();
    const opened = (await openKey(check, "secret1"))!;
    expect(await unlockText(opened, locked)).toBe("1234");
    // A changed PIN still opens what was locked before.
    expect(await unlockText((await openKey(await wrapKey(opened, "another"), "another"))!, locked)).toBe("1234");
  });

  it("opens a file only for its owner and refuses one that is not what it says", async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
    const id = await saveFile(t.prisma, user.id, { name: "a.png", mime: "image/png", bytes: png });
    expect((await readFile(t.prisma, user.id, id))?.name).toBe("a.png");
    expect(await readFile(t.prisma, other.id, id)).toBeNull();
    await expect(saveFile(t.prisma, user.id, { name: "x.png", mime: "image/png", bytes: new TextEncoder().encode("<script>") })).rejects.toThrow();
  });

  it("rings a nap until it is stopped, then counts it as sleep", async () => {
    const start = new Date("2027-01-04T08:00:00Z");
    const nap = await startNap(t.prisma, user.id, 20, "harp", start);
    expect((await comingRings(t.prisma, user.id, 7, start)).map((r) => [r.itemId, r.sound])).toEqual([[nap, "harp"]]);
    await stopRing(t.prisma, user.id, nap, new Date("2027-01-04T08:21:00Z"));
    expect(await comingRings(t.prisma, user.id, 7, start)).toEqual([]);
    expect(await t.prisma.sleepSession.findFirst({ where: { userId: user.id } })).toMatchObject({ durationMinutes: 21 });
  });

  it("reminds before an EMI until it is paid", async () => {
    const data = { name: "Phone", amountPaise: 12_000_00, months: 3, interest: 0, firstDate: "2027-02-10", paid: [] as number[] };
    const id = await saveItem(t.prisma, user.id, { kind: "emi", id: null, data });
    const now = new Date("2027-01-04T06:00:00Z");
    const settings = notifySchema.parse({});
    const made = () => t.prisma.userReminder.findMany({ where: { userId: user.id, sourceType: "emi", deletedAt: null } });
    await syncMade(t.prisma, user.id, settings, true, now);
    expect((await made())[0]).toMatchObject({ title: "Phone: EMI 1 of 3", dueAt: new Date("2027-02-09T04:30:00Z") });
    await saveItem(t.prisma, user.id, { kind: "emi", id, data: { ...data, paid: [1] } });
    await syncMade(t.prisma, user.id, settings, true, now);
    expect((await made()).map((r) => r.title)).toEqual(["Phone: EMI 2 of 3"]);
  });

  it("answers the Balances and My Savings widgets", async () => {
    expect((await balanceWidget(t.prisma, user.id)).totalPaise).toBe(0);
    expect(await savingsWidget(t.prisma, user.id)).toEqual({ totalPaise: 0, leftPaise: 0, rows: [] });
  });
});

describe("EMI", () => {
  it("works out interest on what is owed, GST on the interest, and clears the last month", () => {
    const e = { amountPaise: 12_000_00, months: 12, interest: 12, gst: 18, monthlyPaise: null, firstDate: "2027-01-31", paid: [1] };
    expect(monthlyAmount(e.amountPaise, 12, 12)).toBe(1066_19);
    const p = emiPlan(e);
    expect(p.months[0]).toMatchObject({ interestPaise: 120_00, gstPaise: 21_60, totalPaise: 1066_19 + 21_60, paid: true });
    expect(p.months.at(-1)!.balancePaise).toBe(0);
    expect(p.months.reduce((s, m) => s + m.principalPaise, 0)).toBe(e.amountPaise);
    expect(p.months[1]!.date).toBe("2027-02-28");
    expect(p.next?.number).toBe(2);
  });
});

describe("alarms and repeats", () => {
  it("rings on its weekdays, in Indian time", () => {
    const alarm = { id: "a", data: { name: "Gym", time: "05:30", weekdays: [1, 3], date: null, sound: "siren", vibrate: true, on: true } } as Pick<AlarmRow, "id" | "data">;
    expect(alarmRings(alarm, new Date("2027-01-03T12:00:00Z"), 7).map((r) => r.at)).toEqual(["2027-01-04T00:00:00.000Z", "2027-01-06T00:00:00.000Z"]);
    expect(alarmRings({ ...alarm, data: { ...alarm.data, on: false } }, new Date(), 7)).toEqual([]);
  });
  it("says how late a wake-up was", () => {
    expect(wakeResult("2027-01-04T00:00:00Z", "2027-01-04T00:30:00Z").state).toBe("late");
    expect(wakeResult("2027-01-04T00:00:00Z", "2027-01-04T00:03:00Z").state).toBe("on-time");
  });
  it("repeats on chosen dates, weekdays or every few days", () => {
    expect(nextRepeatDay("2027-01-04", "DATES:5,20", "2027-01-05")).toBe("2027-01-20");
    expect(nextRepeatDay("2027-01-04", "WEEKDAYS:1,5", "2027-01-04")).toBe("2027-01-08");
    expect(nextRepeatDay("2027-01-04", "EVERY:3", "2027-01-04")).toBe("2027-01-07");
  });
  it("lets a high priority activity through even when its kind is off", () => {
    const s = notifySchema.parse({});
    s.planner.on = false;
    expect(deliveryOf("planner", s).on).toBe(false);
    expect(deliveryOf("planner", s, true)).toMatchObject({ on: true, popup: true });
    expect(NOTIFY_KINDS).toContain("milestones");
  });
});
