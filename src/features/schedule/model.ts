import { z } from "zod";
import { formatDay, formatTime, plusDays, weekdayOf } from "@/features/life/dates";
import { istDateOf, istInstant } from "@/features/quick-pay/datetime";

/**
 * My Schedule: appointments, plans and anything else with a date. An entry can repeat, with weekdays and single dates left out.
 * One row is kept for each entry; the days it falls on are worked out here (occursOn), in India time.
 */

export const KINDS = ["APPOINTMENT", "MEETING", "PLAN", "EVENT", "BIRTHDAY", "OTHER"] as const;
export type Kind = (typeof KINDS)[number];
export const KIND_LABEL: Record<Kind, string> = { APPOINTMENT: "Appointment", MEETING: "Meeting", PLAN: "Plan", EVENT: "Event", BIRTHDAY: "Birthday", OTHER: "Other" };

export const IMPORTANCES = ["URGENT", "IMPORTANT", "STANDARD", "LOW"] as const;
export type Importance = (typeof IMPORTANCES)[number];
export const IMPORTANCE_LABEL: Record<Importance, string> = { URGENT: "Urgent", IMPORTANT: "Important", STANDARD: "Standard", LOW: "Low" };
export const IMPORTANCE_COLOR: Record<Importance, string> = { URGENT: "#dc2626", IMPORTANT: "#ea580c", STANDARD: "#0d9488", LOW: "#64748b" };

export const REPEATS = ["NONE", "DAILY", "WEEKLY", "MONTHLY", "YEARLY", "CUSTOM"] as const;
export type Repeat = (typeof REPEATS)[number];
export const REPEAT_LABEL: Record<Repeat, string> = { NONE: "Does not repeat", DAILY: "Every day", WEEKLY: "Every week", MONTHLY: "Every month", YEARLY: "Every year", CUSTOM: "Chosen weekdays" };

/** Minutes before the start. An entry without a time counts as starting at 9 AM. */
export const REMIND_CHOICES = [0, 5, 10, 15, 30, 60, 120, 1440, 2880, 10_080] as const;
export const remindLabel = (m: number) => (m === 0 ? "At the time" : m < 60 ? `${m} minutes before` : m < 1440 ? `${m / 60} hour${m === 60 ? "" : "s"} before` : m === 10_080 ? "1 week before" : `${m / 1440} day${m === 1440 ? "" : "s"} before`);
export const ALL_DAY_TIME = "09:00";

export const SCHEDULE_VIEWS = ["month", "week", "day"] as const;
export type ScheduleView = (typeof SCHEDULE_VIEWS)[number];
export const SCHEDULE_VIEW_LABEL: Record<ScheduleView, string> = { month: "Monthly", week: "Weekly", day: "Daily" };

export interface ScheduleEvent {
  id: string;
  title: string;
  kind: Kind;
  importance: Importance;
  /** The first (or only) day. */
  date: string;
  /** "HH:mm"; null for all day. */
  startTime: string | null;
  endTime: string | null;
  notes: string | null;
  repeat: Repeat;
  /** For CUSTOM: 0 Sunday … 6 Saturday. */
  repeatWeekdays: number[];
  /** The last day it can fall on; null for no end. */
  repeatUntil: string | null;
  /** Exception days: weekdays, and single dates, it does not fall on. */
  exceptWeekdays: number[];
  exceptDates: string[];
  remindMinutes: number | null;
}

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose a time.");
const weekdays = z.array(z.number().int().min(0).max(6)).max(7).transform((w) => [...new Set(w)].sort((a, b) => a - b));

export const scheduleInputSchema = z
  .object({
    title: z.string().trim().min(1, "Give it a title.").max(200),
    kind: z.enum(KINDS),
    importance: z.enum(IMPORTANCES),
    date: z.iso.date("Choose a date."),
    startTime: time.nullable(),
    endTime: time.nullable(),
    notes: z.string().max(4000).nullable(),
    repeat: z.enum(REPEATS),
    repeatWeekdays: weekdays,
    repeatUntil: z.iso.date().nullable(),
    exceptWeekdays: weekdays,
    exceptDates: z
      .array(z.iso.date())
      .max(400, "At most 400 exception dates.")
      .transform((d) => [...new Set(d)].sort()),
    remindMinutes: z.number().int().min(0).max(10_080).nullable(),
  })
  .refine((e) => !e.endTime || e.startTime !== null, { message: "Choose a start time too.", path: ["startTime"] })
  .refine((e) => !e.endTime || !e.startTime || e.endTime > e.startTime, { message: "The end time must be after the start time.", path: ["endTime"] })
  .refine((e) => e.repeat !== "CUSTOM" || e.repeatWeekdays.length > 0, { message: "Choose at least one weekday to repeat on.", path: ["repeatWeekdays"] })
  .refine((e) => e.repeat === "NONE" || !e.repeatUntil || e.repeatUntil >= e.date, { message: "The repeat ends before it starts.", path: ["repeatUntil"] })
  // What only matters to a repeating entry is dropped from one that does not repeat.
  .transform((e) => ({ ...e, repeatWeekdays: e.repeat === "CUSTOM" ? e.repeatWeekdays : [], ...(e.repeat === "NONE" ? { repeatUntil: null, exceptWeekdays: [], exceptDates: [] } : {}) }))
  .refine((e) => e.repeat === "NONE" || nextOccurrence(e, e.date) !== null, { message: "The exceptions leave out every day. Leave at least one day in.", path: ["exceptWeekdays"] });
