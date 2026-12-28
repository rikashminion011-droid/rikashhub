"use server";

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { parseOr, runLife, type LifeResult } from "@/features/life/server";
import { deleteEvent, deleteNight, loadTracking, recordSleepAction, saveCheckin, updateEvent, type SleepTrackData } from "./server/tracking";
import { checkinSchema } from "./tracking";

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
    const { eventId } = await recordSleepAction(ctx.db, ctx.user.id, ctx.settings.sleepTrack, press);
    return { ...(await load(ctx)), eventId };
  });
}

export async function updateSleepEventAction(raw: unknown): Res {
  return runLife("sleep event update", PATHS, async (ctx) => {
    const v = parseOr(z.object({ eventId: z.uuid(), at: z.iso.datetime(), note: z.string().max(500).nullable() }), raw);
    await updateEvent(ctx.db, ctx.user.id, ctx.settings.sleepTrack, v.eventId, new Date(v.at), v.note);
    return load(ctx);
  });
}

export async function deleteSleepEventAction(raw: unknown): Res {
  return runLife("sleep event delete", PATHS, async (ctx) => {
    await deleteEvent(ctx.db, ctx.user.id, ctx.settings.sleepTrack, parseOr(z.object({ eventId: z.uuid() }), raw).eventId);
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
