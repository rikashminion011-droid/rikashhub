import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadCalendar } from "@/features/calendar/server/service";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { istInstant } from "@/features/quick-pay/datetime";
import { getSettings } from "@/features/quick-pay/server/prefs";
import { completeReminder, dueReminders, listReminders, markNotified, snoozeReminder } from "@/features/reminders/server/service";
import { eventsOn, nextAlert, occursOn, scheduleInputSchema } from "@/features/schedule/model";
import { deleteEvent, listSchedule, rollReminders, saveEvent, skipDay } from "@/features/schedule/server/service";
import { startTestDatabase, type TestDatabase } from "../db/test-database";

const raw = { title: "Doctor", kind: "APPOINTMENT", importance: "IMPORTANT", date: "2027-01-04", startTime: "15:00", endTime: "15:30", notes: "Bring reports", repeat: "NONE", repeatWeekdays: [], repeatUntil: null, exceptWeekdays: [], exceptDates: [], remindMinutes: 30 };
const make = (over: object = {}) => scheduleInputSchema.parse({ ...raw, ...over });
const days = (over: object, from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => `2027-01-${String(from + i).padStart(2, "0")}`).filter((d) => occursOn(make(over), d)).map((d) => +d.slice(8));

describe("schedule rules", () => {
  it("falls on the right days, with weekdays and dates left out (4 Jan 2027 is a Monday)", () => {
    expect(days({}, 1, 31)).toEqual([4]);
    expect(days({ repeat: "DAILY", exceptWeekdays: [0], exceptDates: ["2027-01-06"], repeatUntil: "2027-01-12" }, 1, 31)).toEqual([4, 5, 7, 8, 9, 11, 12]);
    expect(days({ repeat: "WEEKLY", exceptDates: ["2027-01-11"] }, 1, 31)).toEqual([4, 18, 25]);
    expect(days({ repeat: "CUSTOM", repeatWeekdays: [1, 3] }, 1, 14)).toEqual([4, 6, 11, 13]);
  });
  it("puts a monthly 31st on the last day of a short month", () => {
    const e = make({ date: "2027-01-31", repeat: "MONTHLY" });
    expect(occursOn(e, "2027-02-28")).toBe(true);
    expect(occursOn(e, "2027-03-31")).toBe(true);
    expect(occursOn(e, "2027-03-28")).toBe(false);
    expect(occursOn(make({ date: "2028-02-29", repeat: "YEARLY" }), "2029-02-28")).toBe(true);
  });
  it("refuses entries that make no sense", () => {
    expect(scheduleInputSchema.safeParse({ ...raw, endTime: "14:00" }).success).toBe(false);
    expect(scheduleInputSchema.safeParse({ ...raw, title: " " }).success).toBe(false);
    expect(scheduleInputSchema.safeParse({ ...raw, repeat: "CUSTOM" }).success).toBe(false);
    expect(scheduleInputSchema.safeParse({ ...raw, repeat: "DAILY", exceptWeekdays: [0, 1, 2, 3, 4, 5, 6] }).success).toBe(false);
    expect(make({ exceptDates: ["2027-01-04"] }).exceptDates).toEqual([]);
  });
  it("reminds before the next day it falls on, skipping exceptions", () => {
    const e = make({ repeat: "DAILY", exceptDates: ["2027-01-05"] });
    expect(nextAlert(e, istInstant("2027-01-04", "10:00"))).toEqual({ at: istInstant("2027-01-04", "14:30"), date: "2027-01-04" });
    expect(nextAlert(e, istInstant("2027-01-04", "14:30"))).toEqual({ at: istInstant("2027-01-06", "14:30"), date: "2027-01-06" });
    const late = istInstant("2027-01-04", "14:45");
    expect(nextAlert(make(), late)).toBeNull();
    expect(nextAlert(make(), late, true)).toEqual({ at: late, date: "2027-01-04" });
    expect(nextAlert(make({ startTime: null, endTime: null, remindMinutes: 1440 }), istInstant("2027-01-01", "00:00"))!.at).toEqual(istInstant("2027-01-03", "09:00"));
  });
});

describe("schedule service", () => {
  let t: TestDatabase;
  let db: TestDatabase["prisma"];
  const A = { id: "a1111111-1111-4111-8111-111111111111", email: "a@example.com", name: "A" };
  const B = { id: "b2222222-2222-4222-8222-222222222222", email: "b@example.com", name: "B" };
  beforeAll(async () => {
    t = await startTestDatabase();
    db = t.prisma;
    await ensureUserSetup(db, A);
    await ensureUserSetup(db, B);
  }, 180_000);
  afterAll(async () => t?.close());

  it("saves, reminds, moves on to the next day, skips a day and deletes", async () => {
    const morning = istInstant("2027-01-04", "10:00");
    const id = await saveEvent(db, A.id, null, make({ repeat: "DAILY" }), morning);
    expect(await listSchedule(db, A.id)).toMatchObject([{ id, title: "Doctor", date: "2027-01-04", startTime: "15:00", notes: "Bring reports" }]);
    expect(await listSchedule(db, B.id)).toEqual([]);
    expect(await listReminders(db, A.id)).toEqual([]);

    const pop = istInstant("2027-01-04", "14:30");
    const [r] = await dueReminders(db, A.id, pop);
    expect(r).toMatchObject({ title: "Doctor", sourceType: "schedule" });
    await markNotified(db, A.id, [r!.id], pop);

    // Snoozed: it stays until the snooze is over, then moves on.
    await snoozeReminder(db, A.id, r!.id, 10, pop);
    await rollReminders(db, A.id, istInstant("2027-01-04", "14:35"));
    const again = istInstant("2027-01-04", "14:41");
    expect(await dueReminders(db, A.id, again)).toHaveLength(1);
    await completeReminder(db, A.id, r!.id, true, again);
    await rollReminders(db, A.id, again);
    expect(await dueReminders(db, A.id, istInstant("2027-01-05", "14:29"))).toHaveLength(0);
    expect(await dueReminders(db, A.id, istInstant("2027-01-05", "14:30"))).toHaveLength(1);

    await skipDay(db, A.id, id, "2027-01-05", again);
    expect(eventsOn(await listSchedule(db, A.id), "2027-01-05")).toEqual([]);
    expect(await dueReminders(db, A.id, istInstant("2027-01-05", "20:00"))).toHaveLength(0);
    await expect(skipDay(db, A.id, id, "2027-01-05")).rejects.toThrow();
    await expect(deleteEvent(db, B.id, id)).rejects.toThrow();

    const { items, failed } = await loadCalendar(db, A.id, "2027-01-04", "2027-01-06", ["schedule"], await getSettings(db, A.id));
    expect(failed).toEqual([]);
    expect(items.map((i) => i.date)).toEqual(["2027-01-04", "2027-01-06"]);

    await deleteEvent(db, A.id, id, again);
    expect(await listSchedule(db, A.id)).toEqual([]);
    expect(await dueReminders(db, A.id, istInstant("2027-02-01", "00:00"))).toHaveLength(0);
  });
});
