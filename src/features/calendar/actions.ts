"use server";

import { z } from "zod";
import { parseOr, runLife, type LifeResult } from "@/features/life/server";
import { CALENDAR_SOURCES, type CalendarItem, type CalendarSource } from "./model";
import { loadCalendar } from "./server/service";

export async function calendarAction(raw: unknown): Promise<LifeResult<{ items: CalendarItem[]; failed: CalendarSource[] }>> {
  return runLife("calendar", [], async (ctx) => {
    const v = parseOr(z.object({ from: z.iso.date(), to: z.iso.date() }).refine((r) => r.from <= r.to), raw);
    const sources = ctx.settings.calendar.sources.filter((s) => (CALENDAR_SOURCES as readonly string[]).includes(s));
    return loadCalendar(ctx.db, ctx.user.id, v.from, v.to, sources, ctx.settings);
  });
}
