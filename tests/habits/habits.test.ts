import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { currentStreak, habitInputSchema, habitStats, periodKey, scheduledOn, type HabitRow } from "@/features/habits/model";
import { createHabit, deleteHabit, loadHabits, setHabitCount } from "@/features/habits/server/service";
import { plusDays } from "@/features/life/dates";
import { istDateOf } from "@/features/quick-pay/datetime";
import { startTestDatabase, type TestDatabase } from "../db/test-database";

const habit = (over: Partial<HabitRow> = {}): HabitRow => ({ id: "h", name: "Read", categoryId: null, description: null, startDate: "2026-11-01", endDate: null, frequency: "DAILY", weekdays: [], target: 1, reminderTime: null, status: "ACTIVE", challengeId: null, ...over });
const counts = (keys: string[], n = 1) => new Map(keys.map((k) => [k, n]));

describe("habit rules", () => {
  it("keys ticks by day, week, month or year", () => {
    expect(periodKey("DAILY", "2026-12-06")).toBe("2026-12-06");
    expect(periodKey("WEEKLY", "2026-12-06")).toBe("2026-W49");
    expect(periodKey("MONTHLY", "2026-12-06")).toBe("2026-12");
    expect(periodKey("YEARLY", "2026-12-06")).toBe("2026");
  });
  it("counts the current streak without breaking it on today, and skips unchosen weekdays", () => {
    const h = habit();
    expect(currentStreak(h, counts(["2026-12-03", "2026-12-04", "2026-12-05"]), "2026-12-06")).toBe(3);
    expect(currentStreak(h, counts(["2026-12-04", "2026-12-05", "2026-12-06"]), "2026-12-06")).toBe(3);
    expect(currentStreak(h, counts(["2026-12-03", "2026-12-05"]), "2026-12-06")).toBe(1);
    const weekdays = habit({ frequency: "CUSTOM", weekdays: [1, 3, 5] }); // Mon, Wed, Fri; 2026-12-06 is a Sunday
    expect(scheduledOn(weekdays, "2026-12-06")).toBe(false);
    expect(currentStreak(weekdays, counts(["2026-11-30", "2026-12-02", "2026-12-04"]), "2026-12-06")).toBe(3);
    const weekly = habit({ frequency: "WEEKLY", target: 2 });
    expect(currentStreak(weekly, new Map([["2026-W48", 2], ["2026-W47", 2], ["2026-W49", 1]]), "2026-12-06")).toBe(2);
  });
  it("works out the best run and completion rate", () => {
    const s = habitStats(habit({ startDate: "2026-12-01" }), counts(["2026-12-01", "2026-12-02", "2026-12-04"]), "2026-12-06");
    expect(s).toMatchObject({ best: 2, done: 3, due: 5, rate: 60 });
  });
  it("needs weekdays for a custom habit", () => {
    expect(habitInputSchema.safeParse({ name: "Gym", categoryId: null, description: null, startDate: "2026-12-01", endDate: null, frequency: "CUSTOM", weekdays: [], target: 1, reminderTime: null }).success).toBe(false);
  });
});

const A = { id: "aaaaaaaa-1111-4111-8111-111111111111", email: "habits-a@example.com", name: "A" };
let database: TestDatabase;
let db: TestDatabase["prisma"];
beforeAll(async () => {
  database = await startTestDatabase();
  db = database.prisma;
  await ensureUserSetup(db, A);
});
afterAll(async () => {
  await database?.close();
});

describe("habits service", () => {
  it("ticks periods, gives a reminder, and refuses future days", async () => {
    const today = istDateOf(new Date());
    const { id } = await createHabit(db, A.id, { name: "Walk", categoryId: null, description: null, startDate: plusDays(today, -10), endDate: null, frequency: "DAILY", weekdays: [], target: 1, reminderTime: "07:00", challengeId: null });
    expect(await db.userReminder.count({ where: { sourceType: "habit", sourceId: id, deletedAt: null, repeat: "DAILY" } })).toBe(1);
    await setHabitCount(db, A.id, id, today, 1);
    await setHabitCount(db, A.id, id, plusDays(today, -1), 1);
    await expect(setHabitCount(db, A.id, id, plusDays(today, 1), 1)).rejects.toThrow(/not come/);
    let data = await loadHabits(db, A.id);
    expect(Object.keys(data.checks[id]!).sort()).toEqual([plusDays(today, -1), today]);
    await setHabitCount(db, A.id, id, today, 0);
    data = await loadHabits(db, A.id);
    expect(Object.keys(data.checks[id]!)).toEqual([plusDays(today, -1)]);
    await deleteHabit(db, A.id, id);
    expect((await loadHabits(db, A.id)).habits).toEqual([]);
    expect(await db.userReminder.count({ where: { sourceId: id, deletedAt: null } })).toBe(0);
  });
});
