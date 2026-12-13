import type { PrismaClient } from "@/generated/prisma/client";
import { ExpenseError } from "@/features/expenses/server/service";
import { dbDate, isoDate } from "@/features/life/dates";
import { istDateOf, istInstant } from "@/features/quick-pay/datetime";
import type { ChallengeInput, ChallengeRow, ChallengeStatus, ChallengeView, TrackType } from "../challenge";
import { periodKey, scheduledOn, type Frequency, type HabitInput, type HabitRow, type HabitStatus } from "../model";

export interface HabitsData {
  challenges: ChallengeRow[];
  habits: HabitRow[];
  /** habitId → periodKey → count. */
  checks: Record<string, Record<string, number>>;
  /** habitId → periodKey → the note written (challenges tracked with notes). */
  notes: Record<string, Record<string, string>>;
}

export async function loadHabits(db: PrismaClient, userId: string): Promise<HabitsData> {
  const [rows, checks, challengeRows] = await Promise.all([
    db.habit.findMany({ where: { userId, deletedAt: null }, orderBy: [{ position: "asc" }, { createdAt: "asc" }] }),
    db.habitCheck.findMany({ where: { userId, habit: { deletedAt: null } }, select: { habitId: true, periodKey: true, count: true, note: true } }),
    db.challenge.findMany({ where: { userId, deletedAt: null }, orderBy: [{ position: "asc" }, { createdAt: "asc" }] }),
  ]);
  const map: HabitsData["checks"] = {};
  const notes: HabitsData["notes"] = {};
  for (const c of checks) {
    (map[c.habitId] ??= {})[c.periodKey] = c.count;
    if (c.note) (notes[c.habitId] ??= {})[c.periodKey] = c.note;
  }
  return {
    challenges: challengeRows.map((c) => ({ id: c.id, name: c.name, days: c.days, startDate: isoDate(c.startDate), excludedWeekdays: c.excludedWeekdays, view: c.view as ChallengeView, trackType: c.trackType as TrackType, status: c.status as ChallengeStatus })),
    notes,
    habits: rows.map((h) => ({ id: h.id, name: h.name, categoryId: h.categoryId, description: h.description, startDate: isoDate(h.startDate), endDate: h.endDate ? isoDate(h.endDate) : null, frequency: h.frequency as Frequency, weekdays: h.weekdays, target: h.target, reminderTime: h.reminderTime, status: h.status as HabitStatus, challengeId: h.challengeId })),
    checks: map,
  };
}

async function own(db: PrismaClient, userId: string, id: string) {
  const h = await db.habit.findFirst({ where: { id, userId, deletedAt: null } });
  if (!h) throw new ExpenseError("That habit no longer exists.");
  return h;
}

/** A habit with a reminder time gets a daily reminder (made, moved or removed with it). */
async function syncReminder(db: PrismaClient, userId: string, id: string, input: Pick<HabitInput, "name" | "reminderTime" | "startDate">, active: boolean) {
  const existing = await db.userReminder.findFirst({ where: { userId, deletedAt: null, sourceType: "habit", sourceId: id } });
  if (!input.reminderTime || !active) {
    if (existing) await db.userReminder.update({ where: { id: existing.id }, data: { deletedAt: new Date() } });
    return;
  }
  const today = istDateOf(new Date());
  let dueAt = istInstant(input.startDate > today ? input.startDate : today, input.reminderTime);
  if (dueAt.getTime() < Date.now()) dueAt = new Date(dueAt.getTime() + 86_400_000);
  const data = { title: input.name, description: "Habit", dueAt, repeat: "DAILY", remindMe: true, status: "ACTIVE" };
  if (existing) await db.userReminder.update({ where: { id: existing.id }, data: { ...data, notifiedAt: null, snoozedUntil: null } });
  else await db.userReminder.create({ data: { userId, ...data, sourceType: "habit", sourceId: id } });
}

const data = (i: HabitInput) => ({ challengeId: i.challengeId, name: i.name, categoryId: i.categoryId, description: i.description?.trim() || null, startDate: dbDate(i.startDate), endDate: i.endDate ? dbDate(i.endDate) : null, frequency: i.frequency, weekdays: i.frequency === "CUSTOM" ? [...new Set(i.weekdays)].sort() : [], target: i.target, reminderTime: i.reminderTime });

async function checkChallenge(db: PrismaClient, userId: string, challengeId: string | null) {
  if (challengeId && !(await db.challenge.count({ where: { id: challengeId, userId, deletedAt: null } }))) throw new ExpenseError("That challenge no longer exists.");
}

export async function createHabit(db: PrismaClient, userId: string, input: HabitInput) {
  await checkChallenge(db, userId, input.challengeId);
  const last = await db.habit.aggregate({ where: { userId, deletedAt: null }, _max: { position: true } });
  const h = await db.habit.create({ data: { userId, ...data(input), position: (last._max.position ?? -1) + 1 }, select: { id: true } });
  await syncReminder(db, userId, h.id, input, true);
  return h;
}

