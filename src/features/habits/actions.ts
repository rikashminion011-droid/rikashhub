"use server";

import { z } from "zod";
import { afterChange } from "@/features/hub/server/after";
import { listItems, ofKind, saveItem } from "@/features/hub/server/service";
import { parseOr, runLife, type LifeContext, type LifeResult } from "@/features/life/server";
import { CHALLENGE_STATUSES, challengeInputSchema } from "./challenge";
import { HABIT_STATUSES, habitInputSchema } from "./model";
import { createHabit, deleteChallenge, deleteHabit, loadHabits, reorderHabits, saveChallenge, setChallengeStatus, setHabitCount, setHabitStatus, updateHabit, type HabitsData } from "./server/service";

/** The goal it became in Milestones is completed with it, and opened again with it. */
async function followGoal(ctx: LifeContext, challengeId: string, done: boolean) {
  const rows = await listItems(ctx.db, ctx.user.id, "challenge", "goal");
  const goalId = ofKind(rows, "challenge").find((c) => c.refId === challengeId)?.data.goalId;
  const goal = goalId ? ofKind(rows, "goal").find((g) => g.id === goalId) : undefined;
  if (!goal || !!goal.data.completedAt === done) return;
  await saveItem(ctx.db, ctx.user.id, { kind: "goal", id: goal.id, data: { ...goal.data, completedAt: done ? new Date().toISOString() : null } });
  await afterChange(ctx, "goal", goal.id);
}

const PATHS = ["/habits", "/calendar", "/reminders", "/dashboard"];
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
    const v = parseOr(z.object({ habitId: id, date: z.iso.date(), count: z.number().int().min(0).max(1000), note: z.string().trim().max(500).nullable().default(null) }), raw);
    await setHabitCount(ctx.db, ctx.user.id, v.habitId, v.date, v.note ? Math.max(1, v.count) : v.count, v.note || null);
    return done(ctx);
  });
}

export async function saveChallengeAction(raw: unknown): Res {
  return runLife("challenges save", PATHS, async (ctx) => {
    const v = parseOr(z.object({ challengeId: id.nullable(), challenge: challengeInputSchema }), raw, "Check the challenge.");
    await saveChallenge(ctx.db, ctx.user.id, v.challengeId, v.challenge);
    return done(ctx);
  });
}

export async function challengeStatusAction(raw: unknown): Res {
  return runLife("challenges status", PATHS, async (ctx) => {
    const v = parseOr(z.object({ challengeId: id, status: z.enum(CHALLENGE_STATUSES) }), raw);
    await setChallengeStatus(ctx.db, ctx.user.id, v.challengeId, v.status);
    await followGoal(ctx, v.challengeId, v.status === "COMPLETED");
    return done(ctx);
  });
}

export async function deleteChallengeAction(raw: unknown): Res {
  return runLife("challenges delete", PATHS, async (ctx) => {
    await deleteChallenge(ctx.db, ctx.user.id, parseOr(z.object({ challengeId: id }), raw).challengeId);
    return done(ctx);
  });
}
