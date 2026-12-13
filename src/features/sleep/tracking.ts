import { z } from "zod";
import { istDateOf } from "@/features/quick-pay/datetime";

/**
 * Advanced sleep tracking. You press actions through the night (Going to Bed, Fell Asleep, Woke Up, Back to Sleep, Final Wake Up,
 * Out of Bed); each press is an event with its exact time. Nights are worked out from the events, so correcting or deleting an
 * event changes the night. Each action has a kind that says what it means for the night.
 */

export const ACTION_KINDS = ["bed", "asleep", "awake", "wake", "up", "note"] as const;
export type ActionKind = (typeof ACTION_KINDS)[number];
export const ACTION_KIND_LABEL: Record<ActionKind, string> = { bed: "Went to bed", asleep: "Fell asleep", awake: "Woke in the night", wake: "Final wake-up", up: "Got out of bed", note: "Just a note (no effect)" };

export const INTERACTIONS = ["drag", "tap", "double", "hold"] as const;
export type Interaction = (typeof INTERACTIONS)[number];
export const INTERACTION_LABEL: Record<Interaction, string> = { drag: "Slide to the right", tap: "Single tap", double: "Double tap", hold: "Press and hold" };

const actionSchema = z.object({
  id: z.string().min(1).max(40),
  name: z.string().trim().min(1).max(40),
  kind: z.enum(ACTION_KINDS),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  enabled: z.boolean(),
});
export type SleepAction = z.infer<typeof actionSchema>;

const DEFAULT_ACTIONS: SleepAction[] = [
  { id: "bed", name: "Going to Bed", kind: "bed", color: "#6366f1", enabled: true },
  { id: "asleep", name: "Fell Asleep", kind: "asleep", color: "#1e3a8a", enabled: true },
  { id: "awake", name: "Woke Up (night)", kind: "awake", color: "#f59e0b", enabled: true },
  { id: "back", name: "Back to Sleep", kind: "asleep", color: "#3b82f6", enabled: true },
  { id: "wake", name: "Final Wake Up", kind: "wake", color: "#f97316", enabled: true },
  { id: "up", name: "Out of Bed", kind: "up", color: "#22c55e", enabled: true },
];

export const MOODS = ["Great", "Good", "Okay", "Tired", "Bad"] as const;

export const sleepTrackSchema = z.object({
  actions: z
    .array(actionSchema)
    .min(1)
    .max(20)
    .refine((l) => new Set(l.map((a) => a.id)).size === l.length, "Each action needs its own id.")
    .default(() => DEFAULT_ACTIONS.map((a) => ({ ...a }))),
  /** How an action button must be pressed, so a pocket tap cannot record one. */
  interaction: z.enum(INTERACTIONS).default("drag"),
  targetHours: z.number().min(3).max(14).default(8),
  checkin: z.boolean().default(true),
  /** A night without an out-of-bed press ends this many hours after the final wake-up. */
  closeAfterHours: z.number().min(1).max(12).default(4),
});
export type SleepTrackSettings = z.infer<typeof sleepTrackSchema>;

export interface SleepEventRow {
  id: string;
  actionId: string;
  /** ISO instant. */
  at: string;
  note: string | null;
}

export interface Night {
  /** The wake-up date in IST (the morning the night ends). */
  date: string;
  events: (SleepEventRow & { kind: ActionKind })[];
  bedAt: string | null;
  asleepAt: string | null;
  wakeAt: string | null;
  upAt: string | null;
  /** Minutes asleep (awake spells in the night left out). */
  asleepMinutes: number;
  inBedMinutes: number;
  /** Minutes from going to bed to falling asleep. */
  latencyMinutes: number | null;
  awakenings: number;
  awakeMinutes: number;
  /** Asleep ÷ in bed, as a percent. */
  efficiency: number | null;
  open: boolean;
  /** True when no Fell Asleep was pressed: sleep is then counted from going to bed (and to getting up when there is no final wake-up). */
  estimated: boolean;
}

const mins = (a: string, b: string) => Math.max(0, Math.round((new Date(b).getTime() - new Date(a).getTime()) / 60_000));

