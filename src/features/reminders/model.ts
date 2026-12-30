import { z } from "zod";
import { label, labelListSchema } from "@/features/life/labels";
import { istDateOf, istInstant, istTimeOf } from "@/features/quick-pay/datetime";
import { addMonthsClamped } from "@/lib/date-range";
import { plusDays } from "@/features/life/dates";
import { SCROLL_SOURCES } from "@/features/less-scroll/model";

/**
 * Reminders you set yourself. One pops up while the app is open (and as a browser notification when allowed) at its time or,
 * after a snooze, at the snooze time. Each moment is announced once: `notifiedAt` records it. A repeating reminder moves to its
 * next time when marked done.
 */

export const REPEATS = ["NONE", "DAILY", "WEEKLY", "MONTHLY", "YEARLY"] as const;
export type Repeat = (typeof REPEATS)[number];
export const REPEAT_LABEL: Record<Repeat, string> = { NONE: "Does not repeat", DAILY: "Every day", WEEKLY: "Every week", MONTHLY: "Every month", YEARLY: "Every year" };

export const REMINDER_VIEWS = ["today", "upcoming", "overdue", "completed", "all"] as const;
export type ReminderView = (typeof REMINDER_VIEWS)[number];
export const REMINDER_VIEW_LABEL: Record<ReminderView, string> = { today: "Today", upcoming: "Upcoming", overdue: "Overdue", completed: "Completed", all: "All" };

export const remindersSchema = z.object({
  categories: labelListSchema([label("personal", "Personal", "#7c3aed"), label("work", "Work", "#2563eb"), label("bills", "Bills", "#dc2626"), label("health", "Health", "#059669")]),
  defaultView: z.enum(REMINDER_VIEWS).default("today"),
  /** The snooze choices, in minutes. */
  snoozeMinutes: z.array(z.number().int().min(1).max(10_080)).min(1).max(10).default([5, 10, 30, 60]),
  /** Also show a browser notification (when the browser allows it). */
  browserNotifications: z.boolean().default(true),
  sound: z.boolean().default(true),
  /** New reminders start with "Remind me" ticked. */
  remindByDefault: z.boolean().default(true),
});
export type RemindersSettings = z.infer<typeof remindersSchema>;

export interface ReminderRow {
  id: string;
  title: string;
  description: string | null;
  categoryId: string | null;
  /** ISO instant. */
  dueAt: string;
  remindMe: boolean;
  repeat: Repeat;
  status: "ACTIVE" | "COMPLETED";
  snoozedUntil: string | null;
  notifiedAt: string | null;
  completedAt: string | null;
  sourceType: string | null;
  sourceId: string | null;
}

/** Sources with their own page and pop-up: My Schedule and Less Scrolling. */
export const OTHER_SOURCES: readonly string[] = ["schedule", ...SCROLL_SOURCES];
/** Whether it is one of the Reminders page's own, which ask Completed, Decline or Snooze. */
export const isOwnReminder = (r: { sourceType: string | null }) => !OTHER_SOURCES.includes(r.sourceType ?? "");

/** When it next goes off: the snooze time, else its time. */
export const alertAt = (r: Pick<ReminderRow, "dueAt" | "snoozedUntil">) => r.snoozedUntil ?? r.dueAt;

/** Whether it should pop up now: active, wanted, its moment has come and that moment was not announced yet. */
export function isDueNow(r: ReminderRow, now: Date): boolean {
  if (r.status !== "ACTIVE" || !r.remindMe) return false;
  const at = new Date(alertAt(r)).getTime();
  if (at > now.getTime()) return false;
  return !r.notifiedAt || new Date(r.notifiedAt).getTime() < at;
}

export function reminderState(r: ReminderRow, now: Date): "completed" | "overdue" | "today" | "upcoming" {
  if (r.status === "COMPLETED") return "completed";
  const at = new Date(alertAt(r));
  if (at.getTime() < now.getTime()) return "overdue";
  return istDateOf(at) === istDateOf(now) ? "today" : "upcoming";
}

export function inView(r: ReminderRow, view: ReminderView, now: Date): boolean {
  const s = reminderState(r, now);
  if (view === "all") return true;
  if (view === "today") return s === "today" || (s === "overdue" && istDateOf(new Date(alertAt(r))) === istDateOf(now));
  return s === view;
}

/** The next time of a repeating reminder after `dueAt`, past `now` (missed repeats are skipped), in IST. Null for NONE. */
export function nextDue(dueAt: Date, repeat: Repeat, now: Date): Date | null {
  if (repeat === "NONE") return null;
  const time = istTimeOf(dueAt);
  const day = istDateOf(dueAt);
  let date = istDateOf(dueAt);
  for (let i = 1; i < 2000; i++) {
    date = repeat === "DAILY" ? plusDays(date, 1) : repeat === "WEEKLY" ? plusDays(date, 7) : addMonthsClamped(day, repeat === "YEARLY" ? i * 12 : i);
    const at = istInstant(date, time);
    if (at.getTime() > now.getTime()) return at;
  }
  return null;
}

/**
 * Where a repeating reminder that was missed belongs now: its latest time on or before today, or null when it should stay. An
 * every-day one is therefore always on today's list; a weekly or monthly one stays overdue until its next day arrives.
 */
export function missedMovesTo(dueAt: Date, repeat: Repeat, now: Date): Date | null {
  if (repeat === "NONE") return null;
  const day = istDateOf(dueAt);
  const today = istDateOf(now);
  let latest: string | null = null;
  if (repeat === "DAILY") latest = today;
  else
    for (let i = 1; i < 2000; i++) {
      const date = repeat === "WEEKLY" ? plusDays(day, 7 * i) : addMonthsClamped(day, repeat === "YEARLY" ? i * 12 : i);
      if (date > today) break;
      latest = date;
    }
  return latest && latest > day ? istInstant(latest, istTimeOf(dueAt)) : null;
}

export const reminderInputSchema = z.object({
  title: z.string().trim().min(1, "Give the reminder a title.").max(200),
  description: z.string().max(2000).nullable(),
  categoryId: z.string().max(40).nullable(),
  date: z.iso.date(),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose a time."),
  remindMe: z.boolean(),
  repeat: z.enum(REPEATS),
  sourceType: z.enum(["planner", "habit", "todo"]).nullable().default(null),
  sourceId: z.uuid().nullable().default(null),
});
export type ReminderInput = z.infer<typeof reminderInputSchema>;

/** "In 5 min", "1 hr", "1 day" for a snooze choice. */
export const snoozeLabel = (m: number) => (m < 60 ? `${m} min` : m % 1440 === 0 ? `${m / 1440} day${m === 1440 ? "" : "s"}` : m % 60 === 0 ? `${m / 60} hr` : `${m} min`);