export async function updateHabit(db: PrismaClient, userId: string, id: string, input: HabitInput) {
  const h = await own(db, userId, id);
  await checkChallenge(db, userId, input.challengeId);
  const reminderChanged = h.reminderTime !== input.reminderTime || h.name !== input.name;
  await db.habit.update({ where: { id }, data: data(input) });
  if (reminderChanged) await syncReminder(db, userId, id, input, h.status === "ACTIVE");
}

export async function setHabitStatus(db: PrismaClient, userId: string, id: string, status: HabitStatus) {
  const h = await own(db, userId, id);
  await db.habit.update({ where: { id }, data: { status } });
  await syncReminder(db, userId, id, { name: h.name, reminderTime: h.reminderTime, startDate: isoDate(h.startDate) }, status === "ACTIVE");
}

export async function deleteHabit(db: PrismaClient, userId: string, id: string) {
  await own(db, userId, id);
  const now = new Date();
  await db.$transaction([db.userReminder.updateMany({ where: { userId, sourceType: "habit", sourceId: id, deletedAt: null }, data: { deletedAt: now } }), db.habit.update({ where: { id }, data: { deletedAt: now } })]);
}

export async function reorderHabits(db: PrismaClient, userId: string, ids: string[]) {
  const owned = await db.habit.findMany({ where: { userId, deletedAt: null, id: { in: ids } }, select: { id: true } });
  if (owned.length !== new Set(ids).size) throw new ExpenseError("The list changed. Refresh and try again.");
  await db.$transaction(ids.map((id, position) => db.habit.update({ where: { id }, data: { position } })));
}

/** Sets how many times the habit was done in the period holding `date` (0 removes the tick), with the day's note when tracked with notes. */
export async function setHabitCount(db: PrismaClient, userId: string, id: string, date: string, count: number, note: string | null = null) {
  const h = await own(db, userId, id);
  const row = { startDate: isoDate(h.startDate), endDate: h.endDate ? isoDate(h.endDate) : null, frequency: h.frequency as Frequency, weekdays: h.weekdays };
  if (!scheduledOn(row, date)) throw new ExpenseError("This habit is not meant for that day.");
  if (date > istDateOf(new Date())) throw new ExpenseError("You cannot tick a day that has not come yet.");
  const key = periodKey(row.frequency, date);
  if (count <= 0) await db.habitCheck.deleteMany({ where: { habitId: id, periodKey: key } });
  else await db.habitCheck.upsert({ where: { habitId_periodKey: { habitId: id, periodKey: key } }, create: { userId, habitId: id, periodKey: key, count: Math.min(count, 1000), note }, update: { count: Math.min(count, 1000), note } });
}

// ───────────────────────── Challenges ─────────────────────────

const challengeData = (i: ChallengeInput) => ({ name: i.name, days: i.days, startDate: dbDate(i.startDate), excludedWeekdays: [...new Set(i.excludedWeekdays)].sort(), view: i.view, trackType: i.trackType });

async function ownChallenge(db: PrismaClient, userId: string, id: string) {
  const c = await db.challenge.findFirst({ where: { id, userId, deletedAt: null } });
  if (!c) throw new ExpenseError("That challenge no longer exists.");
  return c;
}

export async function saveChallenge(db: PrismaClient, userId: string, id: string | null, input: ChallengeInput) {
  if (id) {
    await ownChallenge(db, userId, id);
    await db.challenge.update({ where: { id }, data: challengeData(input) });
    return { id };
  }
  const last = await db.challenge.aggregate({ where: { userId, deletedAt: null }, _max: { position: true } });
  return db.challenge.create({ data: { userId, ...challengeData(input), position: (last._max.position ?? -1) + 1 }, select: { id: true } });
}

export async function setChallengeStatus(db: PrismaClient, userId: string, id: string, status: ChallengeStatus) {
  await ownChallenge(db, userId, id);
  await db.challenge.update({ where: { id }, data: { status } });
}

/** Deletes a challenge with its tasks (their ticks and reminders go with them). */
export async function deleteChallenge(db: PrismaClient, userId: string, id: string) {
  await ownChallenge(db, userId, id);
  const now = new Date();
  const tasks = await db.habit.findMany({ where: { userId, challengeId: id, deletedAt: null }, select: { id: true } });
  const ids = tasks.map((t) => t.id);
  await db.$transaction([
    db.userReminder.updateMany({ where: { userId, sourceType: "habit", sourceId: { in: ids }, deletedAt: null }, data: { deletedAt: now } }),
    db.habit.updateMany({ where: { userId, id: { in: ids } }, data: { deletedAt: now } }),
    db.challenge.update({ where: { id }, data: { deletedAt: now } }),
  ]);
}
