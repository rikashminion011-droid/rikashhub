import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { countdown, inputOf, nextPhase, readRound, startRound } from "@/features/focus/model";
import { focusTotals, saveFocus } from "@/features/focus/server/service";
import { CHECKIN_SOURCE, WIND_DOWN_SOURCE, bedtimes, dayStreak, pickSwap, scrollSchema, scrollStreak, scrollWeek, type ScrollSettings } from "@/features/less-scroll/model";
import { loadScroll, logCheckin, rewardFocus, saveScrollDay, syncScrollReminders } from "@/features/less-scroll/server/service";
import { istInstant, istTimeOf } from "@/features/quick-pay/datetime";
import { dueReminders, listReminders } from "@/features/reminders/server/service";
import { sleepTrackSchema } from "@/features/sleep/tracking";
import { startTestDatabase, type TestDatabase } from "../db/test-database";

const base = scrollSchema.parse({});
const day = (date: string, minutes: number, limitMinutes = 60) => ({ date, minutes, limitMinutes });
const at = (date: string, time: string) => istInstant(date, time).toISOString();

describe("scroll time rules", () => {
  it("counts days under the limit in a row; today may still be open, a day left out may not", () => {
    const days = [day("2026-12-20", 30), day("2026-12-22", 60), day("2026-12-23", 10), day("2026-12-24", 59)];
    expect(scrollStreak(days, "2026-12-25")).toBe(3);
    expect(scrollStreak([...days, day("2026-12-25", 5)], "2026-12-25")).toBe(4);
    expect(scrollStreak([...days, day("2026-12-25", 61)], "2026-12-25")).toBe(0);
    expect(scrollStreak(days, "2026-12-26")).toBe(0);
  });
  it("compares the week with the one before", () => {
    const w = scrollWeek([day("2026-12-14", 90), day("2026-12-20", 110), day("2026-12-21", 40), day("2026-12-22", 60)], "2026-12-25");
    expect(w.days[0]).toMatchObject({ date: "2026-12-21", day: { minutes: 40 } });
    expect(w.days[6]).toEqual({ date: "2026-12-27", day: null });
    expect([w.averageMinutes, w.previousMinutes]).toEqual([50, 100]);
  });
  it("suggests only alternatives that are on, and a different one next", () => {
    const swaps = base.swaps.map((s, i) => ({ ...s, enabled: i < 2 }));
    expect(pickSwap(swaps, "walk", 0)!.id).toBe("read");
    expect(pickSwap(swaps, null, 0.999)!.id).toBe("read");
    expect(pickSwap(swaps.slice(0, 1), "walk", 0.5)!.id).toBe("walk");
    expect(pickSwap([], null, 0.5)).toBeNull();
  });
  it("knows a night in bed on time, before or after midnight", () => {
    const night = (date: string, bedAt: string) => ({ date, bedAt, asleepAt: null });
    const wind = { enabled: true, time: "22:30", remindBefore: 30, grace: 15 };
    const r = bedtimes([night("2026-12-25", at("2026-12-24", "22:45")), night("2026-12-24", at("2026-12-24", "00:10")), night("2026-12-23", at("2026-12-22", "13:30"))], wind);
    expect([...r.onTime]).toEqual(["2026-12-25"]);
    expect([...r.late]).toEqual(["2026-12-24"]);
    const past = bedtimes([night("2026-12-25", at("2026-12-25", "00:20")), night("2026-12-24", at("2026-12-23", "23:00"))], { ...wind, time: "00:30" });
    expect([...past.onTime]).toEqual(["2026-12-25", "2026-12-24"]);
    expect(dayStreak(past.onTime, past.late, "2026-12-26")).toBe(2);
  });
  it("runs a round, then the break, then waits", () => {
    const r = startRound({ title: "Tax", sourceType: "todo", sourceId: "t" }, "u", { minutes: 25, rest: 5 }, "id", 0);
    expect(r.endsAt).toBe(1_500_000);
    const rest = nextPhase(r, 1_500_400);
    expect(rest).toMatchObject({ phase: "rest", endsAt: 1_800_000 });
    expect(nextPhase(rest, 1_800_000).phase).toBe("over");
    // Opened long after: no break is left to take.
    expect(nextPhase(r, 9_000_000).phase).toBe("over");
    expect(countdown(61_001)).toBe("1:02");
    expect(readRound(JSON.stringify(r))).toEqual(r);
    expect(readRound("{")).toBeNull();
    expect(inputOf(r).endedAt).toBe(new Date(1_500_000).toISOString());
  });
});

const A = { id: "33333333-3333-4333-8333-333333333333", email: "s@example.com", name: "S" };
const B = { id: "44444444-4444-4444-8444-444444444444", email: "t@example.com", name: "T" };
let database: TestDatabase;
let db: TestDatabase["prisma"];
let settings: ScrollSettings;
beforeAll(async () => {
  database = await startTestDatabase();
  db = database.prisma;
  await ensureUserSetup(db, A);
  await ensureUserSetup(db, B);
  const goal = await db.savingsGoal.create({ data: { userId: A.id, name: "Trip", target: "5000", startDate: new Date("2026-12-01") } });
  settings = { ...base, rewards: { goalId: goal.id, amountPaise: 1000, rule: "BOTH" } };
});
afterAll(async () => {
  await database?.close();
});
const TODAY = "2026-12-25";
const saved = async () => (await db.savingsGoalEntry.findMany({ where: { userId: A.id, deletedAt: null }, orderBy: { createdAt: "asc" } })).map((e) => Number(e.amount));

