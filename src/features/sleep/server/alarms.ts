import type { PrismaClient } from "@/generated/prisma/client";
import { listItems, ofKind, saveItem } from "@/features/hub/server/service";
import type { HubRow } from "@/features/hub/model";
import { minutesBetween } from "../model";
import { alarmFor, rings, type AlarmRow, type NapRow, type Ring } from "../alarms";

export interface AlarmData {
  alarms: AlarmRow[];
  /** The nap going on, or null. */
  nap: NapRow | null;
  /** The last wake-ups that had an alarm. */
  wakes: HubRow<"wake">[];
  /** Your own sounds, to choose from. */
  sounds: HubRow<"sound">[];
}

export async function loadAlarms(db: PrismaClient, userId: string): Promise<AlarmData> {
  const rows = await listItems(db, userId, "alarm", "nap", "wake", "sound");
  const naps = ofKind(rows, "nap");
  return { alarms: ofKind(rows, "alarm").sort((a, b) => a.data.time.localeCompare(b.data.time)), nap: naps.findLast((n) => !n.data.stoppedAt) ?? null, wakes: ofKind(rows, "wake").sort((a, b) => b.data.wokeAt.localeCompare(a.data.wokeAt)).slice(0, 14), sounds: ofKind(rows, "sound") };
}

export async function comingRings(db: PrismaClient, userId: string, days: number, now = new Date()): Promise<Ring[]> {
  const { alarms, nap } = await loadAlarms(db, userId);
  return rings(alarms, nap ? [nap] : [], now, days);
}

/** Starts a nap; one still going on is ended first. */
export async function startNap(db: PrismaClient, userId: string, minutes: number, sound: string, now = new Date()): Promise<string> {
  const { nap } = await loadAlarms(db, userId);
  if (nap) await stopRing(db, userId, nap.id, now);
  return saveItem(db, userId, { kind: "nap", id: null, data: { startedAt: now.toISOString(), endsAt: new Date(now.getTime() + minutes * 60_000).toISOString(), sound, stoppedAt: null } });
}

/** Stop was pressed. A nap then ends and counts as sleep; an alarm for one day only is turned off. */
export async function stopRing(db: PrismaClient, userId: string, itemId: string, now = new Date()): Promise<void> {
  const rows = await listItems(db, userId, "alarm", "nap");
  const nap = ofKind(rows, "nap").find((n) => n.id === itemId);
  if (nap && !nap.data.stoppedAt) {
    await saveItem(db, userId, { kind: "nap", id: nap.id, data: { ...nap.data, stoppedAt: now.toISOString() } });
    const startedAt = new Date(nap.data.startedAt);
    // Stopped much later than it rang: the nap itself was not longer than that.
    const endedAt = new Date(Math.min(now.getTime(), new Date(nap.data.endsAt).getTime() + 30 * 60_000));
    const minutes = minutesBetween(startedAt, endedAt);
    const covered = await db.sleepSession.findFirst({ where: { userId, deletedAt: null, startedAt: { lt: endedAt }, OR: [{ endedAt: null }, { endedAt: { gt: startedAt } }] }, select: { id: true } });
    if (minutes >= 5 && !covered) await db.sleepSession.create({ data: { userId, startedAt, endedAt, durationMinutes: minutes } });
  }
  const alarm = ofKind(rows, "alarm").find((a) => a.id === itemId);
  if (alarm && alarm.data.weekdays.length === 0) await saveItem(db, userId, { kind: "alarm", id: alarm.id, data: { ...alarm.data, on: false } });
}

/** Keeps, beside an "I Woke Up", the alarm it answers, so how late it was stays true when the alarm is changed later. */
export async function noteWake(db: PrismaClient, userId: string, eventId: string, wokeAt: Date): Promise<void> {
  const { alarms } = await loadAlarms(db, userId);
  const ring = alarmFor(alarms, wokeAt);
  if (ring) await saveItem(db, userId, { kind: "wake", id: null, refId: eventId, data: { name: ring.title, ringAt: ring.at, wokeAt: wokeAt.toISOString() } });
}
