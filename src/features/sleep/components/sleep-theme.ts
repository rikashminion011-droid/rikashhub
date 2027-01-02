import type { SleepNowState, SleepRole } from "../tracking";

/** The six scenes of the Sleep screen, one for each step of a night. */
export const SCENES = ["bed", "restless", "awake", "back", "wake", "up"] as const;
export type Scene = (typeof SCENES)[number];

/** Each scene's sky from top to bottom, and the light colour its glows, trails and ring use. All are deep enough for white words. */
export const SCENE_LOOK: Record<Scene, { sky: string; light: string }> = {
  bed: { sky: "linear-gradient(180deg,#060a22 0%,#15164a 50%,#41307f 100%)", light: "#b7b5ff" },
  restless: { sky: "linear-gradient(180deg,#0a0926 0%,#1b1856 52%,#322c86 100%)", light: "#a5a8ff" },
  awake: { sky: "linear-gradient(180deg,#040a1c 0%,#0f2047 55%,#533a18 100%)", light: "#ffc66b" },
  back: { sky: "linear-gradient(180deg,#03162b 0%,#0a3659 52%,#145f86 100%)", light: "#9be0ff" },
  wake: { sky: "linear-gradient(180deg,#38204a 0%,#8f4450 55%,#b8623a 100%)", light: "#ffd2a1" },
  up: { sky: "linear-gradient(180deg,#04302b 0%,#0d5a45 55%,#80651f 100%)", light: "#ffe08a" },
};

const SCENE_OF: Record<SleepRole, Scene> = { bed: "bed", restless: "restless", asleep: "back", back: "back", awake: "awake", wake: "wake", up: "up", note: "bed" };
export const sceneOfRole = (role: SleepRole): Scene => SCENE_OF[role];

/** How long the day's scene stays after getting up, before the night sky returns. */
const UP_SCENE_HOURS = 4;

/** The scene for what is going on now. */
export function sceneNow(state: SleepNowState, now: Date): Scene {
  if (state.role) return sceneOfRole(state.role);
  const justUp = state.last?.kind === "up" && state.since !== null && now.getTime() - new Date(state.since).getTime() < UP_SCENE_HOURS * 3_600_000;
  return justUp ? "up" : "bed";
}

/** The words at the top: a greeting, a line under it, and the status in a few words. `hour` is 0 to 23 in India time. */
export function wordsFor(state: SleepNowState, hour: number): { greeting: string; line: string; status: string } {
  switch (state.role) {
    case "bed":
      return { greeting: "Good night", line: "Settle in. The night is being tracked.", status: "In bed" };
    case "restless":
      return { greeting: "Breathe slowly", line: "In as the circle grows, out as it fades.", status: "Can't sleep yet" };
    case "asleep":
    case "back":
      return { greeting: "Sleep well", line: "Press when you wake up, or if you cannot sleep.", status: "Asleep" };
    case "awake":
      return hour < 5 || hour >= 20 ? { greeting: "It's still night", line: "Rest your eyes. Slide when you lie back down.", status: "Awake in the night" } : { greeting: "You're awake", line: "Going back to sleep, or starting the day?", status: "Awake" };
    case "wake":
      return { greeting: "Good morning", line: "Up only for a moment? Go back to sleep when you lie down again.", status: "Woken up" };
    default:
      break;
  }
  const status = state.last?.kind === "up" ? "Up and about" : "No night going on";
  if (hour >= 20 || hour < 4) return { greeting: "Ready to rest?", line: "Slide when you go to bed.", status };
  if (hour < 12) return { greeting: "Good morning", line: "Have a lovely day.", status };
  if (hour < 17) return { greeting: "Good afternoon", line: "Your night starts here when you are ready.", status };
  return { greeting: "Good evening", line: "Time to start winding down.", status };
}

/** The timer: "24m 09s", then "1h 24m" once it passes an hour. */
export function elapsed(since: string, now: Date): string {
  const s = Math.max(0, Math.floor((now.getTime() - new Date(since).getTime()) / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m ${String(s % 60).padStart(2, "0")}s`;
}

/** A short vibration on phones that can; nothing elsewhere. */
export function buzz(on: boolean, pattern: number | number[]) {
  if (on && typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate(pattern);
}
