"use server";

import { z } from "zod";
import { parseOr, runLife, type LifeContext, type LifeResult } from "@/features/life/server";
import { plannerDay as loadDay, type PlannerDay } from "./server/day";
import { ACTIVITY_STATUSES, activityInputSchema } from "./model";
import { createActivity, deleteActivity, moveActivity, planTask, setActivityStatus, updateActivity } from "./server/service";

const PATHS = ["/planner", "/todo", "/calendar", "/reminders"];
const id = z.uuid();
const date = z.iso.date();

const plannerDay = (ctx: Pick<LifeContext, "db" | "user">, d: string) => loadDay(ctx.db, ctx.user.id, d);
type Res = Promise<LifeResult<{ day: PlannerDay }>>;

export async function plannerDayAction(raw: unknown): Res {
  return runLife("planner day", [], async (ctx) => ({ day: await plannerDay(ctx, parseOr(z.object({ date }), raw).date) }));
}

export async function saveActivityAction(raw: unknown): Res {
  return runLife("planner save", PATHS, async (ctx) => {
    const v = parseOr(z.object({ activityId: id.nullable(), activity: activityInputSchema, day: date }), raw, "Check the activity.");
    if (v.activityId) await updateActivity(ctx.db, ctx.user.id, v.activityId, v.activity, ctx.settings.notify);
    else await createActivity(ctx.db, ctx.user.id, v.activity, ctx.settings.notify);
    return { day: await plannerDay(ctx, v.day) };
  });
}

export async function activityStatusAction(raw: unknown): Res {
  return runLife("planner status", PATHS, async (ctx) => {
    const v = parseOr(z.object({ activityId: id, status: z.enum(ACTIVITY_STATUSES), day: date }), raw);
    await setActivityStatus(ctx.db, ctx.user.id, v.activityId, v.status);
    return { day: await plannerDay(ctx, v.day) };
  });
}

export async function deleteActivityAction(raw: unknown): Res {
  return runLife("planner delete", PATHS, async (ctx) => {
    const v = parseOr(z.object({ activityId: id, day: date }), raw);
    await deleteActivity(ctx.db, ctx.user.id, v.activityId);
    return { day: await plannerDay(ctx, v.day) };
  });
}

export async function moveActivityAction(raw: unknown): Res {
  return runLife("planner move", PATHS, async (ctx) => {
    const v = parseOr(z.object({ activityId: id, date, startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable(), day: date }), raw);
    await moveActivity(ctx.db, ctx.user.id, v.activityId, v.date, v.startTime, ctx.settings.notify);
    return { day: await plannerDay(ctx, v.day) };
  });
}

/** From the planner or the To-Do List: put a task on the planner. */
export async function planTaskAction(raw: unknown): Promise<LifeResult<{ day: PlannerDay }>> {
  return runLife("planner plan task", PATHS, async (ctx) => {
    const v = parseOr(z.object({ taskId: id, day: date.optional() }), raw);
    await planTask(ctx.db, ctx.user.id, v.taskId, ctx.settings.notify);
    const t = await ctx.db.todoTask.findFirst({ where: { id: v.taskId }, select: { date: true } });
    return { day: await plannerDay(ctx, v.day ?? t!.date.toISOString().slice(0, 10)) };
  });
}
