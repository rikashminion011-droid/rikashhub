"use server";

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { parseOr, runLife, type LifeResult } from "@/features/life/server";
import type { Ring } from "./alarms";
import { comingRings, loadAlarms, noteWake, startNap, stopRing, type AlarmData } from "./server/alarms";
import { deleteEvent, deleteNight, loadTracking, recordSleepAction, saveCheckin, updateEvent, type SleepTrackData } from "./server/tracking";
import { checkinSchema, withFour } from "./tracking";

const PATHS = ["/sleep", "/calendar", "/quick-pay"];
type Res = Promise<LifeResult<{ data: SleepTrackData }>>;
const load = async (ctx: { db: Parameters<typeof loadTracking>[0]; user: { id: string } }) => ({ data: await loadTracking(ctx.db, ctx.user.id) });

/** Reads the actions again, for a screen left open while something was recorded elsewhere. */
export async function sleepReloadAction(): Res {
  return runLife("sleep reload", [], load);
}

export async function sleepEventAction(raw: unknown): Promise<LifeResult<{ data: SleepTrackData; eventId: string }>> {
  return runLife("sleep event", PATHS, async (ctx) => {
    const v = parseOr(z.object({ actionId: z.string().min(1).max(40), at: z.iso.datetime().nullable(), note: z.string().max(500).nullable(), requestId: z.uuid().optional() }), raw);
    const press = { requestId: v.requestId ?? randomUUID(), actionId: v.actionId, at: v.at ? new Date(v.at) : null, note: v.note };
    const { eventId, at } = await recordSleepAction(ctx.db, ctx.user.id, withFour(ctx.settings.sleepTrack), press);
    const settings = withFour(ctx.settings.sleepTrack);
    // Only an extra beside the night: the press is saved whether or not it works.
    if (settings.actions.find((a) => a.id === v.actionId)?.kind === "wake") await noteWake(ctx.db, ctx.user.id, eventId, new Date(at)).catch((error) => console.error("[sleep] could not compare with the alarm", error));
    return { ...(await load(ctx)), eventId };
  });
}

export async function updateSleepEventAction(raw: unknown): Res {
  return runLife("sleep event update", PATHS, async (ctx) => {
    const v = parseOr(z.object({ eventId: z.uuid(), at: z.iso.datetime(), note: z.string().max(500).nullable() }), raw);
    await updateEvent(ctx.db, ctx.user.id, withFour(ctx.settings.sleepTrack), v.eventId, new Date(v.at), v.note);
    return load(ctx);
  });
}

export async function deleteSleepEventAction(raw: unknown): Res {
  return runLife("sleep event delete", PATHS, async (ctx) => {
    await deleteEvent(ctx.db, ctx.user.id, withFour(ctx.settings.sleepTrack), parseOr(z.object({ eventId: z.uuid() }), raw).eventId);
    return load(ctx);
  });
}

export async function sleepCheckinAction(raw: unknown): Res {
  return runLife("sleep checkin", PATHS, async (ctx) => {
    await saveCheckin(ctx.db, ctx.user.id, parseOr(checkinSchema, raw, "Check the check-in."));
    return load(ctx);
  });
}

export async function deleteSleepNightAction(raw: unknown): Res {
  return runLife("sleep night delete", PATHS, async (ctx) => {
    await deleteNight(ctx.db, ctx.user.id, parseOr(z.object({ eventIds: z.array(z.uuid()).min(1).max(200) }), raw).eventIds);
    return load(ctx);
  });
}

type Alarms = Promise<LifeResult<{ alarms: AlarmData }>>;
export async function alarmsAction(): Alarms {
  return runLife("alarms", [], async (ctx) => ({ alarms: await loadAlarms(ctx.db, ctx.user.id) }));
}
export async function startNapAction(raw: unknown): Alarms {
  return runLife("nap start", ["/sleep", "/alarms", "/quick-pay"], async (ctx) => {
    const { minutes } = parseOr(z.object({ minutes: z.number().int().min(1, "A nap is at least 1 minute.").max(300, "A nap is at most 5 hours.") }), raw);
    await startNap(ctx.db, ctx.user.id, minutes, ctx.settings.sleepTrack.nap.sound);
    return { alarms: await loadAlarms(ctx.db, ctx.user.id) };
  });
}
export async function stopRingAction(raw: unknown): Alarms {
  return runLife("alarm stop", ["/sleep", "/alarms", "/quick-pay"], async (ctx) => {
    await stopRing(ctx.db, ctx.user.id, parseOr(z.object({ itemId: z.uuid() }), raw).itemId);
    return { alarms: await loadAlarms(ctx.db, ctx.user.id) };
  });
}
/** What rings today and tomorrow, for the page to ring while it is open. */
export async function ringsAction(): Promise<LifeResult<{ rings: Ring[] }>> {
  return runLife("rings", [], async (ctx) => ({ rings: await comingRings(ctx.db, ctx.user.id, 1) }));
}
