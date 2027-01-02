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
  /** What it stands for, set by withFour. Without it the words of its name say so (roleOf). */
  role: z.enum(["bed", "restless", "asleep", "back", "awake", "wake", "up", "note"]).optional(),
});
export type SleepAction = z.infer<typeof actionSchema>;

/** The four buttons, and the names they start with. */
export const FOUR = ["need", "cant", "back", "woke"] as const;
export type FourButton = (typeof FOUR)[number];
const fourName = (name: string) => z.string().trim().min(1, "Give every button a name.").max(40).default(name);
export const FOUR_ABOUT: Record<FourButton, string> = {
  need: "Starts the night.",
  cant: "Wipes the start that is running, so nothing false is counted.",
  back: "Sleep goes on, after a break or after you could not sleep.",
  woke: "Ends the sleep. Woken only for water or the rest room? Press it, then the third button when you are back in bed.",
};

/** How much the Sleep screen in Quick Entry moves. A device set to reduce motion always gets "off". */
export const MOTIONS = ["full", "gentle", "off"] as const;
export type SleepMotion = (typeof MOTIONS)[number];
export const MOTION_LABEL: Record<SleepMotion, string> = { full: "Full", gentle: "Slower", off: "Off" };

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
  motion: z.enum(MOTIONS).default("full"),
  /** A small vibration while sliding, on phones that can. */
  haptics: z.boolean().default(true),
  /** Only four buttons, or every action below. */
  four: z.object({ on: z.boolean(), need: fourName("Need to Sleep"), cant: fourName("I Can't Sleep"), back: fourName("Back to Sleep"), woke: fourName("I Woke Up") }).default({ on: true, need: "Need to Sleep", cant: "I Can't Sleep", back: "Back to Sleep", woke: "I Woke Up" }),
  /** Minutes offered for a Quick Nap, and its sound. */
  nap: z.object({ minutes: z.array(z.number().int().min(1).max(300)).min(1, "Keep at least one nap length.").max(8), sound: z.string().min(1).max(60) }).default({ minutes: [10, 20, 30, 45, 60, 90], sound: "sunrise" }),
});
export type SleepTrackSettings = z.infer<typeof sleepTrackSchema>;

const FOUR_KIND: Record<FourButton, { kind: ActionKind; role: SleepRole; color: string }> = {
  need: { kind: "bed", role: "bed", color: "#6366f1" },
  cant: { kind: "awake", role: "restless", color: "#f59e0b" },
  back: { kind: "asleep", role: "back", color: "#3b82f6" },
  woke: { kind: "wake", role: "wake", color: "#f97316" },
};
/**
 * The settings to work with. Each of the four buttons is one of your own actions where you have one that means the same, so past
 * nights stay whole, or an action of its own; with the four buttons on, only they are shown.
 */
