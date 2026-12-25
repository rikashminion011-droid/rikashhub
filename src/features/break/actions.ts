"use server";

import { parseOr, runLife, type LifeResult } from "@/features/life/server";
import { istDateOf } from "@/features/quick-pay/datetime";
import { outboxSchema, type BreakData } from "./model";
import { loadBreak, saveBreak } from "./server/service";

/** Saves what was played since the last save and returns the account's figures. */
export async function saveBreakAction(raw: unknown): Promise<LifeResult<{ data: BreakData }>> {
  return runLife("break save", [], async (ctx) => {
    const today = istDateOf(new Date());
    await saveBreak(ctx.db, ctx.user.id, parseOr(outboxSchema, raw), today);
    return { data: await loadBreak(ctx.db, ctx.user.id, ctx.settings.scroll.breakMinutes, today) };
  });
}
