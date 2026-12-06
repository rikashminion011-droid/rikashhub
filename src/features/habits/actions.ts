"use server";

import { z } from "zod";
import { parseOr, runLife, type LifeResult } from "@/features/life/server";
import { HABIT_STATUSES, habitInputSchema } from "./model";
import { createHabit, deleteHabit, loadHabits, reorderHabits, setHabitCount, setHabitStatus, updateHabit, type HabitsData } from "./server/service";

const PATHS = ["/habits", "/calendar", "/reminders"];
const id = z.uuid();
type Res = Promise<LifeResult<{ data: HabitsData }>>;
const done = async (ctx: { db: Parameters<typeof loadHabits>[0]; user: { id: string } }) => ({ data: await loadHabits(ctx.db, ctx.user.id) });

export async function saveHabitAction(raw: unknown): Res {
  return runLife("habits save", PATHS, async (ctx) => {
    const v = parseOr(z.object({ habitId: id.nullable(), habit: habitInputSchema }), raw, "Check the habit.");
    if (v.habitId) await updateHabit(ctx.db, ctx.user.id, v.habitId, v.habit);
    else await createHabit(ctx.db, ctx.user.id, v.habit);
    return done(ctx);
  });
}

export async function habitStatusAction(raw: unknown): Res {
  return runLife("habits status", PATHS, async (ctx) => {
    const v = parseOr(z.object({ habitId: id, status: z.enum(HABIT_STATUSES) }), raw);
    await setHabitStatus(ctx.db, ctx.user.id, v.habitId, v.status);
    return done(ctx);
  });
}

export async function deleteHabitAction(raw: unknown): Res {
  return runLife("habits delete", PATHS, async (ctx) => {
    await deleteHabit(ctx.db, ctx.user.id, parseOr(z.object({ habitId: id }), raw).habitId);
    return done(ctx);
  });
}

export async function reorderHabitsAction(raw: unknown): Res {
  return runLife("habits reorder", PATHS, async (ctx) => {
    await reorderHabits(ctx.db, ctx.user.id, parseOr(z.object({ ids: z.array(id).max(500) }), raw).ids);
    return done(ctx);
  });
}

export async function habitCountAction(raw: unknown): Res {
  return runLife("habits check", PATHS, async (ctx) => {
    const v = parseOr(z.object({ habitId: id, date: z.iso.date(), count: z.number().int().min(0).max(1000) }), raw);
    await setHabitCount(ctx.db, ctx.user.id, v.habitId, v.date, v.count);
    return done(ctx);
  });
}