export function withFour(settings: SleepTrackSettings): SleepTrackSettings {
  const { on } = settings.four;
  const own: Record<FourButton, SleepAction | undefined> = {
    need: settings.actions.find((a) => roleOf(a) === "bed") ?? settings.actions.find((a) => roleOf(a) === "asleep"),
    cant: settings.actions.find((a) => roleOf(a) === "restless"),
    back: settings.actions.find((a) => roleOf(a) === "back"),
    woke: settings.actions.find((a) => roleOf(a) === "wake"),
  };
  const four = FOUR.map((b): SleepAction => {
    const { kind, role, color } = FOUR_KIND[b];
    const a = own[b];
    return { id: a?.id ?? `four-${b}`, kind: a?.kind ?? kind, color: a?.color ?? color, name: on ? settings.four[b] : (a?.name ?? settings.four[b]), enabled: on || (a?.enabled ?? false), role: on ? role : a?.role };
  });
  const rest = settings.actions.filter((a) => !four.some((f) => f.id === a.id));
  if (on) return { ...settings, actions: [...four, ...rest.map((a) => ({ ...a, enabled: false }))] };
  return { ...settings, actions: [...settings.actions, ...four.filter((f) => !settings.actions.some((a) => a.id === f.id))] };
}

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
  // Waking up and going back to sleep in the same night is a break in it, not its end.
  const lastSleep = lastOf("asleep");
  const lastWake = lastOf("wake");
  const wakeAt = lastWake && lastSleep && lastSleep > lastWake ? null : lastWake;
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
      if (e.kind === "awake" || (e.kind === "wake" && list.slice(i + 1).some((x) => x.kind === "asleep"))) {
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

/**
 * What an action stands for on screen. Its kind says what it means for the night; the names are yours to change, so "Nah! I
 * can't sleep" and "Back to Sleep" are told apart by their words. This only chooses what to offer next and which scene to show.
 */
/** What an action stands for. */
export type SleepRole = "bed" | "restless" | "asleep" | "back" | "awake" | "wake" | "up" | "note";
export function roleOf(action: Pick<SleepAction, "id" | "name" | "kind" | "role">): SleepRole {
  if (action.role) return action.role;
  if (/can.?t sleep|cannot sleep|not sleepy|\bnah\b/i.test(action.name)) return "restless";
  if (action.kind === "asleep" && (action.id === "back" || /\bback\b/i.test(action.name))) return "back";
  return action.kind;
}

const NEXT_ROLES: Record<SleepRole | "none", readonly SleepRole[]> = {
  none: ["bed", "asleep"],
  bed: ["asleep", "restless", "awake", "wake"],
  restless: ["asleep", "back", "awake", "wake"],
  asleep: ["awake", "wake", "restless"],
  back: ["awake", "wake", "restless"],
  awake: ["back", "restless", "wake"],
  wake: ["up", "back"],
  up: ["bed", "asleep"],
  note: ["bed", "asleep"],
};
const NEXT_MAX = 3;

/** The enabled actions that make sense after `last` (null when no night is going on), most likely first. */
export function nextActions(settings: Pick<SleepTrackSettings, "actions"> & Partial<Pick<SleepTrackSettings, "four">>, last: SleepRole | null): SleepAction[] {
  const enabled = settings.actions.filter((a) => a.enabled);
  // The four buttons keep their places, so they are found half asleep.
  if (settings.four?.on && enabled.length <= FOUR.length) return enabled;
  const next = NEXT_ROLES[last ?? "none"].flatMap((role) => enabled.filter((a) => roleOf(a) === role));
  // Without a "Back to Sleep" of its own, falling asleep again is the same action as the first time.
  if ((last === "awake" || last === "wake") && !next.some((a) => roleOf(a) === "back")) next.push(...enabled.filter((a) => roleOf(a) === "asleep"));
  return (next.length > 0 ? next : enabled).slice(0, NEXT_MAX);
}

export interface SleepNowState {
  /** The last recorded action, whatever it was, or null when nothing is on record. */
  last: { eventId: string; actionId: string; name: string; kind: ActionKind; color: string; at: string } | null;
  /** The step the night is at: the last action that is not just a note, or null when no night is going on. */
  role: SleepRole | null;
  /** Where the elapsed timer counts from, and the words before it. Null when the last action is over a day old. */
  since: string | null;
  sinceLabel: string | null;
  next: SleepAction[];
  /** The most likely one of them. */
  primaryId: string | null;
}

const SINCE_LABEL: Record<SleepRole, string> = { bed: "In bed for", restless: "Trying to sleep for", asleep: "Asleep for", back: "Asleep for", awake: "Awake for", wake: "Awake for", up: "Up for", note: "Since then" };

/** What is going on right now, from the recorded actions: used by the Sleep screen in Quick Entry and by the phone's widget. */
export function sleepNow(events: readonly SleepEventRow[], settings: SleepTrackSettings, now: Date = new Date()): SleepNowState {
  const actionOf = new Map(settings.actions.map((a) => [a.id, a]));
  const known = events.filter((e) => actionOf.has(e.actionId)).sort((a, b) => a.at.localeCompare(b.at));
  const lastEvent = known.at(-1) ?? null;
  const step = known.findLast((e) => actionOf.get(e.actionId)!.kind !== "note") ?? null;
  const stepRole = step ? roleOf(actionOf.get(step.actionId)!) : null;
  const going = nightsFrom(known, settings, now).at(-1)?.open ?? false;
  // "I Can't Sleep" ends the running night, yet it is still what is going on.
  const restless = stepRole === "restless" && now.getTime() - new Date(step!.at).getTime() < 6 * 3_600_000;
  const role = going || restless ? stepRole : null;
  const recent = step !== null && now.getTime() - new Date(step.at).getTime() < 24 * 3_600_000;
  const next = nextActions(settings, role);
  const a = lastEvent ? actionOf.get(lastEvent.actionId)! : null;
  return {
    last: lastEvent && a ? { eventId: lastEvent.id, actionId: a.id, name: a.name, kind: a.kind, color: a.color, at: lastEvent.at } : null,
    role,
    since: recent ? step.at : null,
    sinceLabel: recent && stepRole ? SINCE_LABEL[stepRole] : null,
    next,
    primaryId: (NEXT_ROLES[role ?? "none"].map((r) => (role === "restless" && r === "asleep" ? "back" : r)).flatMap((r) => next.filter((a) => roleOf(a) === r))[0] ?? next[0])?.id ?? null,
  };
}

export const checkinSchema = z.object({
  date: z.iso.date(),
  quality: z.number().int().min(1).max(5).nullable(),
  energy: z.number().int().min(1).max(5).nullable(),
  mood: z.string().max(40).nullable(),
  notes: z.string().max(2000).nullable(),
});
export type Checkin = z.infer<typeof checkinSchema>;
