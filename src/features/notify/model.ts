import { z } from "zod";

/** Settings › Notifications: for each kind, whether it reaches you, whether it pops up, and with which sound. Used by the website and the phone app. */

export const SOUNDS = [
  { id: "chime", name: "Chime" },
  { id: "bell", name: "Bell" },
  { id: "marimba", name: "Marimba" },
  { id: "harp", name: "Harp" },
  { id: "drops", name: "Water drops" },
  { id: "birds", name: "Morning birds" },
  { id: "sunrise", name: "Sunrise" },
  { id: "flute", name: "Flute" },
  { id: "temple", name: "Temple bell" },
  { id: "piano", name: "Piano" },
  { id: "digital", name: "Digital alarm" },
  { id: "buzzer", name: "Buzzer" },
  { id: "siren", name: "Loud siren" },
  { id: "pulse", name: "Pulse" },
] as const;
export const NO_SOUND = "none";
const UUID = /^[0-9a-f-]{36}$/;
/** One of ours, or the id of an uploaded file. */
export const soundUrl = (sound: string): string | null => (sound === NO_SOUND ? null : UUID.test(sound) ? `/api/files/${sound}` : SOUNDS.some((s) => s.id === sound) ? `/sounds/${sound}.wav` : "/sounds/chime.wav");

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose a time.");
const sound = z.string().min(1).max(60);

export const NOTIFY_KINDS = ["reminders", "planner", "todo", "schedule", "credit", "emi", "debt", "savings", "milestones"] as const;
export type NotifyKind = (typeof NOTIFY_KINDS)[number];
export const NOTIFY_INFO: Record<NotifyKind, { label: string; about: string }> = {
  reminders: { label: "Reminders", about: "The ones you add yourself, and those of habits." },
  planner: { label: "Daily Planner", about: "Before an activity starts. High priority always notifies and pops up." },
  todo: { label: "To-Do List", about: "In the evening: what is not done, to move to another day. In the morning: what is on today." },
  schedule: { label: "My Schedule", about: "The reminder of each entry, and one on the day before." },
  credit: { label: "Credit Portal", about: "Your monthly reminders, such as uploading a statement." },
  emi: { label: "EMI", about: "Before each EMI date, until you tick it as paid." },
  debt: { label: "Debt Management", about: "The reminders you set on a person." },
  savings: { label: "My Savings", about: "When a goal is reached." },
  milestones: { label: "Milestones", about: "Before a goal's finish date, and when it is completed." },
};

const base = { on: z.boolean(), popup: z.boolean(), sound, vibrate: z.boolean() };
const usual = { on: true, popup: true, sound: "chime", vibrate: true };
const kind = (defaults: Partial<typeof usual> = {}) => z.object(base).default({ ...usual, ...defaults });
export const notifySchema = z.object({
  reminders: kind(),
  planner: z.object({ ...base, /** Minutes before a High activity whose reminder was left empty. */ highMinutes: z.number().int().min(0).max(1440), medium: z.boolean(), low: z.boolean() }).default({ ...usual, popup: false, highMinutes: 10, medium: true, low: false }),
  todo: z.object({ ...base, evening: time, morning: time, eveningOn: z.boolean(), morningOn: z.boolean() }).default({ ...usual, evening: "21:00", morning: "08:00", eveningOn: true, morningOn: true }),
  schedule: z.object({ ...base, dayBefore: z.boolean(), time }).default({ ...usual, dayBefore: true, time: "18:00" }),
  credit: kind({ sound: "bell" }),
  emi: z.object({ ...base, daysBefore: z.number().int().min(0).max(15), time }).default({ ...usual, sound: "bell", daysBefore: 1, time: "10:00" }),
  debt: kind({ sound: "marimba" }),
  savings: kind({ sound: "harp" }),
  milestones: z.object({ ...base, daysBefore: z.number().int().min(0).max(30), time }).default({ ...usual, sound: "harp", daysBefore: 3, time: "09:00" }),
});
export type NotifySettings = z.infer<typeof notifySchema>;

/** Which kind a reminder is, from what made it. */
const KIND_OF: Record<string, NotifyKind> = { planner: "planner", "planner-day": "planner", todo: "todo", "todo-evening": "todo", "todo-morning": "todo", schedule: "schedule", "schedule-day": "schedule", credit: "credit", emi: "emi", debt: "debt", "debt-quiet": "debt", savings: "savings", milestone: "milestones", "milestone-done": "milestones" };
export const kindOf = (source: string | null): NotifyKind => KIND_OF[source ?? ""] ?? "reminders";

export interface Delivery {
  on: boolean;
  popup: boolean;
  sound: string;
  vibrate: boolean;
}
/** How one reminder reaches you. `high`: a planner activity of high priority, which always does. */
export function deliveryOf(source: string | null, settings: NotifySettings, high = false): Delivery {
  const { on, popup, sound: own, vibrate } = settings[kindOf(source)];
  const quiet = source === "debt-quiet";
  return { on: on || high, popup: popup || high, sound: quiet ? NO_SOUND : own, vibrate: vibrate && !quiet };
}
