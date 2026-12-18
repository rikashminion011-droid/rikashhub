import { z } from "zod";
import { plusDays, weekdayOf } from "@/features/life/dates";
import { periodKey, scheduledOn, type HabitRow } from "./model";

/**
 * Challenges ("21 days challenge"): a number of days from a start date, with chosen weekdays left out. Day 1, Day 2… are the days
 * that count, so a left-out weekday gets no column. Its tasks (habits) are ticked, or given a few words, day by day.
 */

export const DAY_PICKS = [7, 20, 21, 30, 60, 90, 100] as const;
export const CHALLENGE_VIEWS = ["WEEKLY", "MONTHLY"] as const;
export type ChallengeView = (typeof CHALLENGE_VIEWS)[number];
export const CHALLENGE_VIEW_LABEL: Record<ChallengeView, string> = { WEEKLY: "Weekly (7 days at a time)", MONTHLY: "Monthly (a month of days at a time)" };
export const TRACK_TYPES = ["CHECK", "NOTE"] as const;
export type TrackType = (typeof TRACK_TYPES)[number];
export const TRACK_TYPE_LABEL: Record<TrackType, string> = { CHECK: "Tick box", NOTE: "Notes" };
export const CHALLENGE_STATUSES = ["ACTIVE", "COMPLETED", "ARCHIVED"] as const;
export type ChallengeStatus = (typeof CHALLENGE_STATUSES)[number];

export interface ChallengeRow {
  id: string;
  name: string;
  days: number;
  startDate: string;
  excludedWeekdays: number[];
  view: ChallengeView;
  trackType: TrackType;
  status: ChallengeStatus;
}

export const challengeInputSchema = z.object({
  name: z.string().trim().min(1, "Name the challenge.").max(120),
  days: z.number().int().min(1, "At least one day.").max(1000, "At most 1000 days."),
  startDate: z.iso.date(),
  excludedWeekdays: z.array(z.number().int().min(0).max(6)).max(6, "Leave at least one weekday in."),
  view: z.enum(CHALLENGE_VIEWS),
  trackType: z.enum(TRACK_TYPES),
});
export type ChallengeInput = z.infer<typeof challengeInputSchema>;

/** The dates of Day 1 to Day N, skipping the weekdays left out. */
export function challengeDates(c: Pick<ChallengeRow, "days" | "startDate" | "excludedWeekdays">): string[] {
  const out: string[] = [];
  if (c.excludedWeekdays.length >= 7) return out;
  for (let d = c.startDate, i = 0; out.length < c.days && i < 8000; d = plusDays(d, 1), i++) if (!c.excludedWeekdays.includes(weekdayOf(d))) out.push(d);
  return out;
}

/** The day number of a date in the challenge (1-based), or 0 when it is not one of its days. */
export const dayNumberOf = (dates: readonly string[], date: string) => dates.indexOf(date) + 1;

/** Whether a task was done on a date: ticked enough times, or a note written. */
export function doneOn(h: Pick<HabitRow, "frequency" | "target">, counts: ReadonlyMap<string, number>, date: string): boolean {
  return (counts.get(periodKey(h.frequency, date)) ?? 0) >= h.target;
}

/**
 * A streak score out of 100. It starts at 70; each day done lifts it a little (more when it is low), and each day missed lowers it,
 * more with every day missed in a row, so a long gap costs much more than one. Today does not count against it until it is over.
 */
export function streakScore(days: readonly string[], isDone: (date: string) => boolean, today: string): number {
  let score = 70;
  let missed = 0;
  for (const d of days) {
    if (d > today) break;
    if (isDone(d)) {
      score += (100 - score) * 0.15 + 1;
      missed = 0;
    } else if (d < today) {
      missed++;
      score -= 3 + missed * 2;
    }
    score = Math.max(0, Math.min(100, score));
  }
  return Math.round(score);
}

/**
 * How a challenge is going, for its box: the days done so far (a day is done when every active task meant for it was done; days
 * with nothing to do are left out), the days counted up to today, and the streak of done days in a row up to now (today counts
 * once it is done and does not break the streak while it is still going).
 */
export function challengeProgress(dates: readonly string[], tasks: readonly Pick<HabitRow, "startDate" | "endDate" | "frequency" | "weekdays">[], isDone: (task: number, date: string) => boolean, today: string): { done: number; due: number; streak: number } {
  const days = dates.filter((d) => d <= today).map((d) => ({ d, mine: tasks.flatMap((t, i) => (scheduledOn(t, d) ? [i] : [])) })).filter((x) => x.mine.length > 0);
  const ok = days.map(({ d, mine }) => mine.every((i) => isDone(i, d)));
  let streak = 0;
  for (let i = days.length - 1; i >= 0; i--) {
    if (ok[i]) streak++;
    else if (days[i]!.d !== today) break;
  }
  const done = ok.filter(Boolean).length;
  return { done, due: days.filter((x, i) => x.d !== today || ok[i]).length, streak };
}

/** The days of the challenge a task is meant for. */
export const taskDays = (task: Pick<HabitRow, "startDate" | "endDate" | "frequency" | "weekdays">, dates: readonly string[]) => dates.filter((d) => scheduledOn(task, d));

export interface ScoreBand {
  label: string;
  emoji: string;
  /** Text and ring colour. */
  color: string;
  bg: string;
}

/** Red when low, then a pass green, then a strong green, with a face that reacts. */
export function scoreBand(score: number): ScoreBand {
  if (score < 40) return { label: "Slipping", emoji: "😟", color: "#dc2626", bg: "#fee2e2" };
  if (score < 60) return { label: "Keep going", emoji: "😐", color: "#ea580c", bg: "#ffedd5" };
  if (score < 80) return { label: "Pass", emoji: "🙂", color: "#16a34a", bg: "#dcfce7" };
  if (score < 95) return { label: "Strong", emoji: "💪", color: "#15803d", bg: "#bbf7d0" };
  return { label: "On fire", emoji: "🔥", color: "#166534", bg: "#86efac" };
}

/** The tasks made before Challenges: shown together as one challenge, "My habits", from the earliest start to today. */
export function legacyChallenge(tasks: readonly Pick<HabitRow, "startDate">[], today: string): ChallengeRow | null {
  if (tasks.length === 0) return null;
  const start = tasks.reduce((m, t) => (t.startDate < m ? t.startDate : m), today);
  const days = Math.max(1, Math.min(1000, Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000) + 1));
  return { id: "legacy", name: "My habits", days, startDate: start, excludedWeekdays: [], view: "WEEKLY", trackType: "CHECK", status: "ACTIVE" };
}
