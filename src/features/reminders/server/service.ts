import type { PrismaClient } from "@/generated/prisma/client";
import { ExpenseError } from "@/features/expenses/server/service";
import { listItems, saveItem } from "@/features/hub/server/service";
import { plusDays } from "@/features/life/dates";
import { moveUnfinished } from "@/features/todo/server/service";
import { istDateOf, istInstant } from "@/features/quick-pay/datetime";
import { MADE_SOURCES, OTHER_SOURCES, isDueNow, missedMovesTo, nextDue, type ReminderInput, type ReminderRow, type Repeat } from "../model";

const iso = (d: Date | null) => (d ? d.toISOString() : null);

type Row = { id: string; title: string; description: string | null; categoryId: string | null; dueAt: Date; remindMe: boolean; repeat: string; status: string; snoozedUntil: Date | null; notifiedAt: Date | null; completedAt: Date | null; sourceType: string | null; sourceId: string | null };
export const toReminder = (r: Row): ReminderRow => ({
  id: r.id,
  title: r.title,
  description: r.description,
  categoryId: r.categoryId,
  dueAt: r.dueAt.toISOString(),
  remindMe: r.remindMe,
  repeat: r.repeat as Repeat,
  status: r.status === "COMPLETED" ? "COMPLETED" : "ACTIVE",
  snoozedUntil: iso(r.snoozedUntil),
  notifiedAt: iso(r.notifiedAt),
  completedAt: iso(r.completedAt),
  sourceType: r.sourceType,
  sourceId: r.sourceId,
});

/** Moves repeating reminders that were never marked done to today (see missedMovesTo), so they show and pop up again. A snoozed one waits. */
export async function rollMissedRepeats(db: PrismaClient, userId: string, now = new Date()): Promise<void> {
  const rows = await db.userReminder.findMany({ where: { userId, deletedAt: null, status: "ACTIVE", repeat: { not: "NONE" }, dueAt: { lt: istInstant(istDateOf(now), "00:00") }, OR: [{ snoozedUntil: null }, { snoozedUntil: { lte: now } }] }, select: { id: true, dueAt: true, repeat: true }, take: 500 });
  for (const r of rows) {
    const dueAt = missedMovesTo(r.dueAt, r.repeat as Repeat, now);
    // Only when it is still where it was read: two open tabs never move it twice.
    if (dueAt) await db.userReminder.updateMany({ where: { id: r.id, dueAt: r.dueAt }, data: { dueAt, snoozedUntil: null, notifiedAt: null, dismissedAt: null } });
  }
}

export async function listReminders(db: PrismaClient, userId: string): Promise<ReminderRow[]> {
  // My Schedule's reminders are set from the schedule entry, and Less Scrolling's from its settings, so they are not listed (or changed) here.
  const rows = await db.userReminder.findMany({ where: { userId, deletedAt: null, OR: [{ sourceType: null }, { sourceType: { notIn: [...OTHER_SOURCES, ...MADE_SOURCES] } }] }, orderBy: [{ dueAt: "asc" }], take: 2000 });
  return rows.map(toReminder);
}

/** Reminders that should pop up now (see isDueNow). */
export async function dueReminders(db: PrismaClient, userId: string, now = new Date()): Promise<ReminderRow[]> {
  const rows = await db.userReminder.findMany({ where: { userId, deletedAt: null, status: "ACTIVE", remindMe: true, OR: [{ dueAt: { lte: now } }, { snoozedUntil: { lte: now } }] }, orderBy: { dueAt: "asc" }, take: 50 });
  return rows.map(toReminder).filter((r) => isDueNow(r, now));
}

async function own(db: PrismaClient, userId: string, id: string) {
  const r = await db.userReminder.findFirst({ where: { id, userId, deletedAt: null } });
  if (!r) throw new ExpenseError("That reminder no longer exists.");
  return r;
}

const data = (input: ReminderInput) => ({
  title: input.title,
  description: input.description?.trim() || null,
  categoryId: input.categoryId,
  dueAt: istInstant(input.date, input.time),
  remindMe: input.remindMe,
  repeat: input.repeat,
});

export async function createReminder(db: PrismaClient, userId: string, input: ReminderInput) {
  return db.userReminder.create({ data: { userId, ...data(input), sourceType: input.sourceType, sourceId: input.sourceId }, select: { id: true } });
}

