import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { createHabit, loadHabits, saveChallenge } from "@/features/habits/server/service";
import { istDateOf } from "@/features/quick-pay/datetime";
import { getSettings, saveSettingsSection } from "@/features/quick-pay/server/prefs";
import { getQuickPayOptions, addSubCategory } from "@/features/quick-pay/server/settings";
import type { PageAccess } from "@/features/users/plans";
import { startTestDatabase, type TestDatabase } from "../db/test-database";

const signedIn = vi.hoisted(() => ({ user: null as { id: string; email: string; name: null } | null, access: { plan: "VIP", allPages: true, pages: [], status: "ACTIVE" } as PageAccess & { status: string }, db: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/db/prisma", () => ({ getPrisma: () => signedIn.db }));
vi.mock("@/lib/auth/session", () => ({ getCurrentUser: async () => signedIn.user, requireUser: async () => signedIn.user, accessOf: async () => signedIn.access }));

import { POST } from "@/app/api/app/route";

const ask = async (body: unknown, headers: Record<string, string> = { "x-my-hub-app": "1" }) => {
  const res = await POST(new NextRequest("https://hub.test/api/app", { method: "POST", headers, body: JSON.stringify(body) }));
  return { status: res.status, body: await res.json() };
};

describe("what the phone widgets ask for", () => {
  let t: TestDatabase;
  const user = { id: randomUUID(), email: "w@test.dev", name: null };
  beforeAll(async () => {
    t = await startTestDatabase();
    await ensureUserSetup(t.prisma, user);
    signedIn.db = t.prisma;
  }, 60_000);
  afterAll(() => t.close());
  beforeEach(() => {
    signedIn.user = user;
    signedIn.access = { plan: "VIP", allPages: true, pages: [], status: "ACTIVE" };
  });

  it("answers only the app, only when signed in, and only for pages in the plan", async () => {
    expect((await ask({ do: "balances" }, {})).status).toBe(403);
    signedIn.user = null;
    expect((await ask({ do: "balances" })).status).toBe(401);
    signedIn.user = user;
    expect((await ask({ do: "nonsense" })).status).toBe(400);
    signedIn.access = { plan: "USER", allPages: false, pages: ["/food"], status: "ACTIVE" };
    expect((await ask({ do: "payment" })).status).toBe(403);
    expect((await ask({ do: "food" })).status).toBe(200);
  });

  it("saves a payment once, offers it as a one-tap button after two, moves the balance, and undoes it", async () => {
    const options = await getQuickPayOptions(t.prisma, user.id);
    const accountId = options.banks[0]!.id;
    const first = { do: "save-payment", requestId: randomUUID(), type: "DEBIT", amount: "20", reason: "Tea", accountId };
    const saved = await ask(first);
    expect(saved.body).toMatchObject({ ok: true, amountPaise: 2000, duplicate: false });
    expect((await ask(first)).body).toMatchObject({ ok: true, id: saved.body.id, duplicate: true });
    expect((await ask({ do: "payment" })).body).toMatchObject({ accountId, favourites: [] });

    const again = await ask({ ...first, requestId: randomUUID(), reason: "tea" });
    expect((await ask({ do: "payment" })).body.favourites).toMatchObject([{ reason: "tea", amountPaise: 2000, accountId }]);
    expect((await ask({ do: "undo-payment", id: again.body.id })).body.ok).toBe(true);
    expect((await ask({ do: "payment" })).body.favourites).toEqual([]);
    expect(await t.prisma.transaction.count({ where: { userId: user.id, deletedAt: null } })).toBe(1);
    expect((await ask({ ...first, requestId: randomUUID(), amount: "abc" })).body.ok).toBe(false);
  });

  it("puts the Debt on Office for an Office payment, as Quick Entry does", async () => {
    const before = await getQuickPayOptions(t.prisma, user.id);
    const office = before.categories.find((c) => c.name.toLowerCase() === "office")?.id ?? (await t.prisma.transactionCategory.create({ data: { userId: user.id, name: "Office", type: "EXPENSE", keywords: [] } })).id;
    if (!before.persons.some((p) => p.name.toLowerCase() === "office")) await t.prisma.expenseParty.create({ data: { userId: user.id, name: "Office", nameKey: "office" } });
    const sub = await addSubCategory(t.prisma, user.id, { mainId: office, name: "Widget parts" });
    const { body } = await ask({ do: "save-payment", requestId: randomUUID(), type: "DEBIT", amount: "50", reason: "Cable", accountId: before.banks[0]!.id, categoryId: sub });
    expect(await t.prisma.transaction.findUniqueOrThrow({ where: { id: body.id } })).toMatchObject({ splitKind: "DEBT", categoryId: sub });
  });

  it("answers a reminder from the phone's pop-up, and Completed pressed twice moves a repeating one only once", async () => {
    const make = (repeat: string) => t.prisma.userReminder.create({ data: { userId: user.id, title: "Water", dueAt: new Date(Date.now() - 60_000), repeat } });
    const row = (id: string) => t.prisma.userReminder.findUniqueOrThrow({ where: { id } });
    const once = await make("NONE");
    const snoozed = await ask({ do: "reminder-snooze", reminderId: once.id, minutes: 10 });
    const until = (await row(once.id)).snoozedUntil!.getTime();
    expect(until - Date.now()).toBeGreaterThan(9 * 60_000);
    expect(snoozed.body.reminders).toMatchObject({ alerts: [{ reminderId: once.id, title: "Water", at: until }], snoozeMinutes: [5, 10, 30, 60] });
    await t.prisma.userReminder.update({ where: { id: once.id }, data: { snoozedUntil: new Date(Date.now() - 1000) } });
    expect((await ask({ do: "reminder-decline", reminderId: once.id })).body.reminders.alerts).toEqual([]);
    expect(await row(once.id)).toMatchObject({ status: "ACTIVE", dismissedAt: expect.any(Date) });
    await ask({ do: "reminder-done", reminderId: once.id });
    expect((await row(once.id)).status).toBe("COMPLETED");

    const daily = await make("DAILY");
    await ask({ do: "reminder-done", reminderId: daily.id });
    const next = (await row(daily.id)).dueAt;
    expect(next.getTime()).toBeGreaterThan(Date.now());
    expect((await ask({ do: "reminder-done", reminderId: daily.id })).body.ok).toBe(true);
    expect((await row(daily.id)).dueAt).toEqual(next);
    expect((await ask({ do: "reminder-done", reminderId: randomUUID() })).body.ok).toBe(false);
    signedIn.access = { plan: "USER", allPages: false, pages: ["/food"], status: "ACTIVE" };
    expect((await ask({ do: "reminder-done", reminderId: daily.id })).status).toBe(403);
  });

  it("saves a meal, remembers it for next time, and undoes it", async () => {
    const saved = await ask({ do: "save-food", requestId: randomUUID(), meal: "TIFFIN", notes: "Idli" });
    expect(saved.body.ok).toBe(true);
    expect(saved.body.amountPaise).toBeGreaterThan(0);
    expect((await ask({ do: "food" })).body.recent).toEqual({ TIFFIN: ["Idli"], LUNCH: [], DINNER: [] });
    expect((await ask({ do: "undo-food", id: saved.body.id })).body.ok).toBe(true);
    expect((await ask({ do: "food" })).body.recent.TIFFIN).toEqual([]);
  });

  it("saves Nil without an amount, tells the box your word for it, and does not offer it as a food", async () => {
    const saved = await ask({ do: "save-food", requestId: randomUUID(), meal: "DINNER", notes: "Nil" });
    expect(saved.body).toMatchObject({ ok: true, amountPaise: 0 });
    expect((await ask({ do: "food" })).body).toMatchObject({ nilLabel: "Nil", recent: { DINNER: [] } });
  });

  it("reads the balances", async () => {
    const { body } = await ask({ do: "balances" });
    expect(body.ok).toBe(true);
    expect(body.totalPaise).toBe(body.rows.reduce((s: number, r: { amountPaise: number }) => s + r.amountPaise, 0));
  });

  it("reads the Monthly Due figures ticked in Settings, only with that page in the plan", async () => {
    const all = (await ask({ do: "monthly-due" })).body;
    expect(all.ok).toBe(true);
    expect(all.rows.map((r: { name: string }) => r.name)).toEqual(["My Due", "My Monthly Bills", "Debt Amount", "Balance Amount", "Balance after dues"]);
    expect(all.rows[3].amountPaise).toBe((await ask({ do: "balances" })).body.totalPaise);

    await saveSettingsSection(t.prisma, user.id, "dueWidget", { myDue: false, bills: false, debt: true, balance: false, balanceOn: true });
    expect((await ask({ do: "monthly-due" })).body.rows).toEqual([all.rows[2], all.rows[4]]);
    await expect(saveSettingsSection(t.prisma, user.id, "dueWidget", { myDue: false, bills: false, debt: false, balance: false, balanceOn: false })).rejects.toThrow();
    expect((await getSettings(t.prisma, user.id)).dueWidget.debt).toBe(true);

    signedIn.access = { plan: "USER", allPages: false, pages: ["/quick-pay"], status: "ACTIVE" };
    expect((await ask({ do: "monthly-due" })).status).toBe(403);
  });

  it("records a sleep action once, offers what comes next, and undoes it", async () => {
    const start = (await ask({ do: "sleep" })).body;
    expect(start).toMatchObject({ ok: true, last: null, since: null, confirm: true });
    expect(start.buttons.map((b: { id: string }) => b.id)).toEqual(["bed", "four-cant", "back", "wake"]);

    const press = { do: "save-sleep", requestId: randomUUID(), actionId: "bed" };
    expect((await ask(press)).body).toEqual({ ok: true, id: press.requestId });
    // Tried again later, with the moment it was pressed: still the one entry.
    expect((await ask({ ...press, at: new Date(Date.now() - 60_000).toISOString() })).body).toEqual({ ok: true, id: press.requestId });
    expect(await t.prisma.sleepEvent.count({ where: { userId: user.id, deletedAt: null } })).toBe(1);
    const inBed = (await ask({ do: "sleep" })).body;
    expect(inBed).toMatchObject({ last: { name: "Need to Sleep" }, sinceLabel: "In bed for" });
    expect(inBed.buttons).toHaveLength(4);

    expect((await ask({ do: "undo-sleep", id: press.requestId })).body).toEqual({ ok: true });
    expect((await ask({ do: "undo-sleep", id: press.requestId })).body).toEqual({ ok: true });
    expect((await ask({ do: "sleep" })).body.last).toBeNull();
    expect(await t.prisma.sleepSession.count({ where: { userId: user.id, deletedAt: null } })).toBe(0);
  });

  it("records a sleep action that got no answer at the moment it was pressed", async () => {
    const at = new Date(Date.now() - 20 * 60_000).toISOString();
    const { body } = await ask({ do: "save-sleep", requestId: randomUUID(), actionId: "bed", at });
    expect((await ask({ do: "sleep" })).body.since).toBe(at);
    await ask({ do: "undo-sleep", id: body.id });
  });

  it("shows the sleep actions chosen in Settings, in their order, only with the Sleep page in the plan", async () => {
    const { sleepTrack } = await getSettings(t.prisma, user.id);
    await saveSettingsSection(t.prisma, user.id, "sleepTrack", { ...sleepTrack, four: { ...sleepTrack.four, on: false } });
    await saveSettingsSection(t.prisma, user.id, "sleepWidget", { buttons: "chosen", actionIds: ["up", "bed"], confirm: false });
    expect((await ask({ do: "sleep" })).body).toMatchObject({ confirm: false, buttons: [{ id: "bed" }, { id: "up" }] });
    await expect(saveSettingsSection(t.prisma, user.id, "sleepWidget", { buttons: "chosen", actionIds: [], confirm: true })).rejects.toThrow();
    signedIn.access = { plan: "USER", allPages: false, pages: ["/quick-pay"], status: "ACTIVE" };
    expect((await ask({ do: "sleep" })).status).toBe(403);
  });

  it("ticks what is left of a challenge day from its notification, and answers with what still rings", async () => {
    const today = istDateOf(new Date());
    const c = await saveChallenge(t.prisma, user.id, null, { name: "Seven", days: 7, startDate: today, excludedWeekdays: [], view: "WEEKLY", trackType: "CHECK" });
    const habit = { categoryId: null, description: null, startDate: today, endDate: null, frequency: "DAILY" as const, weekdays: [], reminderTime: null, challengeId: c.id };
    const walk = await createHabit(t.prisma, user.id, { ...habit, name: "Walk", target: 1 });
    const water = await createHabit(t.prisma, user.id, { ...habit, name: "Water", target: 3 });
    const { body } = await ask({ do: "challenge-done", challengeId: c.id, date: today });
    expect(body.ok).toBe(true);
    expect((await loadHabits(t.prisma, user.id)).checks).toMatchObject({ [walk.id]: { [today]: 1 }, [water.id]: { [today]: 3 } });
    expect(body.challenges.sound).toBe("DEFAULT");
    expect(body.challenges.alerts).toHaveLength(6);
    expect(body.challenges.alerts.every((a: { date: string }) => a.date > today)).toBe(true);
  });
});
