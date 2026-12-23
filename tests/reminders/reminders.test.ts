import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { istInstant } from "@/features/quick-pay/datetime";
import { inView, isDueNow, missedMovesTo, nextDue, type ReminderRow } from "@/features/reminders/model";
import { completeReminder, createReminder, dismissReminder, dueReminders, listReminders, markNotified, rollMissedRepeats, snoozeReminder } from "@/features/reminders/server/service";
import { startTestDatabase, type TestDatabase } from "../db/test-database";

const row = (over: Partial<ReminderRow> = {}): ReminderRow => ({ id: "r", title: "Pay rent", description: null, categoryId: null, dueAt: istInstant("2026-12-06", "09:00").toISOString(), remindMe: true, repeat: "NONE", status: "ACTIVE", snoozedUntil: null, notifiedAt: null, completedAt: null, sourceType: null, sourceId: null, ...over });

describe("reminder rules", () => {
  const at9 = istInstant("2026-12-06", "09:00");
  it("goes off once at its time, and again after a snooze", () => {
    expect(isDueNow(row(), istInstant("2026-12-06", "08:59"))).toBe(false);
    expect(isDueNow(row(), at9)).toBe(true);
    expect(isDueNow(row({ notifiedAt: at9.toISOString() }), istInstant("2026-12-06", "09:30"))).toBe(false);
    const snoozed = row({ notifiedAt: at9.toISOString(), snoozedUntil: istInstant("2026-12-06", "09:10").toISOString() });
    expect(isDueNow(snoozed, istInstant("2026-12-06", "09:05"))).toBe(false);
    expect(isDueNow(snoozed, istInstant("2026-12-06", "09:10"))).toBe(true);
    expect(isDueNow(row({ remindMe: false }), at9)).toBe(false);
  });
  it("moves a repeating reminder to its next time after now, keeping the time of day", () => {
    expect(nextDue(at9, "DAILY", at9)!.toISOString()).toBe(istInstant("2026-12-07", "09:00").toISOString());
    expect(nextDue(at9, "WEEKLY", istInstant("2026-12-20", "10:00"))!.toISOString()).toBe(istInstant("2026-12-27", "09:00").toISOString());
    expect(nextDue(istInstant("2026-01-31", "09:00"), "MONTHLY", istInstant("2026-02-01", "00:00"))!.toISOString()).toBe(istInstant("2026-02-28", "09:00").toISOString());
    expect(nextDue(at9, "NONE", at9)).toBeNull();
  });
  it("moves a missed repeating reminder to today, and leaves one whose next day has not come", () => {
    const due = istInstant("2026-12-15", "21:01");
    const now = istInstant("2026-12-21", "09:58");
    expect(missedMovesTo(due, "DAILY", now)!.toISOString()).toBe(istInstant("2026-12-21", "21:01").toISOString());
    expect(missedMovesTo(due, "DAILY", istInstant("2026-12-15", "23:00"))).toBeNull();
    expect(missedMovesTo(due, "WEEKLY", now)).toBeNull();
    expect(missedMovesTo(due, "WEEKLY", istInstant("2026-12-30", "08:00"))!.toISOString()).toBe(istInstant("2026-12-29", "21:01").toISOString());
    expect(missedMovesTo(due, "MONTHLY", now)).toBeNull();
    expect(missedMovesTo(due, "NONE", now)).toBeNull();
  });
  it("sorts reminders into Today, Upcoming, Overdue and Completed", () => {
    const now = istInstant("2026-12-06", "12:00");
    expect(inView(row(), "today", now)).toBe(true);
    expect(inView(row(), "overdue", now)).toBe(true);
    expect(inView(row({ dueAt: istInstant("2026-12-07", "09:00").toISOString() }), "upcoming", now)).toBe(true);
    expect(inView(row({ status: "COMPLETED" }), "completed", now)).toBe(true);
    expect(inView(row({ status: "COMPLETED" }), "today", now)).toBe(false);
  });
});

const A = { id: "88888888-8888-4888-8888-888888888881", email: "reminders-a@example.com", name: "A" };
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

describe("reminders service", () => {
  it("announces, snoozes, dismisses and completes", async () => {
    const input = { title: "Water plants", description: null, categoryId: null, date: "2026-12-06", time: "09:00", remindMe: true, repeat: "DAILY" as const, sourceType: null, sourceId: null };
    const { id } = await createReminder(db, A.id, input);
    const nine = istInstant("2026-12-06", "09:01");
    expect((await dueReminders(db, A.id, nine)).map((r) => r.id)).toEqual([id]);
    await markNotified(db, A.id, [id], nine);
    expect(await dueReminders(db, A.id, nine)).toEqual([]);
    await snoozeReminder(db, A.id, id, 10, nine);
    expect(await dueReminders(db, A.id, istInstant("2026-12-06", "09:11"))).toHaveLength(1);
    await dismissReminder(db, A.id, id, istInstant("2026-12-06", "09:12"));
    expect(await dueReminders(db, A.id, istInstant("2026-12-06", "09:13"))).toEqual([]);
    await completeReminder(db, A.id, id, true, istInstant("2026-12-06", "09:14"));
    const [r] = await listReminders(db, A.id);
    expect(r).toMatchObject({ status: "ACTIVE", dueAt: istInstant("2026-12-07", "09:00").toISOString(), snoozedUntil: null });
    const once = await createReminder(db, A.id, { ...input, title: "Once", repeat: "NONE" });
    await completeReminder(db, A.id, once.id, true);
    expect((await listReminders(db, A.id)).find((x) => x.id === once.id)!.status).toBe("COMPLETED");
  });
  it("puts an unticked every-day reminder back on today, ready to pop up", async () => {
    const { id } = await createReminder(db, A.id, { title: "Sleep 7 to 8 hours", description: null, categoryId: null, date: "2027-01-15", time: "21:01", remindMe: true, repeat: "DAILY", sourceType: null, sourceId: null });
    await markNotified(db, A.id, [id], istInstant("2027-01-15", "21:01"));
    await rollMissedRepeats(db, A.id, istInstant("2027-01-21", "09:58"));
    const r = (await listReminders(db, A.id)).find((x) => x.id === id)!;
    expect(r.dueAt).toBe(istInstant("2027-01-21", "21:01").toISOString());
    expect(inView(r, "today", istInstant("2027-01-21", "09:58"))).toBe(true);
    expect((await dueReminders(db, A.id, istInstant("2027-01-21", "21:02"))).map((x) => x.id)).toContain(id);
  });
});
