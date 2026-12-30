import { isOwnReminder, nextDue, type ReminderRow } from "@/features/reminders/model";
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

type Reminder = Pick<ReminderRow, "id" | "title" | "description" | "dueAt" | "snoozedUntil" | "remindMe" | "repeat" | "status" | "sourceType">;

/** Every alert still to come within DAYS_AHEAD, soonest first. My Schedule's come from its entries, which know their exception days. */
export function upcomingAlerts(reminders: readonly Reminder[], events: readonly ScheduleEvent[], now: Date): PhoneAlert[] {
  const end = now.getTime() + DAYS_AHEAD * 86_400_000;
  const alerts: PhoneAlert[] = [];
  const add = (key: string, title: string, body: string, at: Date, reminderId?: string) => alerts.push({ id: alertId(`${key}|${at.getTime()}|${title}|${body}`), title, body, at: at.getTime(), ...(reminderId ? { reminderId } : {}) });
  const comes = (at: Date | null): at is Date => at !== null && at.getTime() > now.getTime() && at.getTime() <= end;

  for (const r of reminders) {
    if (r.status !== "ACTIVE" || !r.remindMe) continue;
    const body = r.description ?? "Reminder from My Hub";
    const snoozed = r.snoozedUntil ? new Date(r.snoozedUntil) : null;
    const own = isOwnReminder(r) ? r.id : undefined;
    if (comes(snoozed)) add(r.id, r.title, body, snoozed, own);
    if (r.sourceType === "schedule") continue;
    const due = new Date(r.dueAt);
    // While it is snoozed, its own time has passed or been replaced by the snooze.
    if (!snoozed && comes(due)) add(r.id, r.title, body, due, own);
    for (let at = nextDue(due, r.repeat, due > now ? due : now); comes(at); at = nextDue(due, r.repeat, at)) if (at.getTime() !== snoozed?.getTime()) add(r.id, r.title, body, at, own);
  }
  for (const e of events) for (let next = nextAlert(e, now); next && comes(next.at); next = nextAlert(e, next.at)) add(e.id, e.title, alertText(e, next.date), next.at);

  return alerts.sort((a, b) => a.at - b.at).slice(0, MAX_ALERTS);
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
