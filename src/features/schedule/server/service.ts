import type { PrismaClient } from "@/generated/prisma/client";
import { ExpenseError } from "@/features/expenses/server/service";
import { dbDate, isoDate } from "@/features/life/dates";
import { alertAt, alertText, nextAlert, occursOn, type Importance, type Kind, type Repeat, type ScheduleEvent, type ScheduleInput } from "../model";

/**
 * My Schedule's records. The reminder of an entry is one row in user_reminders (sourceType "schedule"), so it pops up, snoozes and
 * is dismissed like any other; it is kept off the Reminders list, and moves to the entry's next day once it has popped up.
 */
export const SCHEDULE_SOURCE = "schedule";

type Row = Awaited<ReturnType<PrismaClient["scheduleEvent"]["findFirstOrThrow"]>>;
const toEvent = (r: Row): ScheduleEvent => ({
  id: r.id,
  title: r.title,
  kind: r.kind as Kind,
  importance: r.importance as Importance,
  date: isoDate(r.date),
  startTime: r.startTime,
  endTime: r.endTime,
  notes: r.notes,
  repeat: r.repeat as Repeat,
  repeatWeekdays: r.repeatWeekdays,
  repeatUntil: r.repeatUntil ? isoDate(r.repeatUntil) : null,
  exceptWeekdays: r.exceptWeekdays,
  exceptDates: r.exceptDates,
  remindMinutes: r.remindMinutes,
});

export async function listSchedule(db: PrismaClient, userId: string): Promise<ScheduleEvent[]> {
  return (await db.scheduleEvent.findMany({ where: { userId, deletedAt: null }, orderBy: [{ date: "asc" }, { createdAt: "asc" }], take: 5000 })).map(toEvent);
}

async function own(db: Pick<PrismaClient, "scheduleEvent">, userId: string, id: string): Promise<ScheduleEvent> {
  const r = await db.scheduleEvent.findFirst({ where: { id, userId, deletedAt: null } });
  if (!r) throw new ExpenseError("That schedule entry no longer exists.", "NOT_FOUND");
  return toEvent(r);
}

/** Sets the entry's reminder to its next alert, or removes it when there is none to come. */
async function setReminder(db: Pick<PrismaClient, "userReminder">, userId: string, e: ScheduleEvent, now: Date, catchUp = true) {
  const next = nextAlert(e, now, catchUp);
  const existing = await db.userReminder.findFirst({ where: { userId, sourceType: SCHEDULE_SOURCE, sourceId: e.id }, select: { id: true } });
  if (!next) {
    if (existing) await db.userReminder.update({ where: { id: existing.id }, data: { deletedAt: now } });
    return;
  }
  const data = { title: e.title, description: alertText(e, next.date), dueAt: next.at, remindMe: true, repeat: "NONE", status: "ACTIVE", snoozedUntil: null, notifiedAt: null, dismissedAt: null, completedAt: null, deletedAt: null };
  if (existing) await db.userReminder.update({ where: { id: existing.id }, data });
  else await db.userReminder.create({ data: { userId, sourceType: SCHEDULE_SOURCE, sourceId: e.id, ...data } });
}

export async function saveEvent(db: PrismaClient, userId: string, id: string | null, input: ScheduleInput, now = new Date()): Promise<string> {
  const data = { ...input, notes: input.notes?.trim() || null, date: dbDate(input.date), repeatUntil: input.repeatUntil ? dbDate(input.repeatUntil) : null };
  return db.$transaction(async (tx) => {
    if (id) await own(tx, userId, id);
    const saved = id ? await tx.scheduleEvent.update({ where: { id }, data }) : await tx.scheduleEvent.create({ data: { userId, ...data } });
    await setReminder(tx, userId, toEvent(saved), now);
    return saved.id;
  });
}

export async function deleteEvent(db: PrismaClient, userId: string, id: string, now = new Date()): Promise<void> {
  await db.$transaction(async (tx) => {
    await own(tx, userId, id);
    await tx.scheduleEvent.update({ where: { id }, data: { deletedAt: now } });
    await tx.userReminder.updateMany({ where: { userId, sourceType: SCHEDULE_SOURCE, sourceId: id }, data: { deletedAt: now } });
  });
}

/** Leaves one day out of a repeating entry: the day joins its exception dates. */
export async function skipDay(db: PrismaClient, userId: string, id: string, date: string, now = new Date()): Promise<void> {
  await db.$transaction(async (tx) => {
    const e = await own(tx, userId, id);
    if (e.repeat === "NONE" || !occursOn(e, date)) throw new ExpenseError("It is not on that day.");
    const saved = await tx.scheduleEvent.update({ where: { id }, data: { exceptDates: [...e.exceptDates, date].sort() } });
    // A reminder for an earlier day (shown, dismissed or snoozed) stays as it is; only the skipped day's moves on.
    const waiting = await tx.userReminder.findFirst({ where: { userId, sourceType: SCHEDULE_SOURCE, sourceId: id, deletedAt: null }, select: { dueAt: true } });
    if (!waiting || waiting.dueAt >= alertAt(e, date)) await setReminder(tx, userId, toEvent(saved), now, false);
  });
}

/** Moves the reminders that have popped up (and are not snoozed) to their entry's next day; one with no day left is completed. */
export async function rollReminders(db: PrismaClient, userId: string, now = new Date()): Promise<void> {
  const rows = await db.userReminder.findMany({ where: { userId, deletedAt: null, status: "ACTIVE", sourceType: SCHEDULE_SOURCE, dueAt: { lte: now }, notifiedAt: { not: null }, OR: [{ snoozedUntil: null }, { snoozedUntil: { lte: now } }] }, take: 100 });
  const popped = rows.filter((r) => r.notifiedAt!.getTime() >= (r.snoozedUntil ?? r.dueAt).getTime());
  if (popped.length === 0) return;
  const events = new Map((await db.scheduleEvent.findMany({ where: { userId, deletedAt: null, id: { in: popped.map((r) => r.sourceId!) } } })).map((e) => [e.id, toEvent(e)]));
  for (const r of popped) {
    const e = events.get(r.sourceId!);
    const next = e ? nextAlert(e, now) : null;
    await db.userReminder.update({
      where: { id: r.id },
      data: next && e ? { dueAt: next.at, title: e.title, description: alertText(e, next.date), snoozedUntil: null, notifiedAt: null, dismissedAt: null } : { status: "COMPLETED", completedAt: now, snoozedUntil: null },
    });
  }
}
