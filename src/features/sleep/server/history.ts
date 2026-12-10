import type { PrismaClient } from "@/generated/prisma/client";
import { dbDate, isoDate } from "@/features/life/dates";
import { istDateOf } from "@/features/quick-pay/datetime";
import { sleepStatus, weekDates, weekStartOf, type SleepStatus } from "../model";
import { nightsFrom, type ActionKind, type SleepTrackSettings } from "../tracking";

/**
 * One list of nights for Sleep History and the weekly chart, from both ways of recording sleep: the action buttons (Going to
 * Bed, Fell Asleep… Out of Bed) and the Good Night / I Woke Up buttons. A night belongs to the day you woke up. When both
 * recorded the same morning, the action buttons win (they have the detail).
 */

export interface HistoryNight {
  key: string;
  /** The morning the night ended (India time). */
  date: string;
  source: "actions" | "button";
  /** For a Good Night / I Woke Up record: its id, so it can be deleted. */
  sessionId: string | null;
  /** For an action-button night: its presses, so it can be deleted and listed. */
  events: { id: string; name: string; color: string; kind: ActionKind; at: string }[];
  bedAt: string | null;
  asleepAt: string | null;
  wakeAt: string | null;
  upAt: string | null;
  asleepMinutes: number;
  inBedMinutes: number;
  latencyMinutes: number | null;
  awakenings: number;
  awakeMinutes: number;
  efficiency: number | null;
  /** No Fell Asleep was pressed: sleep counted from going to bed. */
  estimated: boolean;
  status: SleepStatus;
  quality: number | null;
  mood: string | null;
}

const DAY = 86_400_000;

/** Nights that ended between `from` and `to` (YYYY-MM-DD, inclusive), newest first. */
export async function sleepHistory(db: PrismaClient, userId: string, settings: SleepTrackSettings, from: string, to: string, now = new Date()): Promise<HistoryNight[]> {
  // A day either side so nights that start the evening before, or end near midnight, are read whole.
  const start = new Date(new Date(`${from}T00:00:00+05:30`).getTime() - 2 * DAY);
  const end = new Date(new Date(`${to}T00:00:00+05:30`).getTime() + 2 * DAY);
  const [events, sessions, checkins] = await Promise.all([
    db.sleepEvent.findMany({ where: { userId, deletedAt: null, at: { gte: start, lt: end } }, orderBy: { at: "asc" }, take: 5000 }),
    db.sleepSession.findMany({ where: { userId, deletedAt: null, endedAt: { gte: start, lt: end } }, orderBy: { endedAt: "desc" } }),
    db.sleepCheckin.findMany({ where: { userId, date: { gte: dbDate(from), lte: dbDate(to) } } }),
  ]);
  const actionOf = new Map(settings.actions.map((a) => [a.id, a]));
  const checkinOf = new Map(checkins.map((c) => [isoDate(c.date), c]));
  const inRange = (d: string) => d >= from && d <= to;

  const out: HistoryNight[] = [];
  const nights = nightsFrom(events.map((e) => ({ id: e.id, actionId: e.actionId, at: e.at.toISOString(), note: e.note })), settings, now).filter((n) => !n.open && inRange(n.date));
  for (const n of nights) {
    const c = checkinOf.get(n.date);
    out.push({
      key: `n-${n.events[0]!.id}`,
      date: n.date,
      source: "actions",
      sessionId: null,
      events: n.events.map((e) => ({ id: e.id, name: actionOf.get(e.actionId)?.name ?? e.actionId, color: actionOf.get(e.actionId)?.color ?? "#64748b", kind: e.kind, at: e.at })),
      bedAt: n.bedAt,
      asleepAt: n.asleepAt,
      wakeAt: n.wakeAt,
      upAt: n.upAt,
      asleepMinutes: n.asleepMinutes,
      inBedMinutes: n.inBedMinutes,
      latencyMinutes: n.latencyMinutes,
      awakenings: n.awakenings,
      awakeMinutes: n.awakeMinutes,
      efficiency: n.efficiency,
      estimated: n.estimated,
      status: sleepStatus(n.asleepMinutes),
      quality: c?.quality ?? null,
      mood: c?.mood ?? null,
    });
  }
  const fromActions = new Set(out.map((n) => n.date));
  for (const s of sessions) {
    const date = istDateOf(s.endedAt!);
    if (!inRange(date) || fromActions.has(date)) continue;
    const minutes = s.durationMinutes ?? Math.max(0, Math.floor((s.endedAt!.getTime() - s.startedAt.getTime()) / 60_000));
    const c = checkinOf.get(date);
    out.push({
      key: `s-${s.id}`,
      date,
      source: "button",
      sessionId: s.id,
      events: [],
      bedAt: s.startedAt.toISOString(),
      asleepAt: s.startedAt.toISOString(),
      wakeAt: s.endedAt!.toISOString(),
      upAt: null,
      asleepMinutes: minutes,
      inBedMinutes: minutes,
      latencyMinutes: null,
      awakenings: 0,
      awakeMinutes: 0,
      efficiency: null,
      estimated: false,
      status: sleepStatus(minutes),
      quality: c?.quality ?? null,
      mood: c?.mood ?? null,
    });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || (b.wakeAt ?? "").localeCompare(a.wakeAt ?? ""));
}

