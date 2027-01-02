import { z } from "zod";
import { label, labelListSchema } from "@/features/life/labels";
import { istDateOf, istInstant, istTimeOf } from "@/features/quick-pay/datetime";
import { formatINR } from "@/lib/finance";
import { addMonthsClamped } from "@/lib/date-range";
import { WEEKDAY_SHORT, dayDiff, plusDays, weekdayOf } from "@/features/life/dates";
import { SCROLL_SOURCES } from "@/features/less-scroll/model";

/**
 * Reminders you set yourself. One pops up while the app is open (and as a browser notification when allowed) at its time or,
 * after a snooze, at the snooze time. Each moment is announced once: `notifiedAt` records it. A repeating reminder moves to its
 * next time when marked done.
 */

export const REPEATS = ["NONE", "DAILY", "WEEKLY", "MONTHLY", "YEARLY"] as const;
export type PlainRepeat = (typeof REPEATS)[number];
/** Your own: every so many days, chosen weekdays (0 Sunday … 6 Saturday), or chosen dates of every month (31: its last day). */
export type Repeat = PlainRepeat | `EVERY:${string}` | `WEEKDAYS:${string}` | `DATES:${string}`;
export const CUSTOM_REPEAT = /^(EVERY:([2-9]|[1-9]\d|[1-2]\d\d|3[0-5]\d|36[0-5])|WEEKDAYS:[0-6](,[0-6]){0,6}|DATES:([1-9]|[12]\d|3[01])(,([1-9]|[12]\d|3[01])){0,30})$/;
export const repeatNumbers = (r: string): number[] => (r.includes(":") ? r.split(":")[1]!.split(",").map(Number) : []);
export const isCustom = (r: Repeat) => r.includes(":");
export function repeatLabel(r: Repeat): string {
  const n = repeatNumbers(r);
  if (r.startsWith("EVERY:")) return `Every ${n[0]} days`;
  if (r.startsWith("WEEKDAYS:")) return `Every ${n.map((d) => WEEKDAY_SHORT[d]).join(", ")}`;
  if (r.startsWith("DATES:")) return `Every month on ${n.join(", ")}`;
  return REPEAT_LABEL[r as PlainRepeat];
}
/** The day after `from` a repeat that started on `start` falls on. */
export function nextRepeatDay(start: string, repeat: Repeat, from: string): string | null {
  if (repeat === "NONE") return null;
  const n = repeatNumbers(repeat);
  if (repeat === "MONTHLY" || repeat === "YEARLY") {
    for (let i = 1; i < 2000; i++) {
      const d = addMonthsClamped(start, repeat === "YEARLY" ? i * 12 : i);
      if (d > from) return d;
    }
    return null;
  }
  const step = repeat === "DAILY" ? 1 : repeat === "WEEKLY" ? 7 : repeat.startsWith("EVERY:") ? n[0]! : 0;
  if (step) return plusDays(start, (Math.max(0, Math.floor(dayDiff(start, from) / step)) + 1) * step);
  for (let d = plusDays(from, 1), i = 0; i < 400; d = plusDays(d, 1), i++) {
    if (repeat.startsWith("WEEKDAYS:") ? n.includes(weekdayOf(d)) : n.includes(+d.slice(8, 10)) || (plusDays(d, 1).endsWith("-01") && n.some((x) => x > +d.slice(8, 10)))) return d;
  }
  return null;
}
export const REPEAT_LABEL: Record<PlainRepeat, string> = { NONE: "Does not repeat", DAILY: "Every day", WEEKLY: "Every week", MONTHLY: "Every month", YEARLY: "Every year" };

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
/** Made by My Hub itself from tasks, EMIs, goals and the schedule: they pop up like your own, but are not listed on the Reminders page. */
export const MADE_SOURCES: readonly string[] = ["planner-day", "todo-evening", "todo-morning", "schedule-day", "emi", "savings", "milestone", "milestone-done"];
/** A happy note needs no answer, only to be seen. */
export const NEWS_SOURCES: readonly string[] = ["savings", "milestone-done"];
/** The first button of the pop-up, where "Completed" would say too little. */
export const DONE_LABEL: Record<string, string> = { emi: "Paid", "todo-evening": "Move to tomorrow", "todo-morning": "Okay", "schedule-day": "Okay", milestone: "Okay", savings: "Great!", "milestone-done": "Great!" };
export const doneLabel = (r: { sourceType: string | null }) => DONE_LABEL[r.sourceType ?? ""] ?? "Completed";
/** Whether it is one of the Reminders page's own, which ask Completed, Decline or Snooze. */
export const isOwnReminder = (r: { sourceType: string | null }) => !OTHER_SOURCES.includes(r.sourceType ?? "");

/** In a debt reminder's description: its amount is whatever remains that day (kept current by notify/server/sync). */
export const DEBT_REMAINING = "The full remaining amount.";
export const debtReminderTitle = (name: string, paise: number) => (paise > 0 ? `Ask ${name} for ${formatINR(paise)}` : `${name} has nothing left to pay`);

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
  const start = istDateOf(dueAt);
  // From the day before now's, so a time still to come today counts.
  const before = plusDays(istDateOf(now), -1);
  let date = nextRepeatDay(start, repeat, before > start ? before : start);
  while (date) {
    const at = istInstant(date, time);
    if (at.getTime() > now.getTime()) return at;
    date = nextRepeatDay(start, repeat, date);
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
  else for (let d = nextRepeatDay(day, repeat, day); d && d <= today; d = nextRepeatDay(day, repeat, d)) latest = d;
  return latest && latest > day ? istInstant(latest, istTimeOf(dueAt)) : null;
}

export const reminderInputSchema = z.object({
  title: z.string().trim().min(1, "Give the reminder a title.").max(200),
  description: z.string().max(2000).nullable(),
  categoryId: z.string().max(40).nullable(),
  date: z.iso.date(),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose a time."),
  remindMe: z.boolean(),
  repeat: z.string().refine((r): r is Repeat => (REPEATS as readonly string[]).includes(r) || CUSTOM_REPEAT.test(r), "Choose the days it repeats on.").transform((r) => r as Repeat),
  sourceType: z.enum(["planner", "habit", "todo", "credit", "debt", "debt-quiet"]).nullable().default(null),
  sourceId: z.uuid().nullable().default(null),
});
export type ReminderInput = z.infer<typeof reminderInputSchema>;

/** "In 5 min", "1 hr", "1 day" for a snooze choice. */
export const snoozeLabel = (m: number) => (m < 60 ? `${m} min` : m % 1440 === 0 ? `${m / 1440} day${m === 1440 ? "" : "s"}` : m % 60 === 0 ? `${m / 60} hr` : `${m} min`);
