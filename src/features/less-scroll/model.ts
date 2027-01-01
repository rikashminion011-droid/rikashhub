import { z } from "zod";
import { label, labelListSchema, type Label } from "@/features/life/labels";
import { minutesOf, plusDays, weekStart } from "@/features/life/dates";
import { istInstant } from "@/features/quick-pay/datetime";

/**
 * Less Scrolling: the scroll time typed in each day against a limit, check-ins at the usual scrolling times (reminders that ask
 * what you opened the phone for), your own things to do instead, a phone-down time checked against Sleep Tracker, focus rounds,
 * the Break page's daily limit, and money moved to a savings goal for good days.
 */

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose a time.");

export const REWARD_RULES = ["DAY", "HOUR", "BOTH"] as const;
export type RewardRule = (typeof REWARD_RULES)[number];
export const REWARD_RULE_LABEL: Record<RewardRule, string> = { DAY: "Good day", HOUR: "Focus hour", BOTH: "Both" };

export const scrollSchema = z.object({
  /** Scroll time allowed in a day, in minutes. */
  limitMinutes: z.number().int().min(0, "The limit cannot be below 0.").max(1440, "A day has 1440 minutes.").default(60),
  checkins: z
    .object({
      enabled: z.boolean(),
      times: z.array(time).min(1, "Keep at least one check-in time.").max(8, "At most 8 check-ins a day.").refine((l) => new Set(l).size === l.length, "Two check-ins have the same time."),
    })
    .default({ enabled: false, times: ["21:00"] }),
  /** What to do instead of scrolling. */
  swaps: labelListSchema([label("walk", "Go for a walk", "#059669"), label("read", "Read a few pages", "#2563eb"), label("call", "Call someone", "#d97706"), label("water", "Drink water and stretch", "#0891b2")]),
  windDown: z
    .object({
      enabled: z.boolean(),
      /** When the phone goes down for the night. */
      time,
      remindBefore: z.number().int().min(0).max(180),
      /** Still on time this many minutes after it. */
      grace: z.number().int().min(0).max(120),
    })
    .default({ enabled: false, time: "22:30", remindBefore: 30, grace: 15 }),
  focus: z.object({ minutes: z.number().int().min(5, "A round is at least 5 minutes.").max(120, "A round is at most 120 minutes."), rest: z.number().int().min(1, "A break is at least 1 minute.").max(60, "A break is at most 60 minutes.") }).default({ minutes: 25, rest: 5 }),
  /** Minutes of play on the Break page before it speaks up. Playing is never stopped. */
  breakMinutes: z.number().int().min(1, "Allow at least 1 minute.").max(180, "At most 180 minutes.").default(15),
  /** A notification you can ignore, or a pop-up that asks whether to stop or play on. */
  breakAlert: z.enum(["NOTIFY", "POPUP"]).default("POPUP"),
  /** No goal chosen means no rewards. */
  rewards: z.object({ goalId: z.uuid().nullable(), amountPaise: z.number().int().min(1, "Enter a reward amount.").max(100_000_00), rule: z.enum(REWARD_RULES) }).default({ goalId: null, amountPaise: 1000, rule: "DAY" }),
});
export type ScrollSettings = z.infer<typeof scrollSchema>;

export const CHECKIN_SOURCE = "scroll-checkin";
export const WIND_DOWN_SOURCE = "wind-down";
/** Reminders set from Less Scrolling's settings, so the Reminders page does not list or change them. */
export const SCROLL_SOURCES: readonly string[] = [CHECKIN_SOURCE, WIND_DOWN_SOURCE];

export const CHECKIN_ANSWERS = ["DONE", "SWAP", "MORE"] as const;
export type CheckinAnswer = (typeof CHECKIN_ANSWERS)[number];
/** What "10 more minutes" waits. */
export const MORE_MINUTES = 10;

export interface ScrollDay {
  date: string;
  minutes: number;
  /** The limit when it was typed in, so changing the limit does not rewrite past days. */
  limitMinutes: number;
}

export const underLimit = (d: Pick<ScrollDay, "minutes" | "limitMinutes">) => d.minutes <= d.limitMinutes;

/** Days in a row that are good, up to today. Today does not break it while it is still open; any other day left out does. */
export function dayStreak(good: ReadonlySet<string>, bad: ReadonlySet<string>, today: string): number {
  if (bad.has(today)) return 0;
  let streak = good.has(today) ? 1 : 0;
  for (let d = plusDays(today, -1); good.has(d); d = plusDays(d, -1)) streak++;
  return streak;
}