/** Groups events into nights, oldest first. A night starts at bed or asleep and ends at out-of-bed, or some hours after the final wake-up. */
export function nightsFrom(events: readonly SleepEventRow[], settings: SleepTrackSettings, now: Date = new Date()): Night[] {
  const kindOf = new Map(settings.actions.map((a) => [a.id, a.kind]));
  const sorted = [...events].filter((e) => kindOf.has(e.actionId)).sort((a, b) => a.at.localeCompare(b.at)).map((e) => ({ ...e, kind: kindOf.get(e.actionId)! }));
  const nights: Night[] = [];
  let current: (SleepEventRow & { kind: ActionKind })[] | null = null;
  const gap = settings.closeAfterHours * 60;
  const finish = (list: (SleepEventRow & { kind: ActionKind })[], closed: boolean) => nights.push(summarize(list, closed, now));

  for (const e of sorted) {
    if (current) {
      const last = current[current.length - 1]!;
      const lastWake = [...current].reverse().find((x) => x.kind === "wake");
      if (lastWake && (e.kind === "bed" || e.kind === "asleep") && mins(lastWake.at, e.at) >= gap) {
        finish(current, true);
        current = null;
      } else if (mins(last.at, e.at) > 18 * 60) {
        finish(current, true);
        current = null;
      }
    }
    if (!current) {
      if (e.kind === "bed" || e.kind === "asleep") current = [e];
      continue; // a stray wake/up/note outside a night is ignored
    }
    current.push(e);
    if (e.kind === "up") {
      finish(current, true);
      current = null;
    }
  }
  if (current) {
    const lastWake = [...current].reverse().find((x) => x.kind === "wake");
    finish(current, !!lastWake && mins(lastWake.at, now.toISOString()) >= gap);
  }
  return nights;
}

function summarize(list: (SleepEventRow & { kind: ActionKind })[], closed: boolean, now: Date): Night {
  const first = (k: ActionKind) => list.find((e) => e.kind === k)?.at ?? null;
  const lastOf = (k: ActionKind) => [...list].reverse().find((e) => e.kind === k)?.at ?? null;
  const bedAt = first("bed");
  const asleepAt = first("asleep");
  const wakeAt = lastOf("wake");
  const upAt = lastOf("up");
  let asleepMinutes = 0;
  let awakeMinutes = 0;
  let awakenings = 0;
  let sleepingSince: string | null = null;
  let awakeSince: string | null = null;
  // A Going to Bed with no Fell Asleep after it (before the next wake-up) counts as falling asleep then, so a night pressed with
  // only Going to Bed and Out of Bed is not 0 hours. Such a night is marked estimated.
  const nextMeaningful = (i: number) => list.slice(i + 1).find((x) => x.kind === "asleep" || x.kind === "awake" || x.kind === "wake" || x.kind === "up");
  const sleepsAt = list.map((e, i) => e.kind === "asleep" || (e.kind === "bed" && nextMeaningful(i)?.kind !== "asleep"));
  const estimated = list.some((e, i) => e.kind === "bed" && sleepsAt[i]);
  for (const [i, e] of list.entries()) {
    if (sleepsAt[i] && !sleepingSince) {
      sleepingSince = e.at;
      if (awakeSince) awakeMinutes += mins(awakeSince, e.at);
      awakeSince = null;
    } else if ((e.kind === "awake" || e.kind === "wake" || e.kind === "up") && sleepingSince) {
      asleepMinutes += mins(sleepingSince, e.at);
      sleepingSince = null;
      if (e.kind === "awake") {
        awakenings++;
        awakeSince = e.at;
      }
    }
  }
  const nowIso = now.toISOString();
  if (sleepingSince && !closed) asleepMinutes += mins(sleepingSince, nowIso);
  const start = bedAt ?? asleepAt!;
  const end = upAt ?? wakeAt ?? (closed ? list[list.length - 1]!.at : nowIso);
  const inBedMinutes = mins(start, end);
  return {
    date: istDateOf(new Date(wakeAt ?? upAt ?? end)),
    events: list,
    bedAt,
    asleepAt,
    wakeAt,
    upAt,
    asleepMinutes,
    inBedMinutes,
    latencyMinutes: bedAt && asleepAt && asleepAt >= bedAt ? mins(bedAt, asleepAt) : null,
    awakenings,
    awakeMinutes,
    efficiency: inBedMinutes > 0 && !estimated ? Math.round((asleepMinutes / inBedMinutes) * 100) : null,
    open: !closed,
    estimated,
  };
}

/** What the night is doing now: the kind of the last event of an open night, or null when no night is going on. */
export function nightState(nights: readonly Night[]): ActionKind | null {
  const last = nights[nights.length - 1];
  if (!last || !last.open) return null;
  return last.events[last.events.length - 1]!.kind;
}

/** The actions that make sense next (others stay available, just less prominent). */
export function suggestedKinds(state: ActionKind | null): ActionKind[] {
  switch (state) {
    case null:
      return ["bed", "asleep"];
    case "bed":
      return ["asleep"];
    case "asleep":
      return ["awake", "wake"];
    case "awake":
      return ["asleep", "wake"];
    case "wake":
      return ["up", "asleep"];
    default:
      return ["asleep", "wake", "up"];
  }
}

export const checkinSchema = z.object({
  date: z.iso.date(),
  quality: z.number().int().min(1).max(5).nullable(),
  energy: z.number().int().min(1).max(5).nullable(),
  mood: z.string().max(40).nullable(),
  notes: z.string().max(2000).nullable(),
});
export type Checkin = z.infer<typeof checkinSchema>;
