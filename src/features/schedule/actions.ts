"use server";

import { z } from "zod";
import { parseOr, runLife, type LifeContext, type LifeResult } from "@/features/life/server";
import { scheduleInputSchema, type ScheduleEvent } from "./model";
import { deleteEvent, listSchedule, saveEvent, skipDay } from "./server/service";

const PATHS = ["/schedule", "/calendar"];
const id = z.uuid();
type Res = Promise<LifeResult<{ events: ScheduleEvent[] }>>;
const listed = async (ctx: LifeContext) => ({ events: await listSchedule(ctx.db, ctx.user.id) });

export async function saveScheduleAction(raw: unknown): Res {
  return runLife("schedule save", PATHS, async (ctx) => {
    const v = parseOr(z.object({ eventId: id.nullable(), event: scheduleInputSchema }), raw, "Check the entry.");
    await saveEvent(ctx.db, ctx.user.id, v.eventId, v.event);
    return listed(ctx);
  });
}

export async function deleteScheduleAction(raw: unknown): Res {
  return runLife("schedule delete", PATHS, async (ctx) => {
    await deleteEvent(ctx.db, ctx.user.id, parseOr(z.object({ eventId: id }), raw).eventId);
    return listed(ctx);
  });
}

export async function skipScheduleDayAction(raw: unknown): Res {
  return runLife("schedule skip day", PATHS, async (ctx) => {
    const v = parseOr(z.object({ eventId: id, date: z.iso.date() }), raw);
    await skipDay(ctx.db, ctx.user.id, v.eventId, v.date);
    return listed(ctx);
  });
}
