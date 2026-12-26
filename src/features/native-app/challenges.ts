import { challengeDates, dayNumberOf, doneOn } from "@/features/habits/challenge";
import { scheduledOn, type HabitRow, type HabitsSettings, type NotifySound } from "@/features/habits/model";
import type { HabitsData } from "@/features/habits/server/service";
import { plusDays, weekdayOf } from "@/features/life/dates";
import { istDateOf, istInstant } from "@/features/quick-pay/datetime";
import { alertId, type PhoneAlert } from "./model";

/** Challenge notifications for the phone app: each running challenge with something left to do that day, at the times set in Settings. */

export interface ChallengeAlert extends PhoneAlert {
  /** The day it is about, which its Done button ticks. */
  date: string;
  challengeId: string;
  /** The words on its Done button; null for a challenge tracked with notes, which has to be written in My Hub. */
  done: string | null;
}

export interface ChallengeAlerts {
  alerts: ChallengeAlert[];
  sound: NotifySound;
}

export const CHALLENGE_DAYS_AHEAD = 14;
export const MAX_CHALLENGE_ALERTS = 150;
/** Tasks made before Challenges, shown together as "My habits". */
export const LEGACY_ID = "legacy";
const NAMES_SHOWN = 4;

/** The active tasks of a challenge still to do on a date. */
export function tasksLeft(data: Pick<HabitsData, "habits" | "checks">, challengeId: string, date: string): HabitRow[] {
  return data.habits.filter((h) => (h.challengeId ?? LEGACY_ID) === challengeId && h.status === "ACTIVE" && scheduledOn(h, date) && !doneOn(h, new Map(Object.entries(data.checks[h.id] ?? {})), date));
}

export function challengeAlerts(data: Pick<HabitsData, "challenges" | "habits" | "checks">, notify: HabitsSettings["notify"], now: Date): ChallengeAlert[] {
  if (!notify.enabled) return [];
  const today = istDateOf(now);
  const running = [
    ...data.challenges.filter((c) => c.status === "ACTIVE").map((c) => ({ id: c.id, name: c.name, dates: challengeDates(c), writes: c.trackType === "NOTE" })),
    { id: LEGACY_ID, name: "My habits", dates: null, writes: false },
  ];
  const alerts: ChallengeAlert[] = [];
  for (let i = 0; i < CHALLENGE_DAYS_AHEAD; i++) {
    const date = plusDays(today, i);
    if (!notify.weekdays.includes(weekdayOf(date))) continue;
    for (const c of running) {
      const day = c.dates ? dayNumberOf(c.dates, date) : 0;
      if (c.dates && day === 0) continue;
      const left = tasksLeft(data, c.id, date);
      if (left.length === 0) continue;
      const title = c.dates ? `${c.name}: Day ${day} of ${c.dates.length}` : c.name;
      const names = left.slice(0, NAMES_SHOWN).map((t) => t.name).join(", ");
      const body = `Left today: ${names}${left.length > NAMES_SHOWN ? ` and ${left.length - NAMES_SHOWN} more` : ""}`;
      const done = c.writes ? null : left.length > 1 ? "All done" : "Done";
      for (const time of notify.times) {
        const at = istInstant(date, time).getTime();
        if (at > now.getTime()) alerts.push({ id: alertId(`${c.id}|${at}|${title}|${body}`), title, body, at, date, challengeId: c.id, done });
      }
    }
  }
  return alerts.sort((a, b) => a.at - b.at).slice(0, MAX_CHALLENGE_ALERTS);
}
