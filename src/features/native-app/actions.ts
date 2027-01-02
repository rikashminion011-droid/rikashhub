"use server";

import { runLife, type LifeResult } from "@/features/life/server";
import type { ChallengeAlerts } from "./challenges";
import type { PhoneAlert } from "./model";
import { phoneAlerts, phoneChallengeAlerts, phoneRings } from "./server/service";

/** What the phone app should ring in the coming days: reminders, unless notifications are turned off in Settings, and challenges, which have their own switch. */
export async function phoneAlertsAction(): Promise<LifeResult<{ alerts: PhoneAlert[]; snoozeMinutes: number[]; challenges: ChallengeAlerts; rings: PhoneAlert[] }>> {
  return runLife("phone alerts", [], async (ctx) => {
    const [alerts, challenges, rings] = await Promise.all([ctx.settings.reminders.browserNotifications ? phoneAlerts(ctx.db, ctx.user.id, ctx.settings.notify) : [], phoneChallengeAlerts(ctx.db, ctx.user.id, ctx.settings), phoneRings(ctx.db, ctx.user.id)]);
    return { alerts, snoozeMinutes: ctx.settings.reminders.snoozeMinutes, challenges, rings };
  });
}