/** Changing the time starts it afresh: not snoozed, not yet announced. */
export async function updateReminder(db: PrismaClient, userId: string, id: string, input: ReminderInput) {
  const r = await own(db, userId, id);
  const next = data(input);
  const moved = next.dueAt.getTime() !== r.dueAt.getTime();
  await db.userReminder.update({ where: { id }, data: { ...next, ...(input.sourceType?.startsWith("debt") && r.sourceType?.startsWith("debt") ? { sourceType: input.sourceType } : {}), ...(moved ? { snoozedUntil: null, notifiedAt: null, dismissedAt: null } : {}) } });
}

export async function deleteReminder(db: PrismaClient, userId: string, id: string) {
  await own(db, userId, id);
  await db.userReminder.update({ where: { id }, data: { deletedAt: new Date() } });
}

/** Done: a repeating reminder moves to its next time; any other is completed. Undo puts a completed one back. */
export async function completeReminder(db: PrismaClient, userId: string, id: string, done: boolean, now = new Date(), follow = true) {
  const r = await own(db, userId, id);
  if (!done) return db.userReminder.update({ where: { id }, data: { status: "ACTIVE", completedAt: null } });
  // My Schedule moves its own reminder to the next day (rollReminders); Done only ends this pop-up.
  if (r.sourceType === "schedule") return db.userReminder.update({ where: { id }, data: r.dueAt > now ? { snoozedUntil: null } : { notifiedAt: now, snoozedUntil: null } });
  if (follow && r.sourceType === "todo-evening") await moveUnfinished(db, userId, plusDays(istDateOf(now), 1), istDateOf(now));
  if (follow && r.sourceType === "emi") await payEmi(db, userId, r.sourceId, r.title);
  const next = nextDue(r.dueAt, r.repeat as Repeat, now);
  if (next) return db.userReminder.update({ where: { id }, data: { dueAt: next, snoozedUntil: null, notifiedAt: null, dismissedAt: null } });
  return db.userReminder.update({ where: { id }, data: { status: "COMPLETED", completedAt: now, snoozedUntil: null } });
}

/** "Paid" on an EMI's reminder ticks the month it speaks of. */
async function payEmi(db: PrismaClient, userId: string, emiId: string | null, title: string) {
  const number = Number(/EMI (\d+) of \d+$/.exec(title)?.[1]);
  const emi = (await listItems(db, userId, "emi")).find((e) => e.id === emiId);
  if (emi && number && !emi.data.paid.includes(number)) await saveItem(db, userId, { kind: "emi", id: emi.id, data: { ...emi.data, paid: [...emi.data.paid, number].sort((a, b) => a - b) } });
}

export async function snoozeReminder(db: PrismaClient, userId: string, id: string, minutes: number, now = new Date()) {
  await own(db, userId, id);
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 10_080) throw new ExpenseError("Choose how long to snooze.");
  await db.userReminder.update({ where: { id }, data: { snoozedUntil: new Date(now.getTime() + minutes * 60_000), notifiedAt: now } });
}

/** Dismiss: stop announcing this moment; it stays on the list (overdue) until done. */
export async function dismissReminder(db: PrismaClient, userId: string, id: string, now = new Date()) {
  await own(db, userId, id);
  await db.userReminder.update({ where: { id }, data: { notifiedAt: now, dismissedAt: now } });
}

export type ReminderAnswer = { answer: "DONE" } | { answer: "DECLINE" } | { answer: "SNOOZE"; minutes: number };

/** The phone's pop-up and notification buttons. Pressed again after no answer came, Completed does not skip a repeating reminder's next time. */
export async function answerReminder(db: PrismaClient, userId: string, id: string, a: ReminderAnswer, now = new Date()) {
  if (a.answer === "SNOOZE") return snoozeReminder(db, userId, id, a.minutes, now);
  if (a.answer === "DECLINE") return dismissReminder(db, userId, id, now);
  const r = await own(db, userId, id);
  if (r.status === "COMPLETED" || (r.snoozedUntil ?? r.dueAt) > now) return;
  await completeReminder(db, userId, id, true, now);
}

/** Marks reminders as announced (they popped up), so they do not pop up again for this moment. */
export async function markNotified(db: PrismaClient, userId: string, ids: string[], now = new Date()) {
  if (ids.length === 0) return;
  await db.userReminder.updateMany({ where: { userId, id: { in: ids }, deletedAt: null }, data: { notifiedAt: now } });
}

/** Reminders made for another record (a planner activity, a habit or a task). */
export async function remindersFor(db: PrismaClient, userId: string, sourceType: string, sourceIds: string[]) {
  if (sourceIds.length === 0) return [];
  return (await db.userReminder.findMany({ where: { userId, deletedAt: null, sourceType, sourceId: { in: sourceIds } } })).map(toReminder);
}
