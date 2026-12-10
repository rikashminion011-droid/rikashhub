import type { PrismaClient } from "@/generated/prisma/client";
import { ExpenseError } from "@/features/expenses/server/service";
import { dbDate, isoDate } from "@/features/life/dates";
import type { Checkin, SleepEventRow, SleepTrackSettings } from "../tracking";
import { startSleep, wakeUp } from "./service";

export interface SleepTrackData {
  events: SleepEventRow[];
  checkins: Checkin[];
}

/** Events and check-ins of the last `days` days. */
export async function loadTracking(db: PrismaClient, userId: string, days = 30, now = new Date()): Promise<SleepTrackData> {
  const since = new Date(now.getTime() - days * 86_400_000);
  const [events, checkins] = await Promise.all([
    db.sleepEvent.findMany({ where: { userId, deletedAt: null, at: { gte: since } }, orderBy: { at: "asc" }, take: 3000 }),
    db.sleepCheckin.findMany({ where: { userId, date: { gte: dbDate(isoDate(since)) } }, orderBy: { date: "desc" } }),
  ]);
  return {
    events: events.map((e) => ({ id: e.id, actionId: e.actionId, at: e.at.toISOString(), note: e.note })),
    checkins: checkins.map((c) => ({ date: isoDate(c.date), quality: c.quality, energy: c.energy, mood: c.mood, notes: c.notes })),
  };
}

/**
 * Records an action. Falling asleep also starts the Sleep Tracker's sleep (if none is going on) and the final wake-up ends it,
 * so the weekly figures stay in step with the actions.
 */
export async function addEvent(db: PrismaClient, userId: string, settings: SleepTrackSettings, actionId: string, at: Date, note: string | null) {
  const action = settings.actions.find((a) => a.id === actionId);
  if (!action) throw new ExpenseError("That action is not in Settings.");
  if (at.getTime() > Date.now() + 5 * 60_000) throw new ExpenseError("That time has not come yet.");
  await db.sleepEvent.create({ data: { userId, actionId, at, note: note?.trim() || null } });
  // Going to Bed starts it too, so a night pressed only with Going to Bed and Out of Bed still shows in Quick Entry.
  if (action.kind === "asleep" || action.kind === "bed") await startSleep(db, userId, at);
  if (action.kind === "wake" || action.kind === "up") {
    const active = await db.sleepSession.findFirst({ where: { userId, deletedAt: null, endedAt: null }, select: { id: true } });
    if (active) await wakeUp(db, userId, at);
  }
}

export async function updateEvent(db: PrismaClient, userId: string, id: string, at: Date, note: string | null) {
  const e = await db.sleepEvent.findFirst({ where: { id, userId, deletedAt: null } });
  if (!e) throw new ExpenseError("That entry no longer exists.");
  if (at.getTime() > Date.now() + 5 * 60_000) throw new ExpenseError("That time has not come yet.");
  await db.sleepEvent.update({ where: { id }, data: { at, note: note?.trim() || null } });
}

export async function deleteEvent(db: PrismaClient, userId: string, id: string) {
  const e = await db.sleepEvent.findFirst({ where: { id, userId, deletedAt: null } });
  if (!e) throw new ExpenseError("That entry no longer exists.");
  await db.sleepEvent.update({ where: { id }, data: { deletedAt: new Date() } });
}

export async function saveCheckin(db: PrismaClient, userId: string, c: Checkin) {
  const data = { quality: c.quality, energy: c.energy, mood: c.mood, notes: c.notes?.trim() || null };
  await db.sleepCheckin.upsert({ where: { userId_date: { userId, date: dbDate(c.date) } }, create: { userId, date: dbDate(c.date), ...data }, update: data });
}

/** Deletes every press of a night (from Sleep History). */
export async function deleteNight(db: PrismaClient, userId: string, eventIds: readonly string[]) {
  const r = await db.sleepEvent.updateMany({ where: { id: { in: [...eventIds] }, userId, deletedAt: null }, data: { deletedAt: new Date() } });
  if (r.count === 0) throw new ExpenseError("That night no longer exists.");
}
