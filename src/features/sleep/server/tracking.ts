import type { PrismaClient } from "@/generated/prisma/client";
import { ExpenseError } from "@/features/expenses/server/service";
import { dbDate, isoDate } from "@/features/life/dates";
import { minutesBetween } from "../model";
import { roleOf, sleepNow, type ActionKind, type Checkin, type SleepEventRow, type SleepNowState, type SleepTrackSettings } from "../tracking";
import { FORGOTTEN_AFTER_HOURS, startSleep, wakeUp } from "./service";

export interface SleepTrackData {
  events: SleepEventRow[];
  checkins: Checkin[];
}

/** How far back the Sleep screen in Quick Entry and the widget look. */
export const RECENT_DAYS = 3;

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

const NOT_YET = "That time has not come yet.";
const starts = (kind: ActionKind | undefined) => kind === "bed" || kind === "asleep";
const ends = (kind: ActionKind | undefined) => kind === "wake" || kind === "up";
/** Two presses of the same action this close together are one press (a second tap, or the phone's widget and the page). */
const SAME_PRESS_MS = 45_000;
/** A night is never longer than this, so nothing further away belongs to it. */
const NIGHT_MS = FORGOTTEN_AFTER_HOURS * 3_600_000;

export interface RecordedAction {
  eventId: string;
  at: string;
  /** False when this press was already on record, so nothing new was added. */
  created: boolean;
}

/**
 * Records an action once. `requestId` names the press: it becomes the entry's id, so sending the same press again (a retry after
 * a lost connection, a double tap) finds the first one instead of adding another. Leave `at` out for "now".
 *
 * Falling asleep also starts the Sleep Tracker's sleep (if none is going on) and the final wake-up ends it, so the weekly
 * figures stay in step with the actions.
 */
export async function recordSleepAction(db: PrismaClient, userId: string, settings: SleepTrackSettings, press: { requestId: string; actionId: string; at?: Date | null; note?: string | null }, now = new Date()): Promise<RecordedAction> {
  const action = settings.actions.find((a) => a.id === press.actionId);
  if (!action) throw new ExpenseError("That action is not in Settings.");
  const at = press.at ?? now;
  if (at.getTime() > now.getTime() + 5 * 60_000) throw new ExpenseError(NOT_YET);

  let row = await db.sleepEvent.findUnique({ where: { id: press.requestId } });
  let created = false;
  if (!row && !press.at) row = await db.sleepEvent.findFirst({ where: { userId, actionId: action.id, deletedAt: null, at: { gte: new Date(at.getTime() - SAME_PRESS_MS), lte: at } }, orderBy: { at: "desc" } });
  if (!row) {
    // Skipped, not refused, when the same press arrives twice at once and the other one was saved first.
    const made = await db.sleepEvent.createMany({ data: [{ id: press.requestId, userId, actionId: action.id, at, note: press.note?.trim() || null }], skipDuplicates: true });
    created = made.count === 1;
    row = await db.sleepEvent.findUnique({ where: { id: press.requestId } });
  }
  if (!row || row.userId !== userId) throw new ExpenseError("That could not be saved. Please try again.");
  // Run on a repeat too, so a press whose first try was cut off half way is completed. It changes nothing when already done.
  if (!row.deletedAt && roleOf(action) === "restless") await wipeStart(db, userId, settings, row.id, row.at, now);
  else if (!row.deletedAt) await startOrEndSleep(db, userId, settings, row.actionId, row.at);
  return { eventId: row.id, at: row.at.toISOString(), created };
}

/** A start older than this was real sleep, so "I Can't Sleep" ends it instead of wiping it. */
const WIPE_MS = 3 * 3_600_000;