export interface HistoryDay {
  date: string;
  minutes: number | null;
  status: SleepStatus | null;
}

export interface HistorySummary {
  nights: number;
  averageMinutes: number | null;
  longestMinutes: number | null;
  shortestMinutes: number | null;
  totalMinutes: number;
  /** Nights of 7 to 8 hours. */
  onTarget: number;
  /** Average bedtime and wake-up, "HH:mm" in India time, when there are nights. */
  averageBedtime: string | null;
  averageWake: string | null;
}

/** Each day's total sleep (nights ending the same morning are added together). */
export function byDay(nights: readonly HistoryNight[], dates: readonly string[]): HistoryDay[] {
  return dates.map((date) => {
    const mine = nights.filter((n) => n.date === date);
    const minutes = mine.length ? mine.reduce((s, n) => s + n.asleepMinutes, 0) : null;
    return { date, minutes, status: minutes === null ? null : sleepStatus(minutes) };
  });
}

/** The average clock time of instants, around midnight (so 23:30 and 00:30 average to 00:00, not noon). */
function averageClock(isos: readonly string[], pivotHour: number): string | null {
  if (isos.length === 0) return null;
  const minutesOf = (iso: string) => {
    const d = new Date(new Date(iso).getTime() + 5.5 * 3_600_000);
    let m = d.getUTCHours() * 60 + d.getUTCMinutes();
    if (m < pivotHour * 60) m += 24 * 60;
    return m;
  };
  const avg = Math.round(isos.reduce((s, x) => s + minutesOf(x), 0) / isos.length) % (24 * 60);
  return `${String(Math.floor(avg / 60)).padStart(2, "0")}:${String(avg % 60).padStart(2, "0")}`;
}

export function summarize(nights: readonly HistoryNight[]): HistorySummary {
  const days = new Map<string, number>();
  for (const n of nights) days.set(n.date, (days.get(n.date) ?? 0) + n.asleepMinutes);
  const totals = [...days.values()];
  const total = totals.reduce((s, m) => s + m, 0);
  return {
    nights: totals.length,
    averageMinutes: totals.length ? Math.round(total / totals.length) : null,
    longestMinutes: totals.length ? Math.max(...totals) : null,
    shortestMinutes: totals.length ? Math.min(...totals) : null,
    totalMinutes: total,
    onTarget: totals.filter((m) => sleepStatus(m) === "NORMAL").length,
    averageBedtime: averageClock(nights.map((n) => n.asleepAt ?? n.bedAt).filter((x): x is string => x !== null), 12),
    averageWake: averageClock(nights.map((n) => n.wakeAt ?? n.upAt).filter((x): x is string => x !== null), 0),
  };
}

/** The seven days of the week a date is in, Monday first. */
export const weekOf = (anyDate: string) => weekDates(weekStartOf(anyDate));