export type ScheduleInput = z.infer<typeof scheduleInputSchema>;

type Rule = Pick<ScheduleEvent, "date" | "repeat" | "repeatWeekdays" | "repeatUntil" | "exceptWeekdays" | "exceptDates">;

const lastDayOf = (month: string) => new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).getUTCDate();

/** Whether an entry falls on a date. A monthly one on the 31st falls on the last day of a shorter month (and 29 Feb on the 28th). */
export function occursOn(e: Rule, date: string): boolean {
  if (e.repeat === "NONE") return date === e.date;
  if (date < e.date || (e.repeatUntil && date > e.repeatUntil)) return false;
  const weekday = weekdayOf(date);
  if (e.exceptWeekdays.includes(weekday) || e.exceptDates.includes(date)) return false;
  const sameDay = () => +date.slice(8, 10) === Math.min(+e.date.slice(8, 10), lastDayOf(date));
  switch (e.repeat) {
    case "DAILY":
      return true;
    case "WEEKLY":
      return weekday === weekdayOf(e.date);
    case "MONTHLY":
      return sameDay();
    case "YEARLY":
      return date.slice(5, 7) === e.date.slice(5, 7) && sameDay();
    case "CUSTOM":
      return e.repeatWeekdays.includes(weekday);
  }
}

/** The first day it falls on, on or after `from`; null when there is none (looking at most ten years ahead). */
export function nextOccurrence(e: Rule, from: string): string | null {
  if (e.repeat === "NONE") return e.date >= from ? e.date : null;
  const last = e.repeatUntil;
  for (let d = from > e.date ? from : e.date, i = 0; i < 3660 && (!last || d <= last); d = plusDays(d, 1), i++) if (occursOn(e, d)) return d;
  return null;
}

/** The entries of one day: all-day ones first, then by time, the more important first at the same time. */
export function eventsOn(events: readonly ScheduleEvent[], date: string): ScheduleEvent[] {
  return events
    .filter((e) => occursOn(e, date))
    .sort((a, b) => (a.startTime ?? "").localeCompare(b.startTime ?? "") || IMPORTANCES.indexOf(a.importance) - IMPORTANCES.indexOf(b.importance) || a.title.localeCompare(b.title));
}

/** When the entry's reminder for one of its days is due. */
export const alertAt = (e: Pick<ScheduleEvent, "startTime" | "remindMinutes">, date: string) => new Date(istInstant(date, e.startTime ?? ALL_DAY_TIME).getTime() - (e.remindMinutes ?? 0) * 60_000);

/**
 * When it should next remind you, and for which day. Normally the next alert still to come. With `catchUp` (just saved), an entry
 * that has not started yet but whose alert time has already passed reminds you now.
 */
export function nextAlert(e: Rule & Pick<ScheduleEvent, "startTime" | "remindMinutes">, now: Date, catchUp = false): { at: Date; date: string } | null {
  if (e.remindMinutes === null) return null;
  for (let date = nextOccurrence(e, istDateOf(now)); date; date = nextOccurrence(e, plusDays(date, 1))) {
    const start = istInstant(date, e.startTime ?? ALL_DAY_TIME);
    const at = alertAt(e, date);
    if (at.getTime() > now.getTime()) return { at, date };
    if (catchUp && start.getTime() > now.getTime()) return { at: now, date };
  }
  return null;
}

export const timeText = (e: Pick<ScheduleEvent, "startTime" | "endTime">) => (e.startTime ? `${formatTime(e.startTime)}${e.endTime ? ` – ${formatTime(e.endTime)}` : ""}` : "All day");

/** The line under the title in the reminder pop-up. */
export const alertText = (e: Pick<ScheduleEvent, "kind" | "startTime" | "endTime" | "notes">, date: string) => `${KIND_LABEL[e.kind]} on ${formatDay(date)}, ${e.startTime ? timeText(e) : "all day"}${e.notes ? ` · ${e.notes.slice(0, 300)}` : ""}`;
