"use server";

import { z } from "zod";
import { parseOr, runLife, type LifeResult } from "@/features/life/server";
import { GOAL_STATUSES, goalInputSchema } from "./model";
import { addGoalEntry, createGoal, deleteGoal, deleteGoalEntry, loadSavings, markTransaction, reorderGoals, setGoalStatus, updateGoal, type SavingsData } from "./server/service";

const PATHS = ["/savings", "/calendar"];
const id = z.uuid();

const done = async (ctx: { db: Parameters<typeof loadSavings>[0]; user: { id: string } }) => ({ data: await loadSavings(ctx.db, ctx.user.id) });

export async function saveGoalAction(raw: unknown): Promise<LifeResult<{ data: SavingsData }>> {
  return runLife("savings save", PATHS, async (ctx) => {
    const { goalId, goal } = parseOr(z.object({ goalId: id.nullable(), goal: goalInputSchema }), raw, "Check the goal.");
    if (goalId) await updateGoal(ctx.db, ctx.user.id, goalId, goal);
    else await createGoal(ctx.db, ctx.user.id, goal);
    return done(ctx);
  });
}

export async function goalStatusAction(raw: unknown): Promise<LifeResult<{ data: SavingsData }>> {
  return runLife("savings status", PATHS, async (ctx) => {
    const { goalId, status } = parseOr(z.object({ goalId: id, status: z.enum(GOAL_STATUSES) }), raw);
    await setGoalStatus(ctx.db, ctx.user.id, goalId, status);
    return done(ctx);
  });
}

export async function deleteGoalAction(raw: unknown): Promise<LifeResult<{ data: SavingsData }>> {
  return runLife("savings delete", PATHS, async (ctx) => {
    const { goalId } = parseOr(z.object({ goalId: id }), raw);
    await deleteGoal(ctx.db, ctx.user.id, goalId);
    return done(ctx);
  });
}

export async function reorderGoalsAction(raw: unknown): Promise<LifeResult<{ data: SavingsData }>> {
  return runLife("savings reorder", PATHS, async (ctx) => {
    const { ids } = parseOr(z.object({ ids: z.array(id).max(500) }), raw);
    await reorderGoals(ctx.db, ctx.user.id, ids);
    return done(ctx);
  });
}

export async function goalEntryAction(raw: unknown): Promise<LifeResult<{ data: SavingsData }>> {
  return runLife("savings entry", PATHS, async (ctx) => {
    const v = parseOr(z.object({ goalId: id, kind: z.enum(["CONTRIBUTION", "WITHDRAWAL"]), amount: z.number().int().positive("Enter an amount."), date: z.iso.date(), note: z.string().max(500).nullable() }), raw, "Check the amount and date.");
    await addGoalEntry(ctx.db, ctx.user.id, v.goalId, v.kind, v.amount, v.date, v.note);
    return done(ctx);
  });
}

export async function deleteGoalEntryAction(raw: unknown): Promise<LifeResult<{ data: SavingsData }>> {
  return runLife("savings entry delete", PATHS, async (ctx) => {
    const { entryId } = parseOr(z.object({ entryId: id }), raw);
    await deleteGoalEntry(ctx.db, ctx.user.id, entryId);
    return done(ctx);
  });
}

export async function markGoalTxAction(raw: unknown): Promise<LifeResult<{ data: SavingsData }>> {
  return runLife("savings mark", PATHS, async (ctx) => {
    const v = parseOr(z.object({ goalId: id, transactionId: id, mark: z.enum(["ASSIGN", "EXCLUDE", "RESET"]) }), raw);
    await markTransaction(ctx.db, ctx.user.id, v.goalId, v.transactionId, v.mark);
    return done(ctx);
  });
}