describe("scroll days and rewards", () => {
  it("adds the reward once for a good day, and takes it back when the day is corrected", async () => {
    expect(await saveScrollDay(db, A.id, settings, TODAY, 45, TODAY)).toBe(1000);
    expect(await saveScrollDay(db, A.id, settings, TODAY, 50, TODAY)).toBe(0);
    expect(await saved()).toEqual([10]);
    expect(await saveScrollDay(db, A.id, settings, TODAY, 90, TODAY)).toBe(-1000);
    expect(await saved()).toEqual([]);
    expect(await saveScrollDay(db, A.id, settings, TODAY, 60, TODAY)).toBe(1000);
    expect(await saveScrollDay(db, A.id, settings, TODAY, null, TODAY)).toBe(-1000);
    expect(await db.scrollDay.count({ where: { userId: A.id } })).toBe(0);
  });
  it("gives nothing without a goal, or to someone else's goal, and refuses days to come", async () => {
    expect(await saveScrollDay(db, B.id, base, TODAY, 5, TODAY)).toBe(0);
    expect(await saveScrollDay(db, B.id, settings, "2026-12-24", 5, TODAY)).toBe(0);
    await expect(saveScrollDay(db, A.id, settings, "2026-12-26", 5, TODAY)).rejects.toThrow("not come yet");
  });
  it("keeps a past day's own limit when Settings change", async () => {
    await saveScrollDay(db, A.id, settings, "2026-12-24", 50, TODAY);
    await saveScrollDay(db, A.id, { ...settings, limitMinutes: 30 }, "2026-12-24", 55, TODAY);
    expect(await db.scrollDay.findFirstOrThrow({ where: { userId: A.id } })).toMatchObject({ minutes: 55, limitMinutes: 60 });
  });
  it("saves a focus round once, adds up today and the week, and rewards each full hour", async () => {
    const now = istInstant(TODAY, "18:00");
    const round = (minutes: number, time: string, date = TODAY) => ({ id: randomUUID(), minutes, endedAt: at(date, time), title: "Tax", sourceType: "todo" as const, sourceId: randomUUID() });
    const first = round(50, "10:00");
    expect(await saveFocus(db, A.id, first, now)).toBe(TODAY);
    await saveFocus(db, A.id, first, now);
    await saveFocus(db, A.id, round(25, "09:00", "2026-12-22"), now);
    await saveFocus(db, A.id, round(25, "09:00", "2026-12-20"), now);
    expect(await rewardFocus(db, A.id, settings, TODAY)).toBe(0);
    expect(await focusTotals(db, A.id, TODAY)).toEqual({ today: 50, week: 75 });
    await saveFocus(db, A.id, round(10, "11:00"), now);
    expect(await rewardFocus(db, A.id, settings, TODAY)).toBe(1000);
    expect(await rewardFocus(db, A.id, settings, TODAY)).toBe(0);
    await saveFocus(db, A.id, round(60, "13:00"), now);
    expect(await rewardFocus(db, A.id, settings, TODAY)).toBe(1000);
    expect((await saved()).sort()).toEqual([10, 20]);
    await expect(saveFocus(db, A.id, round(25, "19:00"), now)).rejects.toThrow("not finished");
  });
  it("shows wins, nights and rewards together", async () => {
    await logCheckin(db, A.id, "SWAP", "Go for a walk", istInstant(TODAY, "21:00"));
    await logCheckin(db, A.id, "MORE", null, istInstant(TODAY, "21:10"));
    await db.sleepSession.create({ data: { userId: A.id, startedAt: istInstant("2026-12-24", "22:20"), endedAt: istInstant(TODAY, "06:00"), durationMinutes: 460 } });
    const data = await loadScroll(db, A.id, { ...settings, windDown: { ...settings.windDown, enabled: true } }, sleepTrackSchema.parse({}), TODAY);
    expect(data).toMatchObject({ swapsThisWeek: 1, swapsTotal: 1, rewardPaise: 3000, goal: { name: "Trip" }, onTime: [TODAY], late: [] });
  });
});

describe("check-in and wind-down reminders", () => {
  it("follow the settings, stay off the Reminders list, and are not asked again by another save", async () => {
    const now = istInstant(TODAY, "20:00");
    const on: ScrollSettings = { ...settings, checkins: { enabled: true, times: ["13:00", "21:00"] }, windDown: { enabled: true, time: "00:15", remindBefore: 30, grace: 15 } };
    const all = async () => (await db.userReminder.findMany({ where: { userId: A.id, deletedAt: null }, orderBy: { dueAt: "asc" } })).map((r) => [r.sourceType, istTimeOf(r.dueAt), r.dueAt.toISOString().slice(0, 10)]);
    await syncScrollReminders(db, A.id, on, now);
    expect(await all()).toEqual([
      [CHECKIN_SOURCE, "21:00", "2026-12-25"],
      [WIND_DOWN_SOURCE, "23:45", "2026-12-25"],
      [CHECKIN_SOURCE, "13:00", "2026-12-26"],
    ]);
    expect(await listReminders(db, A.id)).toEqual([]);
    expect(await dueReminders(db, A.id, istInstant(TODAY, "21:00"))).toHaveLength(1);
    const before = (await db.userReminder.findMany({ where: { userId: A.id, deletedAt: null }, select: { id: true } })).map((r) => r.id).sort();
    await syncScrollReminders(db, A.id, on, now);
    expect((await db.userReminder.findMany({ where: { userId: A.id, deletedAt: null }, select: { id: true } })).map((r) => r.id).sort()).toEqual(before);
    await syncScrollReminders(db, A.id, { ...on, checkins: { enabled: true, times: ["22:00"] }, windDown: { ...on.windDown, enabled: false } }, now);
    expect(await all()).toEqual([[CHECKIN_SOURCE, "22:00", "2026-12-25"]]);
    await syncScrollReminders(db, A.id, base, now);
    expect(await all()).toEqual([]);
  });
});
