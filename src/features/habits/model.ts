import { z } from "zod";
import { label, labelListSchema } from "@/features/life/labels";
import { dayDiff, isoWeekKey, monthOf, plusDays, weekdayOf } from "@/features/life/dates";

/**
 * Habits. Each habit is done a number of times (its target) in each period: a day, an ISO week, a month or a year; a CUSTOM habit
 * is daily on chosen weekdays only. Ticks are stored per period, so a weekly habit ticked on Tuesday counts for the whole week.
 */

export const FREQUENCIES = ["DAILY", "CUSTOM", "WEEKLY", "MONTHLY", "YEARLY"] as const;
export type Frequency = (typeof FREQUENCIES)[number];
export const FREQUENCY_LABEL: Record<Frequency, string> = { DAILY: "Every day", CUSTOM: "Chosen weekdays", WEEKLY: "Every week", MONTHLY: "Every month", YEARLY: "Every year" };
export const HABIT_STATUSES = ["ACTIVE", "COMPLETED", "ARCHIVED"] as const;
export type HabitStatus = (typeof HABIT_STATUSES)[number];

export const GRID_DAYS = [7, 14, 30] as const;

export const NOTIFY_SOUNDS = ["DEFAULT", "ALARM", "SILENT"] as const;
export type NotifySound = (typeof NOTIFY_SOUNDS)[number];
export const NOTIFY_SOUND_LABEL: Record<NotifySound, string> = { DEFAULT: "Notification sound", ALARM: "Alarm sound", SILENT: "No sound, only vibrate" };
export const MAX_NOTIFY_TIMES = 4;

export const habitsSchema = z.object({
  categories: labelListSchema([label("health", "Health", "#059669"), label("mind", "Mind", "#7c3aed"), label("learning", "Learning", "#2563eb"), label("home", "Home", "#d97706")]),
  gridDays: z.union([z.literal(7), z.literal(14), z.literal(30)]).default(14),
  showStats: z.boolean().default(true),
  showArchived: z.boolean().default(false),
  doneColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#22c55e"),
  /** Notifications of the My Hub phone app: what is left of each running challenge, at these times on these weekdays. */
  notify: z
    .object({
      enabled: z.boolean(),
      times: z
        .array(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose a time."))
        .min(1, "Keep at least one notification time.")
        .max(MAX_NOTIFY_TIMES, `At most ${MAX_NOTIFY_TIMES} notifications a day.`)
        .refine((l) => new Set(l).size === l.length, "Two notifications have the same time."),
      weekdays: z.array(z.number().int().min(0).max(6)).min(1, "Choose at least one weekday.").max(7),
      sound: z.enum(NOTIFY_SOUNDS),
    })
    .default({ enabled: true, times: ["20:00"], weekdays: [0, 1, 2, 3, 4, 5, 6], sound: "DEFAULT" }),
});
export type HabitsSettings = z.infer<typeof habitsSchema>;

export interface HabitRow {
  id: string;
  name: string;
  categoryId: string | null;
  description: string | null;
  startDate: string;
  endDate: string | null;
  frequency: Frequency;
  weekdays: number[];
  target: number;
  reminderTime: string | null;
  status: HabitStatus;
  /** The challenge it belongs to; null for tasks made before Challenges. */
  challengeId: string | null;
}

export const habitInputSchema = z
  .object({
    name: z.string().trim().min(1, "Name the task.").max(200),
    categoryId: z.string().max(40).nullable(),
    description: z.string().max(2000).nullable(),
    startDate: z.iso.date(),
    endDate: z.iso.date().nullable(),
    frequency: z.enum(FREQUENCIES),
    weekdays: z.array(z.number().int().min(0).max(6)).max(7),
    target: z.number().int().min(1, "At least once.").max(100),
    reminderTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable(),
    challengeId: z.uuid().nullable().default(null),
  })
  .refine((h) => h.frequency !== "CUSTOM" || h.weekdays.length > 0, { message: "Choose at least one weekday.", path: ["weekdays"] })
  .refine((h) => !h.endDate || h.endDate >= h.startDate, { message: "The end date is before the start date.", path: ["endDate"] });
export type HabitInput = z.infer<typeof habitInputSchema>;

/** The period a date falls in, for this habit: "2026-12-06", "2026-W49", "2026-12" or "2026". */
export function periodKey(frequency: Frequency, date: string): string {
  if (frequency === "WEEKLY") return isoWeekKey(date);
  if (frequency === "MONTHLY") return monthOf(date);
  if (frequency === "YEARLY") return date.slice(0, 4);
  return date;
}

/** Whether the habit is meant to be done on this date (inside its dates, and on a chosen weekday for CUSTOM). */
export function scheduledOn(h: Pick<HabitRow, "startDate" | "endDate" | "frequency" | "weekdays">, date: string): boolean {
  if (date < h.startDate || (h.endDate && date > h.endDate)) return false;
  return h.frequency !== "CUSTOM" || h.weekdays.includes(weekdayOf(date));
}

/** The first date of the period before the one holding `date`… walking back one period at a time. */
function previousPeriodDate(frequency: Frequency, date: string): string {
  if (frequency === "WEEKLY") return plusDays(date, -7);
  if (frequency === "MONTHLY") return plusDays(`${monthOf(date)}-01`, -1);
  if (frequency === "YEARLY") return plusDays(`${date.slice(0, 4)}-01-01`, -1);
  return plusDays(date, -1);
}

export type Counts = ReadonlyMap<string, number>;

/**
 * The current streak: periods in a row, up to now, done at least `target` times. The period holding today counts when done,
 * and does not break the streak while it is still open. CUSTOM habits skip days they are not meant for.
 */
export function currentStreak(h: HabitRow, counts: Counts, today: string): number {
  let streak = 0;
  let date = h.endDate && h.endDate < today ? h.endDate : today;
  let first = true;
  for (let i = 0; i < 3660 && date >= h.startDate; i++, date = previousPeriodDate(h.frequency, date)) {
    if (!scheduledOn(h, date) && h.frequency === "CUSTOM") continue;
    const done = (counts.get(periodKey(h.frequency, date)) ?? 0) >= h.target;
    if (done) streak++;
    else if (!first) break;
    first = false;
  }
  return streak;
}

/** The longest run ever, and how many periods so far were done (completion rate). */
export function habitStats(h: HabitRow, counts: Counts, today: string): { best: number; done: number; due: number; rate: number } {
  let best = 0;
  let run = 0;
  let done = 0;
  let due = 0;
  const last = h.endDate && h.endDate < today ? h.endDate : today;
  const seen = new Set<string>();
  for (let date = h.startDate, i = 0; date <= last && i < 3660; date = plusDays(date, 1), i++) {
    if (!scheduledOn(h, date)) continue;
    const key = periodKey(h.frequency, date);
    if (seen.has(key)) continue;
    seen.add(key);
    const ok = (counts.get(key) ?? 0) >= h.target;
    const open = key === periodKey(h.frequency, today);
    if (!open || ok) due++;
    if (ok) {
      done++;
      run++;
      best = Math.max(best, run);
    } else if (!open) run = 0;
  }
  return { best, done, due, rate: due ? Math.round((done / due) * 100) : 0 };
}

/** The days the grid shows, oldest first, ending today. */
export const gridDates = (today: string, days: number) => Array.from({ length: days }, (_, i) => plusDays(today, i - days + 1));

/** Days between two dates, inclusive, for checks loading. */
export const spanDays = (from: string, to: string) => dayDiff(from, to) + 1;
