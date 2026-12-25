import { z } from "zod";

/** Focus rounds: a countdown started from a To-Do task or a planner activity, then a short break. A finished round is saved. */

export const FOCUS_SOURCES = ["todo", "planner"] as const;
export type FocusSource = (typeof FOCUS_SOURCES)[number];

export const focusInputSchema = z.object({
  /** Made in the browser when the round starts, so saving it again (another tab, a retry) changes nothing. */
  id: z.uuid(),
  minutes: z.number().int().min(1).max(180),
  endedAt: z.iso.datetime(),
  title: z.string().trim().max(200).nullable(),
  sourceType: z.enum(FOCUS_SOURCES).nullable(),
  sourceId: z.uuid().nullable(),
});
export type FocusInput = z.infer<typeof focusInputSchema>;

/** What a Start focus button asks for. */
export interface FocusTarget {
  title: string;
  sourceType: FocusSource;
  sourceId: string;
}

/** The round going on, kept in this browser so it carries on across pages and reloads. Times are epoch milliseconds. */
export interface FocusRound {
  id: string;
  userId: string;
  /** "focus" counts down the round, "rest" the break after it, "over" waits for you to start again. */
  phase: "focus" | "rest" | "over";
  title: string;
  sourceType: FocusSource;
  sourceId: string;
  minutes: number;
  restMinutes: number;
  endsAt: number;
}

export const startRound = (target: FocusTarget, userId: string, focus: { minutes: number; rest: number }, id: string, now: number): FocusRound => ({ ...target, id, userId, phase: "focus", minutes: focus.minutes, restMinutes: focus.rest, endsAt: now + focus.minutes * 60_000 });

/** The phase after the one that just ended. The break runs from the end of the round, even when the app was opened later. */
export function nextPhase(r: FocusRound, now: number): FocusRound {
  const restEnds = r.endsAt + r.restMinutes * 60_000;
  return r.phase === "focus" && now < restEnds ? { ...r, phase: "rest", endsAt: restEnds } : { ...r, phase: "over", endsAt: now };
}

export const inputOf = (r: FocusRound): FocusInput => ({ id: r.id, minutes: r.minutes, endedAt: new Date(r.endsAt).toISOString(), title: r.title, sourceType: r.sourceType, sourceId: r.sourceId });

const roundSchema = z.object({ id: z.string(), userId: z.string(), phase: z.enum(["focus", "rest", "over"]), title: z.string(), sourceType: z.enum(FOCUS_SOURCES), sourceId: z.string(), minutes: z.number(), restMinutes: z.number(), endsAt: z.number() });

/** Reads what the browser kept; anything unreadable is no round. */
export function readRound(text: string | null): FocusRound | null {
  if (!text) return null;
  try {
    const parsed = roundSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** "24:09" for the time left. */
export function countdown(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

