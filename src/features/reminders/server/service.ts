import type { PrismaClient } from "@/generated/prisma/client";
import { ExpenseError } from "@/features/expenses/server/service";
import { istInstant } from "@/features/quick-pay/datetime";
import { isDueNow, nextDue, type ReminderInput, type ReminderRow, type Repeat } from "../model";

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

export async function listReminders(db: PrismaClient, userId: string): Promise<ReminderRow[]> {
  const rows = await db.userReminder.findMany({ where: { userId, deletedAt: null }, orderBy: [{ dueAt: "asc" }], take: 2000 });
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
  await db.userReminder.update({ where: { id }, data: { ...next, ...(moved ? { snoozedUntil: null, notifiedAt: null, dismissedAt: null } : {}) } });
}

export async function deleteReminder(db: PrismaClient, userId: string, id: string) {
  await own(db, userId, id);
  await db.userReminder.update({ where: { id }, data: { deletedAt: new Date() } });
}

/** Done: a repeating reminder moves to its next time; any other is completed. Undo puts a completed one back. */
export async function completeReminder(db: PrismaClient, userId: string, id: string, done: boolean, now = new Date()) {
  const r = await own(db, userId, id);
  if (!done) return db.userReminder.update({ where: { id }, data: { status: "ACTIVE", completedAt: null } });
  const next = nextDue(r.dueAt, r.repeat as Repeat, now);
  if (next) return db.userReminder.update({ where: { id }, data: { dueAt: next, snoozedUntil: null, notifiedAt: null, dismissedAt: null } });
  return db.userReminder.update({ where: { id }, data: { status: "COMPLETED", completedAt: now, snoozedUntil: null } });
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
