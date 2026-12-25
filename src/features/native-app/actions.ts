"use server";

import { runLife, type LifeResult } from "@/features/life/server";
import type { PhoneAlert } from "./model";
import { phoneAlerts } from "./server/service";

/** The reminders the phone app should ring in the coming days; none when notifications are turned off in Settings. */
export async function phoneAlertsAction(): Promise<LifeResult<{ alerts: PhoneAlert[] }>> {
  return runLife("phone alerts", [], async (ctx) => ({ alerts: ctx.settings.reminders.browserNotifications ? await phoneAlerts(ctx.db, ctx.user.id) : [] }));
}
