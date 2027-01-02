import type { HubData, HubRow } from "@/features/hub/model";
import { WEEKDAY_SHORT, formatDay, formatDuration, formatTime, plusDays, weekdayOf } from "@/features/life/dates";
import { istDateOf, istInstant, istTimeOf } from "@/features/quick-pay/datetime";

/** Alarms and Quick Naps: when each rings, and how the ring compares with the moment you woke up. */

export type AlarmRow = HubRow<"alarm">;
export type NapRow = HubRow<"nap">;
/** Something that rings until it is stopped. */
export interface Ring {
  /** The alarm or nap, and its moment: one ring has one key. */
  key: string;
  itemId: string;
  kind: "alarm" | "nap";
  title: string;
  /** ISO instant. */
  at: string;
  sound: string;
  vibrate: boolean;
}

/** How many days ahead the phone keeps its alarms. They are set again whenever My Hub is opened or an alarm is stopped. */
export const MAX_RING_DAYS = 21;
const STILL_RINGS_MS = 15 * 60_000;
export const ringKey = (itemId: string, at: string) => `${itemId}|${at}`;

/** The next days an alarm rings on, from the day of `from` to `days` later. */
export function alarmRings(a: Pick<AlarmRow, "id" | "data">, from: Date, days: number): Ring[] {
  const { time, weekdays, date, on, name, sound, vibrate } = a.data;
  if (!on) return [];
  const today = istDateOf(from);
  const dates = weekdays.length ? Array.from({ length: days + 1 }, (_, i) => plusDays(today, i)).filter((d) => weekdays.includes(weekdayOf(d))) : date ? [date] : [];
  return dates.flatMap((d) => {
    const at = istInstant(d, time);
    return at >= from && d <= plusDays(today, days) ? [{ key: ringKey(a.id, at.toISOString()), itemId: a.id, kind: "alarm" as const, title: name || "Alarm", at: at.toISOString(), sound, vibrate }] : [];
  });
}

/** Everything that still has to ring, soonest first. One that began to ring a few minutes ago counts, so a page opened late still rings. */
export function rings(alarms: readonly AlarmRow[], naps: readonly NapRow[], now: Date, days: number): Ring[] {
  const from = new Date(now.getTime() - STILL_RINGS_MS);
  const nap = naps.filter((n) => !n.data.stoppedAt && new Date(n.data.endsAt) >= from).map((n): Ring => ({ key: ringKey(n.id, n.data.endsAt), itemId: n.id, kind: "nap", title: "Quick Nap is over", at: n.data.endsAt, sound: n.data.sound, vibrate: true }));
  return [...alarms.flatMap((a) => alarmRings(a, from, days)), ...nap].sort((a, b) => a.at.localeCompare(b.at));
}

/** The alarm that ends the night that starts now: the next one within 20 hours. */
export function nightRing(alarms: readonly AlarmRow[], now: Date): Ring | null {
  const until = now.getTime() + 20 * 3_600_000;
  return alarms.flatMap((a) => alarmRings(a, now, 1)).filter((r) => new Date(r.at).getTime() <= until).sort((a, b) => a.at.localeCompare(b.at))[0] ?? null;
}

/** "Alarm 5:30 AM tomorrow". */
export function ringText(r: Pick<Ring, "at" | "kind">, now: Date): string {
  const at = new Date(r.at);
  const day = istDateOf(at);
  const today = istDateOf(now);
  return `${r.kind === "nap" ? "Nap until" : "Alarm"} ${formatTime(istTimeOf(at))}${day === today ? (r.kind === "nap" ? "" : " today") : day === plusDays(today, 1) ? " tomorrow" : ` on ${formatDay(day, false)}`}`;
}

export function alarmDays(a: HubData<"alarm">): string {
  const w = a.weekdays;
  if (w.length === 7) return "Every day";
  if (w.length === 5 && [1, 2, 3, 4, 5].every((d) => w.includes(d))) return "Monday to Friday";
  if (w.length) return [1, 2, 3, 4, 5, 6, 0].filter((d) => w.includes(d)).map((d) => WEEKDAY_SHORT[d]).join(", ");
  return a.date ? formatDay(a.date, false) : "Once";
}

/** The alarm a wake-up answers: the first that rang in the 3 hours before it, or the next one within 90 minutes after it. */
export function alarmFor(alarms: readonly AlarmRow[], wokeAt: Date): Ring | null {
  const near = alarms.flatMap((a) => alarmRings({ id: a.id, data: { ...a.data, on: true } }, new Date(wokeAt.getTime() - 3 * 3_600_000), 1)).sort((a, b) => a.at.localeCompare(b.at));
  const woke = wokeAt.toISOString();
  return near.find((r) => r.at <= woke) ?? near.find((r) => new Date(r.at).getTime() - wokeAt.getTime() <= 90 * 60_000) ?? null;
}

/** Up to this many minutes after the ring is still on time. */
export const ON_TIME_MINUTES = 5;
export function wakeResult(ringAt: string, wokeAt: string): { text: string; state: "early" | "on-time" | "late" } {
  const late = Math.round((new Date(wokeAt).getTime() - new Date(ringAt).getTime()) / 60_000);
  if (late < 0) return { text: `${formatDuration(-late)} before the alarm`, state: "early" };
  if (late <= ON_TIME_MINUTES) return { text: "On time", state: "on-time" };
  return { text: `${formatDuration(late)} late`, state: "late" };
}