/** "I Can't Sleep": the start that is running is wiped. Its actions are marked with this press's moment, so taking the press back brings them back. */
async function wipeStart(db: PrismaClient, userId: string, settings: SleepTrackSettings, pressId: string, at: Date, now: Date) {
  const ids = (is: (kind: ActionKind | undefined) => boolean) => settings.actions.filter((a) => is(a.kind) && roleOf(a) !== "restless").map((a) => a.id);
  const before = (actionIds: string[], gt?: Date) => db.sleepEvent.findMany({ where: { userId, deletedAt: null, id: { not: pressId }, actionId: { in: actionIds }, at: { lte: at, gt: gt ?? new Date(at.getTime() - NIGHT_MS) } }, orderBy: { at: "desc" } });
  const ended = (await before(ids((k) => ends(k) || k === "awake")))[0];
  const running = await before(ids(starts), ended?.at);
  const first = running.at(-1);
  if (!first) return;
  if (at.getTime() - first.at.getTime() > WIPE_MS) {
    const active = await db.sleepSession.findFirst({ where: { userId, deletedAt: null, endedAt: null, startedAt: { lte: at } }, select: { id: true } });
    if (active) await wakeUp(db, userId, at);
    return;
  }
  for (const e of running) {
    await db.sleepEvent.update({ where: { id: e.id }, data: { deletedAt: at } });
    await realignSleep(db, userId, settings, e.actionId, e.at, now);
  }
}

/** The first starting or ending action after a moment, within the length of a night. */
async function firstAction(db: PrismaClient, userId: string, settings: SleepTrackSettings, is: (kind: ActionKind | undefined) => boolean, range: { gt?: Date; gte?: Date; lt?: Date }) {
  const ids = settings.actions.filter((a) => is(a.kind)).map((a) => a.id);
  return db.sleepEvent.findFirst({ where: { userId, deletedAt: null, actionId: { in: ids }, at: range }, orderBy: { at: "asc" }, select: { at: true } });
}

async function startOrEndSleep(db: PrismaClient, userId: string, settings: SleepTrackSettings, actionId: string, at: Date) {
  const kind = settings.actions.find((a) => a.id === actionId)?.kind;
  // Going to Bed starts it too, so a night pressed only with Going to Bed and Out of Bed still shows in Quick Entry.
  if (starts(kind)) {
    const covered = await db.sleepSession.findFirst({ where: { userId, deletedAt: null, startedAt: { lte: at }, OR: [{ endedAt: null }, { endedAt: { gte: at } }] }, select: { id: true } });
    if (covered) return;
    // A missed action added for a night that is already over must not leave a sleep running now.
    const over = await firstAction(db, userId, settings, ends, { gt: at, lt: new Date(at.getTime() + NIGHT_MS) });
    if (!over) return void (await startSleep(db, userId, at));
    const other = await db.sleepSession.findFirst({ where: { userId, deletedAt: null, startedAt: { gte: at, lt: over.at } }, select: { id: true } });
    if (!other) await db.sleepSession.create({ data: { userId, startedAt: at, endedAt: over.at, durationMinutes: minutesBetween(at, over.at) } });
  }
  if (ends(kind)) {
    const active = await db.sleepSession.findFirst({ where: { userId, deletedAt: null, endedAt: null, startedAt: { lte: at } }, select: { id: true } });
    if (active) await wakeUp(db, userId, at);
  }
}

/**
 * After an action that started or ended a sleep is moved or deleted, puts that sleep right from the actions that are left: it
 * begins at the next starting action (or is removed when there is none), or ends at the next ending one (or goes on again).
 */