export function scrollStreak(days: readonly ScrollDay[], today: string): number {
  return dayStreak(new Set(days.filter(underLimit).map((d) => d.date)), new Set(days.filter((d) => !underLimit(d)).map((d) => d.date)), today);
}

export interface ScrollWeek {
  /** Monday to Sunday; a day with nothing typed in is null. */
  days: { date: string; day: ScrollDay | null }[];
  averageMinutes: number | null;
  /** The average of the week before, to compare with. */
  previousMinutes: number | null;
}

const average = (list: readonly ScrollDay[]) => (list.length ? Math.round(list.reduce((s, d) => s + d.minutes, 0) / list.length) : null);

/** The week holding `date`. */
export function scrollWeek(days: readonly ScrollDay[], date: string): ScrollWeek {
  const monday = weekStart(date);
  const of = new Map(days.map((d) => [d.date, d]));
  const week = Array.from({ length: 7 }, (_, i) => plusDays(monday, i)).map((d) => ({ date: d, day: of.get(d) ?? null }));
  const before = Array.from({ length: 7 }, (_, i) => of.get(plusDays(monday, i - 7))).filter((d) => d !== undefined);
  return { days: week, averageMinutes: average(week.flatMap((w) => (w.day ? [w.day] : []))), previousMinutes: average(before) };
}

export interface BedNight {
  /** The morning the night ended. */
  date: string;
  bedAt: string | null;
  asleepAt: string | null;
}

/** The phone-down moment of the night that ends on the morning of `date` (a time after noon belongs to the evening before). */
export const phoneDownAt = (date: string, at: string): Date => istInstant(minutesOf(at) >= 12 * 60 ? plusDays(date, -1) : date, at);

/**
 * The mornings after a night in bed on time, and after a late one. A night starts between 8 hours before the phone-down time
 * and 12 hours after it, so an afternoon nap is neither. The earliest bedtime of the night counts.
 */
export function bedtimes(nights: readonly BedNight[], windDown: ScrollSettings["windDown"]): { onTime: Set<string>; late: Set<string> } {
  const onTime = new Set<string>();
  const late = new Set<string>();
  for (const n of nights) {
    const bed = n.bedAt ?? n.asleepAt;
    if (!bed) continue;
    const after = (new Date(bed).getTime() - phoneDownAt(n.date, windDown.time).getTime()) / 60_000;
    if (after < -8 * 60 || after > 12 * 60) continue;
    (after <= windDown.grace ? onTime : late).add(n.date);
  }
  for (const d of onTime) late.delete(d);
  return { onTime, late };
}

/** How many rewards a day has earned: 1 for a day under the limit, or one for each full hour of focus. */
export const dayUnits = (day: ScrollDay | null) => (day && underLimit(day) ? 1 : 0);
export const hourUnits = (focusMinutes: number) => Math.floor(focusMinutes / 60);
export const rewardsKind = (rule: RewardRule, kind: "DAY" | "HOUR") => rule === "BOTH" || rule === kind;

/** One of the turned-on alternatives at random, not the one shown just before when there is another. */
export function pickSwap(swaps: readonly Label[], exceptId: string | null, random: number): Label | null {
  const on = swaps.filter((s) => s.enabled);
  const list = on.length > 1 ? on.filter((s) => s.id !== exceptId) : on;
  return list[Math.min(list.length - 1, Math.floor(random * list.length))] ?? null;
}

export const scrollDayInput = z.object({ date: z.iso.date(), minutes: z.number().int().min(0, "Minutes cannot be below 0.").max(1440, "A day has 1440 minutes.").nullable() });
export const checkinInput = z.object({ answer: z.enum(CHECKIN_ANSWERS), swap: z.string().trim().max(60).nullable().default(null) });

/** Everything the Scroll time card shows. */
export interface ScrollData {
  days: ScrollDay[];
  /** Mornings after a night in bed on time, and after a late one (empty while wind-down is off). */
  onTime: string[];
  late: string[];
  swapsThisWeek: number;
  swapsTotal: number;
  /** Rewards so far, and the goal they go to (null when none is chosen or it is gone). */
  rewardPaise: number;
  goal: { id: string; name: string } | null;
}
