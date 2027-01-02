import type { PrismaClient } from "@/generated/prisma/client";
import { ExpenseError } from "@/features/expenses/server/service";
import { dbDate, isoDate } from "@/features/life/dates";
import { istDateOf } from "@/features/quick-pay/datetime";
import type { Priority, TodoInput, TodoTask } from "../model";

type Row = { id: string; title: string; categoryId: string | null; date: Date; description: string | null; priority: string; done: boolean; dueTime: string | null; notes: string | null; position: number; planned: { id: string } | null };
const toTask = (r: Row): TodoTask => ({ id: r.id, title: r.title, categoryId: r.categoryId, date: isoDate(r.date), description: r.description, priority: r.priority as Priority, done: r.done, dueTime: r.dueTime, notes: r.notes, position: r.position, plannedId: r.planned?.id ?? null });
const include = { planned: { select: { id: true } } } as const;

/** Tasks dated from `from` to `to`, plus every open task before `from` when `withOpen` (so nothing left undone is lost). */
export async function listTasks(db: PrismaClient, userId: string, from: string, to: string, withOpen = true): Promise<TodoTask[]> {
  const rows = await db.todoTask.findMany({
    where: { userId, deletedAt: null, OR: [{ date: { gte: dbDate(from), lte: dbDate(to) } }, ...(withOpen ? [{ done: false, date: { lt: dbDate(from) } }] : [])] },
    orderBy: [{ date: "asc" }, { position: "asc" }, { createdAt: "asc" }],
    include,
    take: 3000,
  });
  return rows.map(toTask);
}

async function own(db: PrismaClient, userId: string, id: string) {
  const t = await db.todoTask.findFirst({ where: { id, userId, deletedAt: null }, include });
  if (!t) throw new ExpenseError("That task no longer exists.");
  return t;
}

const data = (i: TodoInput) => ({ title: i.title, categoryId: i.categoryId, date: dbDate(i.date), description: i.description?.trim() || null, priority: i.priority, dueTime: i.dueTime, notes: i.notes?.trim() || null });

export async function createTask(db: PrismaClient, userId: string, input: TodoInput) {
  const last = await db.todoTask.aggregate({ where: { userId, deletedAt: null, date: dbDate(input.date) }, _max: { position: true } });
  return db.todoTask.create({ data: { userId, ...data(input), position: (last._max.position ?? -1) + 1 }, select: { id: true } });
}

export async function updateTask(db: PrismaClient, userId: string, id: string, input: TodoInput) {
  await own(db, userId, id);
  await db.todoTask.update({ where: { id }, data: data(input) });
}

/** Ticks or unticks a task, and the planner activity made from it. */
export async function setTaskDone(db: PrismaClient, userId: string, id: string, done: boolean) {
  const t = await own(db, userId, id);
  await db.$transaction([
    db.todoTask.update({ where: { id }, data: { done, doneAt: done ? new Date() : null } }),
    ...(t.planned ? [db.plannerActivity.update({ where: { id: t.planned.id }, data: { status: done ? "DONE" : "PLANNED" } })] : []),
  ]);
}

export async function deleteTask(db: PrismaClient, userId: string, id: string) {
  await own(db, userId, id);
  // A planner activity made from it stays, no longer linked.
  await db.$transaction([db.plannerActivity.updateMany({ where: { userId, todoTaskId: id }, data: { todoTaskId: null } }), db.todoTask.update({ where: { id }, data: { deletedAt: new Date() } })]);
}

/** Moves tasks to another date (for example, unfinished ones to today), at the end of that day's notes. */
export async function moveTasks(db: PrismaClient, userId: string, ids: string[], date: string) {
  const owned = await db.todoTask.findMany({ where: { userId, deletedAt: null, id: { in: ids } }, select: { id: true } });
  if (owned.length !== new Set(ids).size) throw new ExpenseError("The list changed. Refresh and try again.");
  const last = await db.todoTask.aggregate({ where: { userId, deletedAt: null, date: dbDate(date) }, _max: { position: true } });
  const start = (last._max.position ?? -1) + 1;
  await db.$transaction([
    ...ids.map((id, i) => db.todoTask.update({ where: { id }, data: { date: dbDate(date), position: start + i } })),
    db.plannerActivity.updateMany({ where: { userId, todoTaskId: { in: ids }, status: "PLANNED" }, data: { date: dbDate(date) } }),
  ]);
}

/** Moves everything not done up to today to another day. */
export async function moveUnfinished(db: PrismaClient, userId: string, date: string, today = istDateOf(new Date())) {
  const open = await db.todoTask.findMany({ where: { userId, deletedAt: null, done: false, date: { lte: dbDate(today) } }, orderBy: [{ date: "asc" }, { position: "asc" }], select: { id: true }, take: 1000 });
  if (open.length) await moveTasks(db, userId, open.map((t) => t.id), date);
}

export async function reorderTasks(db: PrismaClient, userId: string, ids: string[]) {
  const owned = await db.todoTask.findMany({ where: { userId, deletedAt: null, id: { in: ids } }, select: { id: true } });
  if (owned.length !== new Set(ids).size) throw new ExpenseError("The list changed. Refresh and try again.");
  await db.$transaction(ids.map((id, position) => db.todoTask.update({ where: { id }, data: { position } })));
}