async function realignSleep(db: PrismaClient, userId: string, settings: SleepTrackSettings, actionId: string, was: Date, now: Date) {
  const kind = settings.actions.find((a) => a.id === actionId)?.kind;
  if (starts(kind)) {
    const sleep = await db.sleepSession.findFirst({ where: { userId, deletedAt: null, startedAt: was } });
    if (!sleep) return;
    const before = await db.sleepSession.findFirst({ where: { userId, deletedAt: null, id: { not: sleep.id }, endedAt: { lte: was } }, orderBy: { endedAt: "desc" }, select: { endedAt: true } });
    const from = new Date(Math.max(was.getTime() - NIGHT_MS, before?.endedAt?.getTime() ?? 0));
    const first = await firstAction(db, userId, settings, starts, { gte: from, lt: sleep.endedAt ?? new Date(now.getTime() + 5 * 60_000) });
    await db.sleepSession.update({
      where: { id: sleep.id },
      data: first ? { startedAt: first.at, durationMinutes: sleep.endedAt ? minutesBetween(first.at, sleep.endedAt) : null } : { deletedAt: now },
    });
  }
  if (ends(kind)) {
    const sleep = await db.sleepSession.findFirst({ where: { userId, deletedAt: null, endedAt: was } });
    if (!sleep) return;
    const later = await db.sleepSession.findFirst({ where: { userId, deletedAt: null, id: { not: sleep.id }, startedAt: { gte: sleep.startedAt } }, orderBy: { startedAt: "asc" }, select: { startedAt: true } });
    const limit = new Date(Math.min(sleep.startedAt.getTime() + NIGHT_MS, later?.startedAt.getTime() ?? Infinity));
    const end = await firstAction(db, userId, settings, ends, { gte: sleep.startedAt, lt: limit });
    if (end) await db.sleepSession.update({ where: { id: sleep.id }, data: { endedAt: end.at, durationMinutes: minutesBetween(sleep.startedAt, end.at) } });
    // Only a night that can still be going on is opened again; an old one keeps the end it had.
    else if (!later && now.getTime() - sleep.startedAt.getTime() < NIGHT_MS) await db.sleepSession.update({ where: { id: sleep.id }, data: { endedAt: null, durationMinutes: null } });
  }
}

export async function updateEvent(db: PrismaClient, userId: string, settings: SleepTrackSettings, id: string, at: Date, note: string | null, now = new Date()) {
  const e = await db.sleepEvent.findFirst({ where: { id, userId, deletedAt: null } });
  if (!e) throw new ExpenseError("That entry no longer exists.");
  if (at.getTime() > now.getTime() + 5 * 60_000) throw new ExpenseError(NOT_YET);
  await db.sleepEvent.update({ where: { id }, data: { at, note: note?.trim() || null } });
  if (at.getTime() !== e.at.getTime()) await realignSleep(db, userId, settings, e.actionId, e.at, now);
}

export async function deleteEvent(db: PrismaClient, userId: string, settings: SleepTrackSettings, id: string, now = new Date()) {
  if (!(await undoSleepAction(db, userId, settings, id, now))) throw new ExpenseError("That entry no longer exists.");
}

/** Takes back a recorded action and what it did to the night's sleep. False when it was already gone, so a repeat is harmless. */
export async function undoSleepAction(db: PrismaClient, userId: string, settings: SleepTrackSettings, eventId: string, now = new Date()): Promise<boolean> {
  const e = await db.sleepEvent.findFirst({ where: { id: eventId, userId, deletedAt: null } });
  if (!e) return false;
  await db.sleepEvent.update({ where: { id: eventId }, data: { deletedAt: now } });
  const action = settings.actions.find((a) => a.id === e.actionId);
  if (action && roleOf(action) === "restless") {
    const wiped = await db.sleepEvent.findMany({ where: { userId, deletedAt: e.at, at: { lte: e.at } }, orderBy: { at: "asc" } });
    for (const w of wiped) {
      await db.sleepEvent.update({ where: { id: w.id }, data: { deletedAt: null } });
      await startOrEndSleep(db, userId, settings, w.actionId, w.at);
    }
  } else await realignSleep(db, userId, settings, e.actionId, e.at, now);
  return true;
}

/** The last action, the timer and the next actions, read from the database: what the phone's Sleep widget shows. */
export async function getSleepNowState(db: PrismaClient, userId: string, settings: SleepTrackSettings, now = new Date()): Promise<SleepNowState> {
  return sleepNow((await loadTracking(db, userId, RECENT_DAYS, now)).events, settings, now);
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
