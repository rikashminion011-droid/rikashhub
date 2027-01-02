import type { Delivery } from "@/features/notify/model";
import { MAX_RING_DAYS, type Ring } from "@/features/sleep/alarms";
import { NEWS_SOURCES, doneLabel, isOwnReminder, nextDue, type ReminderRow } from "@/features/reminders/model";
import { alertText, nextAlert, type ScheduleEvent } from "@/features/schedule/model";

/**
 * The My Hub phone app (the mobile folder) rings reminders by itself, also when it is closed or there is no internet. For that the
 * website hands it every reminder of the coming days ahead of time, and the phone sets its own alarms.
 */

export interface PhoneAlert {
  /** The same alert always has the same number, and a changed one a new number, so only changes touch the phone. */
  id: number;
  title: string;
  body: string;
  /** Milliseconds since 1970. */
  at: number;
  /** Set for the Reminders page's own, which the app shows with Completed, Decline and Snooze (from app version 1.6). */
  reminderId?: string;
  /** From app version 1.8: how it reaches you, and the words of its first button. */
  popup?: boolean;
  sound?: string;
  vibrate?: boolean;
  doneText?: string;
  /** An alarm or nap: rings until it is stopped. */
  ring?: { itemId: string };
}

/** The app's own reminder alarms and the snooze choices of its pop-up. */
export interface ReminderAlerts {
  alerts: PhoneAlert[];
  snoozeMinutes: number[];
}

export const DAYS_AHEAD = 30;
/** Phones limit how many alarms one app may set; the soonest are kept. */
export const MAX_ALERTS = 200;

/** A positive 31-bit number made from text (FNV-1a): the phone needs a whole number for each notification. */
export function alertId(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 1) || 1;
}

type Reminder = Pick<ReminderRow, "id" | "title" | "description" | "dueAt" | "snoozedUntil" | "remindMe" | "repeat" | "status" | "sourceType"> & { delivery?: Delivery };

/** Every alert still to come within DAYS_AHEAD, soonest first. My Schedule's come from its entries, which know their exception days. */
export function upcomingAlerts(reminders: readonly Reminder[], events: readonly ScheduleEvent[], now: Date, schedule?: Delivery): PhoneAlert[] {
  const end = now.getTime() + DAYS_AHEAD * 86_400_000;
  const alerts: PhoneAlert[] = [];
  const add = (key: string, title: string, body: string, at: Date, reminderId?: string, how: Partial<PhoneAlert> = {}) => alerts.push({ id: alertId(`${key}|${at.getTime()}|${title}|${body}`), title, body, at: at.getTime(), ...(reminderId ? { reminderId } : {}), ...how });
  const comes = (at: Date | null): at is Date => at !== null && at.getTime() > now.getTime() && at.getTime() <= end;

  for (const r of reminders) {
    if (r.status !== "ACTIVE" || !r.remindMe || r.delivery?.on === false || NEWS_SOURCES.includes(r.sourceType ?? "")) continue;
    const how = extras(r.delivery, own(r) ? doneLabel(r) : undefined);
    const body = r.description ?? "Reminder from My Hub";
    const snoozed = r.snoozedUntil ? new Date(r.snoozedUntil) : null;
    const id = own(r) ? r.id : undefined;
    if (comes(snoozed)) add(r.id, r.title, body, snoozed, id, how);
    if (r.sourceType === "schedule") continue;
    const due = new Date(r.dueAt);
    // While it is snoozed, its own time has passed or been replaced by the snooze.
    if (!snoozed && comes(due)) add(r.id, r.title, body, due, id, how);
    for (let at = nextDue(due, r.repeat, due > now ? due : now); comes(at); at = nextDue(due, r.repeat, at)) if (at.getTime() !== snoozed?.getTime()) add(r.id, r.title, body, at, id, how);
  }
  const how = extras(schedule);
  if (schedule?.on !== false) for (const e of events) for (let next = nextAlert(e, now); next && comes(next.at); next = nextAlert(e, next.at)) add(e.id, e.title, alertText(e, next.date), next.at, undefined, how);

  return alerts.sort((a, b) => a.at - b.at).slice(0, MAX_ALERTS);
}

const own = (r: Pick<ReminderRow, "sourceType">) => isOwnReminder(r);
const extras = (d: Delivery | undefined, done?: string): Partial<PhoneAlert> => (d ? { popup: d.popup, sound: d.sound, vibrate: d.vibrate, ...(done ? { doneText: done } : {}) } : {});

/** Alarms and naps of the coming days, for app version 1.8. */
export function ringAlerts(list: readonly Ring[], now: Date): PhoneAlert[] {
  return list
    .filter((r) => new Date(r.at) > now)
    .slice(0, MAX_RING_DAYS * 6)
    .map((r) => ({ id: alertId(`${r.key}|${r.title}|${r.sound}|${r.vibrate}`), title: r.title, body: "", at: new Date(r.at).getTime(), popup: true, sound: r.sound, vibrate: r.vibrate, ring: { itemId: r.itemId } }));
}

export interface PendingAlert {
  id: number;
  extra?: { at?: number } | null;
}

/** Around its moment an alert is left alone: it is ringing, or still showing on the phone. */
const RINGING_MS = 30_000;

/** What to change on the phone so that it rings exactly `wanted`. */
export function phoneChanges(wanted: readonly PhoneAlert[], pending: readonly PendingAlert[], now: number): { set: PhoneAlert[]; cancel: number[] } {
  const want = new Set(wanted.map((a) => a.id));
  const have = new Set(pending.map((p) => p.id));
  return {
    set: wanted.filter((a) => !have.has(a.id) && a.at > now),
    cancel: pending.filter((p) => !want.has(p.id) && (p.extra?.at ?? Infinity) > now + RINGING_MS).map((p) => p.id),
  };
}
