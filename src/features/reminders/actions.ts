"use server";

import { z } from "zod";
import type { Label } from "@/features/life/labels";
import { parseOr, runLife, type LifeResult } from "@/features/life/server";
import { reminderInputSchema, type ReminderRow, type RemindersSettings } from "./model";
import { rollReminders } from "@/features/schedule/server/service";
import { completeReminder, createReminder, deleteReminder, dismissReminder, dueReminders, listReminders, markNotified, rollMissedRepeats, snoozeReminder, updateReminder } from "./server/service";

const PATHS = ["/reminders", "/calendar", "/planner"];
const id = z.uuid();
type Res = Promise<LifeResult<{ reminders: ReminderRow[] }>>;
const listed = async (ctx: { db: Parameters<typeof listReminders>[0]; user: { id: string } }) => ({ reminders: await listReminders(ctx.db, ctx.user.id) });

export async function saveReminderAction(raw: unknown): Res {
  return runLife("reminders save", PATHS, async (ctx) => {
    const { reminderId, reminder } = parseOr(z.object({ reminderId: id.nullable(), reminder: reminderInputSchema }), raw, "Check the reminder.");
    if (reminderId) await updateReminder(ctx.db, ctx.user.id, reminderId, reminder);
    else await createReminder(ctx.db, ctx.user.id, reminder);
    return listed(ctx);
  });
}

export async function deleteReminderAction(raw: unknown): Res {
  return runLife("reminders delete", PATHS, async (ctx) => {
    await deleteReminder(ctx.db, ctx.user.id, parseOr(z.object({ reminderId: id }), raw).reminderId);
    return listed(ctx);
  });
}

export async function completeReminderAction(raw: unknown): Res {
  return runLife("reminders complete", PATHS, async (ctx) => {
    const v = parseOr(z.object({ reminderId: id, done: z.boolean() }), raw);
    await completeReminder(ctx.db, ctx.user.id, v.reminderId, v.done);
    return listed(ctx);
  });
}

export async function snoozeReminderAction(raw: unknown): Res {
  return runLife("reminders snooze", PATHS, async (ctx) => {
    const v = parseOr(z.object({ reminderId: id, minutes: z.number().int().min(1).max(10_080) }), raw);
    await snoozeReminder(ctx.db, ctx.user.id, v.reminderId, v.minutes);
    return listed(ctx);
  });
}

export async function dismissReminderAction(raw: unknown): Res {
  return runLife("reminders dismiss", PATHS, async (ctx) => {
    await dismissReminder(ctx.db, ctx.user.id, parseOr(z.object({ reminderId: id }), raw).reminderId);
    return listed(ctx);
  });
}

/** For the pop-up watcher: the reminders due now (and the alternatives a scroll check-in suggests), marked as announced so another tab does not show them again. */
export async function dueRemindersAction(): Promise<LifeResult<{ due: ReminderRow[]; prefs: RemindersSettings; swaps: Label[] }>> {
  return runLife("reminders due", [], async (ctx) => {
    await rollMissedRepeats(ctx.db, ctx.user.id);
    await rollReminders(ctx.db, ctx.user.id);
    const due = await dueReminders(ctx.db, ctx.user.id);
    await markNotified(ctx.db, ctx.user.id, due.map((r) => r.id));
    return { due, prefs: ctx.settings.reminders, swaps: ctx.settings.scroll.swaps };
  });
}
