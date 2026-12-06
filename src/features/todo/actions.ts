"use server";

import { z } from "zod";
import { parseOr, runLife, type LifeResult } from "@/features/life/server";
import { todoInputSchema, type TodoTask } from "./model";
import { createTask, deleteTask, listTasks, moveTasks, reorderTasks, setTaskDone, updateTask } from "./server/service";

const PATHS = ["/todo", "/planner", "/calendar"];
const id = z.uuid();
const range = z.object({ from: z.iso.date(), to: z.iso.date() });
type Res = Promise<LifeResult<{ tasks: TodoTask[] }>>;
const listed = async (ctx: { db: Parameters<typeof listTasks>[0]; user: { id: string } }, r: { from: string; to: string }) => ({ tasks: await listTasks(ctx.db, ctx.user.id, r.from, r.to) });

export async function listTasksAction(raw: unknown): Res {
  return runLife("todo list", [], async (ctx) => listed(ctx, parseOr(range, raw)));
}

export async function saveTaskAction(raw: unknown): Res {
  return runLife("todo save", PATHS, async (ctx) => {
    const v = parseOr(z.object({ taskId: id.nullable(), task: todoInputSchema, range }), raw, "Check the task.");
    if (v.taskId) await updateTask(ctx.db, ctx.user.id, v.taskId, v.task);
    else await createTask(ctx.db, ctx.user.id, v.task);
    return listed(ctx, v.range);
  });
}

export async function taskDoneAction(raw: unknown): Res {
  return runLife("todo done", PATHS, async (ctx) => {
    const v = parseOr(z.object({ taskId: id, done: z.boolean(), range }), raw);
    await setTaskDone(ctx.db, ctx.user.id, v.taskId, v.done);
    return listed(ctx, v.range);
  });
}

export async function deleteTaskAction(raw: unknown): Res {
  return runLife("todo delete", PATHS, async (ctx) => {
    const v = parseOr(z.object({ taskId: id, range }), raw);
    await deleteTask(ctx.db, ctx.user.id, v.taskId);
    return listed(ctx, v.range);
  });
}

export async function moveTasksAction(raw: unknown): Res {
  return runLife("todo move", PATHS, async (ctx) => {
    const v = parseOr(z.object({ ids: z.array(id).min(1).max(500), date: z.iso.date(), range }), raw);
    await moveTasks(ctx.db, ctx.user.id, v.ids, v.date);
    return listed(ctx, v.range);
  });
}

export async function reorderTasksAction(raw: unknown): Res {
  return runLife("todo reorder", PATHS, async (ctx) => {
    const v = parseOr(z.object({ ids: z.array(id).max(500), range }), raw);
    await reorderTasks(ctx.db, ctx.user.id, v.ids);
    return listed(ctx, v.range);
  });
}
