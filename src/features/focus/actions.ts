"use server";

import { rewardFocus } from "@/features/less-scroll/server/service";
import { parseOr, runLife, type LifeResult } from "@/features/life/server";
import { istDateOf } from "@/features/quick-pay/datetime";
import { focusInputSchema } from "./model";
import { focusTotals, saveFocus } from "./server/service";

/** Saves a finished round. Returns the hours focused so far and what the round added to the savings goal. */
export async function saveFocusAction(raw: unknown): Promise<LifeResult<{ today: number; week: number; rewardPaise: number }>> {
  return runLife("focus save", ["/dashboard", "/savings", "/habits"], async (ctx) => {
    const date = await saveFocus(ctx.db, ctx.user.id, parseOr(focusInputSchema, raw, "That round could not be read."));
    const rewardPaise = await rewardFocus(ctx.db, ctx.user.id, ctx.settings.scroll, date);
    return { ...(await focusTotals(ctx.db, ctx.user.id, istDateOf(new Date()))), rewardPaise };
  });
}
