import type { PrismaClient } from "@/generated/prisma/client";
import { ExpenseError } from "@/features/expenses/server/service";
import type { NotifySettings } from "@/features/notify/model";
import { dbDate, formatTime, isoDate, minutesOf, timeOfMinutes } from "@/features/life/dates";
import { istInstant } from "@/features/quick-pay/datetime";
import type { Priority } from "@/features/todo/model";
import type { Activity, ActivityInput, ActivityStatus } from "../model";

type Row = { id: string; title: string; categoryId: string | null; date: Date; startTime: string | null; endTime: string | null; priority: string; description: string | null; location: string | null; status: string; notes: string | null; todoTaskId: string | null };

/** Activities from `from` to `to`, each with the minutes before its start its reminder goes off. */
export async function listActivities(db: PrismaClient, userId: string, from: string, to: string): Promise<Activity[]> {
  const rows: Row[] = await db.plannerActivity.findMany({ where: { userId, deletedAt: null, date: { gte: dbDate(from), lte: dbDate(to) } }, orderBy: [{ date: "asc" }, { startTime: "asc" }, { createdAt: "asc" }], take: 3000 });
  const reminders = rows.length ? await db.userReminder.findMany({ where: { userId, deletedAt: null, sourceType: "planner", sourceId: { in: rows.map((r) => r.id) } }, select: { sourceId: true, dueAt: true } }) : [];
  return rows.map((r) => {
    const rem = reminders.find((x) => x.sourceId === r.id);
    const start = r.startTime ? istInstant(isoDate(r.date), r.startTime) : null;
    return {
      id: r.id,
      title: r.title,
      categoryId: r.categoryId,
      date: isoDate(r.date),
      startTime: r.startTime,
      endTime: r.endTime,
      priority: r.priority as Priority,
      description: r.description,
      location: r.location,
      status: r.status as ActivityStatus,
      notes: r.notes,
      todoTaskId: r.todoTaskId,
      remindBefore: rem && start ? Math.max(0, Math.round((start.getTime() - rem.dueAt.getTime()) / 60_000)) : null,
    };
  });
}

async function own(db: PrismaClient, userId: string, id: string) {
  const a = await db.plannerActivity.findFirst({ where: { id, userId, deletedAt: null } });
  if (!a) throw new ExpenseError("That activity no longer exists.");
  return a;
}

/** When an activity without a reminder of its own reminds you all the same: always for High, for Medium and Low as Settings says. */
export function autoReminder(a: Pick<ActivityInput, "date" | "startTime" | "remindBefore" | "priority">, notify: NotifySettings): Date | null {
  const { highMinutes, medium, low } = notify.planner;
  const wanted = a.priority === "HIGH" || (notify.planner.on && (a.priority === "MEDIUM" ? medium : low));
  if (!wanted || a.remindBefore !== null) return null;
  // With no time of its own it is told in the morning, with the day's tasks.
  return a.startTime ? new Date(istInstant(a.date, a.startTime).getTime() - highMinutes * 60_000) : istInstant(a.date, notify.todo.morning);
}

/** Keeps the activity's reminder in step: made, moved or removed. */
async function syncReminder(db: PrismaClient, userId: string, id: string, input: Pick<ActivityInput, "title" | "date" | "startTime" | "remindBefore" | "description" | "priority">, notify?: NotifySettings) {
  const auto = notify ? autoReminder(input, notify) : null;
  const existing = await db.userReminder.findFirst({ where: { userId, deletedAt: null, sourceType: "planner", sourceId: id } });
  if (!auto && (input.remindBefore === null || !input.startTime)) {
    if (existing) await db.userReminder.update({ where: { id: existing.id }, data: { deletedAt: new Date() } });
    return;
  }
  const dueAt = auto ?? new Date(istInstant(input.date, input.startTime!).getTime() - input.remindBefore! * 60_000);
  const data = { title: input.title, description: input.description ?? (input.startTime ? `Starts at ${formatTime(input.startTime)}` : "On your planner today"), dueAt, remindMe: true };
  if (existing) await db.userReminder.update({ where: { id: existing.id }, data: { ...data, ...(existing.dueAt.getTime() !== dueAt.getTime() ? { notifiedAt: null, snoozedUntil: null, dismissedAt: null, status: "ACTIVE" } : {}) } });
  else await db.userReminder.create({ data: { userId, ...data, sourceType: "planner", sourceId: id } });
}

