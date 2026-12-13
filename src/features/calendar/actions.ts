"use server";

import { z } from "zod";
import { parseOr, runLife, type LifeResult } from "@/features/life/server";
import { saveSettingsSection } from "@/features/quick-pay/server/prefs";
import { CALENDAR_SOURCES, visibleSources, type CalendarItem, type CalendarSource } from "./model";
import { loadCalendar } from "./server/service";

/** Everything with a date between `from` and `to`, for the sources ticked in the calendar's dropdown. */
export async function calendarAction(raw: unknown): Promise<LifeResult<{ items: CalendarItem[]; failed: CalendarSource[] }>> {
  return runLife("calendar", [], async (ctx) => {
    const v = parseOr(z.object({ from: z.iso.date(), to: z.iso.date(), sources: z.array(z.enum(CALENDAR_SOURCES)).max(CALENDAR_SOURCES.length).optional() }).refine((r) => r.from <= r.to), raw);
    return loadCalendar(ctx.db, ctx.user.id, v.from, v.to, v.sources ?? visibleSources(ctx.settings.calendar), ctx.settings);
  });
}

/** Keeps what the calendar shows (null is "All") on the account, until it is changed again. */
export async function saveCalendarFilterAction(raw: unknown): Promise<LifeResult<{ visible: CalendarSource[] | null }>> {
  return runLife("calendar filter", [], async (ctx) => {
    const visible = parseOr(z.array(z.enum(CALENDAR_SOURCES)).max(CALENDAR_SOURCES.length).nullable(), raw);
    const saved = await saveSettingsSection(ctx.db, ctx.user.id, "calendar", { ...ctx.settings.calendar, visible });
    return { visible: saved.calendar.visible };
  });
}
