"use server";

import { z } from "zod";
import { parseOr, runLife, type LifeResult } from "@/features/life/server";
import { addEvent, deleteEvent, deleteNight, loadTracking, saveCheckin, updateEvent, type SleepTrackData } from "./server/tracking";
import { checkinSchema } from "./tracking";

const PATHS = ["/sleep", "/calendar", "/quick-pay"];
type Res = Promise<LifeResult<{ data: SleepTrackData }>>;
const load = async (ctx: { db: Parameters<typeof loadTracking>[0]; user: { id: string } }) => ({ data: await loadTracking(ctx.db, ctx.user.id) });

export async function sleepEventAction(raw: unknown): Res {
  return runLife("sleep event", PATHS, async (ctx) => {
    const v = parseOr(z.object({ actionId: z.string().min(1).max(40), at: z.iso.datetime().nullable(), note: z.string().max(500).nullable() }), raw);
    await addEvent(ctx.db, ctx.user.id, ctx.settings.sleepTrack, v.actionId, v.at ? new Date(v.at) : new Date(), v.note);
    return load(ctx);
  });
}

export async function updateSleepEventAction(raw: unknown): Res {
  return runLife("sleep event update", PATHS, async (ctx) => {
    const v = parseOr(z.object({ eventId: z.uuid(), at: z.iso.datetime(), note: z.string().max(500).nullable() }), raw);
    await updateEvent(ctx.db, ctx.user.id, v.eventId, new Date(v.at), v.note);
    return load(ctx);
  });
}

export async function deleteSleepEventAction(raw: unknown): Res {
  return runLife("sleep event delete", PATHS, async (ctx) => {
    await deleteEvent(ctx.db, ctx.user.id, parseOr(z.object({ eventId: z.uuid() }), raw).eventId);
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