const data = (i: ActivityInput) => ({ title: i.title, categoryId: i.categoryId, date: dbDate(i.date), startTime: i.startTime, endTime: i.endTime, priority: i.priority, description: i.description?.trim() || null, location: i.location?.trim() || null, notes: i.notes?.trim() || null });

export async function createActivity(db: PrismaClient, userId: string, input: ActivityInput, notify?: NotifySettings) {
  const a = await db.plannerActivity.create({ data: { userId, ...data(input) }, select: { id: true } });
  await syncReminder(db, userId, a.id, input, notify);
  return a;
}

export async function updateActivity(db: PrismaClient, userId: string, id: string, input: ActivityInput, notify?: NotifySettings) {
  await own(db, userId, id);
  await db.plannerActivity.update({ where: { id }, data: data(input) });
  await syncReminder(db, userId, id, input, notify);
}

/** Done / skipped / planned; a linked To-Do task is ticked or unticked with it. */
export async function setActivityStatus(db: PrismaClient, userId: string, id: string, status: ActivityStatus) {
  const a = await own(db, userId, id);
  await db.$transaction([db.plannerActivity.update({ where: { id }, data: { status } }), ...(a.todoTaskId ? [db.todoTask.update({ where: { id: a.todoTaskId }, data: { done: status === "DONE", doneAt: status === "DONE" ? new Date() : null } })] : [])]);
}

export async function deleteActivity(db: PrismaClient, userId: string, id: string) {
  await own(db, userId, id);
  const now = new Date();
  await db.$transaction([db.userReminder.updateMany({ where: { userId, sourceType: "planner", sourceId: id, deletedAt: null }, data: { deletedAt: now } }), db.plannerActivity.update({ where: { id }, data: { deletedAt: now, todoTaskId: null } })]);
}

/** Moves an activity to a new start time on the timeline, keeping its length. */
export async function moveActivity(db: PrismaClient, userId: string, id: string, date: string, startTime: string | null, notify?: NotifySettings) {
  const a = await own(db, userId, id);
  const length = a.startTime && a.endTime ? minutesOf(a.endTime) - minutesOf(a.startTime) : 60;
  const endTime = startTime ? timeOfMinutes(Math.min(minutesOf(startTime) + length, 23 * 60 + 59)) : null;
  if (startTime && endTime && minutesOf(endTime) <= minutesOf(startTime)) throw new ExpenseError("That is too late in the day for this activity.");
  await db.plannerActivity.update({ where: { id }, data: { date: dbDate(date), startTime, endTime } });
  const rem = await db.userReminder.findFirst({ where: { userId, deletedAt: null, sourceType: "planner", sourceId: id } });
  const before = rem && a.startTime ? Math.round((istInstant(isoDate(a.date), a.startTime).getTime() - rem.dueAt.getTime()) / 60_000) : null;
  if (rem || notify) await syncReminder(db, userId, id, { title: a.title, date, startTime, description: a.description, priority: a.priority as Priority, remindBefore: startTime ? before : null }, notify);
}

/** Puts a To-Do task on the planner (at its time for 30 minutes, or unscheduled), linked so their completion stays in step. */
export async function planTask(db: PrismaClient, userId: string, taskId: string, notify?: NotifySettings) {
  const t = await db.todoTask.findFirst({ where: { id: taskId, userId, deletedAt: null }, include: { planned: { select: { id: true } } } });
  if (!t) throw new ExpenseError("That task no longer exists.");
  if (t.planned) throw new ExpenseError("That task is already on the planner.");
  const start = t.dueTime;
  const end = start ? timeOfMinutes(Math.min(minutesOf(start) + 30, 23 * 60 + 59)) : null;
  const made = await db.plannerActivity.create({ data: { userId, title: t.title, categoryId: null, date: t.date, startTime: start && end && end > start ? start : null, endTime: start && end && end > start ? end : null, priority: t.priority, description: t.description, status: t.done ? "DONE" : "PLANNED", todoTaskId: t.id }, select: { id: true } });
  if (!t.done) await syncReminder(db, userId, made.id, { title: t.title, date: isoDate(t.date), startTime: start && end && end > start ? start : null, description: t.description, priority: t.priority as Priority, remindBefore: null }, notify);
  return made;
}
