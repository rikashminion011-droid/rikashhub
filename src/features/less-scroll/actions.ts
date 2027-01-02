"use server";

import { withFour } from "@/features/sleep/tracking";
import { parseOr, runLife, type LifeContext, type LifeResult } from "@/features/life/server";
import { istDateOf } from "@/features/quick-pay/datetime";
import { checkinInput, scrollDayInput, type ScrollData } from "./model";
import { loadScroll, logCheckin, rewardGoals, saveScrollDay } from "./server/service";

const load = (ctx: LifeContext) => loadScroll(ctx.db, ctx.user.id, ctx.settings.scroll, withFour(ctx.settings.sleepTrack), istDateOf(new Date()));

/** Saves the scroll minutes of a day (null clears it). `rewardPaise` is what that added to, or took from, the savings goal. */
export async function saveScrollDayAction(raw: unknown): Promise<LifeResult<{ data: ScrollData; rewardPaise: number }>> {
  return runLife("scroll day", ["/habits", "/dashboard", "/savings"], async (ctx) => {
    const v = parseOr(scrollDayInput, raw, "Type the minutes as a number.");
    const rewardPaise = await saveScrollDay(ctx.db, ctx.user.id, ctx.settings.scroll, v.date, v.minutes);
    return { data: await load(ctx), rewardPaise };
  });
}

/** An answer to the check-in pop-up; doing something else instead is a win on the Challenges page. */
export async function scrollCheckinAction(raw: unknown): Promise<LifeResult> {
  return runLife("scroll check-in", ["/habits"], async (ctx) => {
    const v = parseOr(checkinInput, raw);
    await logCheckin(ctx.db, ctx.user.id, v.answer, v.swap);
    return {};
  });
}

export async function rewardGoalsAction(): Promise<LifeResult<{ goals: { id: string; name: string }[] }>> {
  return runLife("scroll reward goals", [], async (ctx) => ({ goals: await rewardGoals(ctx.db, ctx.user.id) }));
}
