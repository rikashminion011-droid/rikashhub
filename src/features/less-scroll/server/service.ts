import type { PrismaClient } from "@/generated/prisma/client";
import { ExpenseError } from "@/features/expenses/server/service";
import { focusMinutes } from "@/features/focus/server/service";
import { dbDate, formatDay, isoDate, minutesOf, plusDays, timeOfMinutes, weekStart } from "@/features/life/dates";
import { istDateOf, istInstant, istTimeOf } from "@/features/quick-pay/datetime";
import { sleepHistory } from "@/features/sleep/server/history";
import type { SleepTrackSettings } from "@/features/sleep/tracking";
import { paiseToDecimalString, toPaise } from "@/lib/finance/money";
import { CHECKIN_SOURCE, SCROLL_SOURCES, WIND_DOWN_SOURCE, bedtimes, dayUnits, hourUnits, rewardsKind, type CheckinAnswer, type ScrollData, type ScrollDay, type ScrollSettings } from "../model";

/** How far back a streak is read, and how far back a day can be typed in. */
const HISTORY_DAYS = 400;
const BACKFILL_DAYS = 60;

const toDay = (r: { date: Date; minutes: number; limitMinutes: number }): ScrollDay => ({ date: isoDate(r.date), minutes: r.minutes, limitMinutes: r.limitMinutes });

const rewardGoal = (db: PrismaClient, userId: string, goalId: string | null) => (goalId ? db.savingsGoal.findFirst({ where: { id: goalId, userId, deletedAt: null, status: { not: "ARCHIVED" } }, select: { id: true, name: true } }) : Promise.resolve(null));

/** The goals a reward can go to. */
export const rewardGoals = (db: PrismaClient, userId: string) => db.savingsGoal.findMany({ where: { userId, deletedAt: null, status: { not: "ARCHIVED" } }, orderBy: [{ position: "asc" }, { createdAt: "asc" }], select: { id: true, name: true } });

/** The minutes typed in for a day, or null. */
export async function scrolledOn(db: PrismaClient, userId: string, date: string): Promise<number | null> {
  return (await db.scrollDay.findUnique({ where: { userId_date: { userId, date: dbDate(date) } }, select: { minutes: true } }))?.minutes ?? null;
}

export async function loadScroll(db: PrismaClient, userId: string, settings: ScrollSettings, sleep: SleepTrackSettings, today: string): Promise<ScrollData> {
  const [days, nights, swapsThisWeek, swapsTotal, rewards, goal] = await Promise.all([
    db.scrollDay.findMany({ where: { userId, date: { gte: dbDate(plusDays(today, -HISTORY_DAYS)) } }, orderBy: { date: "asc" } }),
    settings.windDown.enabled ? sleepHistory(db, userId, sleep, plusDays(today, -HISTORY_DAYS), today) : [],
    db.scrollCheckin.count({ where: { userId, answer: "SWAP", date: { gte: dbDate(weekStart(today)) } } }),
    db.scrollCheckin.count({ where: { userId, answer: "SWAP" } }),
    db.scrollReward.aggregate({ where: { userId }, _sum: { amount: true } }),
    rewardGoal(db, userId, settings.rewards.goalId),
  ]);
  const beds = bedtimes(nights, settings.windDown);
  return { days: days.map(toDay), onTime: [...beds.onTime], late: [...beds.late], swapsThisWeek, swapsTotal, rewardPaise: rewards._sum.amount ? toPaise(rewards._sum.amount.toString()) : 0, goal };
}

/**
 * Brings a day's reward in line with what it earned: the first unit makes a contribution to the chosen savings goal, more units
 * add to it, and none takes it away again (a corrected day). Each kind has one row a day, so nothing is ever paid twice.
 * Returns what changed, in paise.
 */
export async function syncReward(db: PrismaClient, userId: string, settings: ScrollSettings["rewards"], kind: "DAY" | "HOUR", date: string, units: number): Promise<number> {
  const existing = await db.scrollReward.findUnique({ where: { userId_date_kind: { userId, date: dbDate(date), kind } } });
  if ((existing?.units ?? 0) === units) return 0;
  if (existing && units === 0) {
    await db.$transaction([db.savingsGoalEntry.updateMany({ where: { id: existing.entryId, userId, deletedAt: null }, data: { deletedAt: new Date() } }), db.scrollReward.deleteMany({ where: { id: existing.id } })]);
    return -toPaise(existing.amount.toString());
  }
  if (!rewardsKind(settings.rule, kind)) return 0;
  if (existing) {
    const change = (units - existing.units) * settings.amountPaise;
    const amount = paiseToDecimalString(Math.max(0, toPaise(existing.amount.toString()) + change));
    return db.$transaction(async (t) => {
      // Only from the count that was read: two open tabs never add the same hour twice.
      const moved = await t.scrollReward.updateMany({ where: { id: existing.id, units: existing.units }, data: { units, amount } });
      if (moved.count === 0) return 0;
      await t.savingsGoalEntry.updateMany({ where: { id: existing.entryId, userId, deletedAt: null }, data: { amount } });
      return change;
    });
  }
  const goal = await rewardGoal(db, userId, settings.goalId);
  if (!goal) return 0;
  const paise = units * settings.amountPaise;
  const amount = paiseToDecimalString(paise);
  const note = kind === "DAY" ? `Reward: under the scroll limit on ${formatDay(date)}` : `Reward: focused hours on ${formatDay(date)}`;
  try {
    await db.$transaction(async (t) => {
      const entry = await t.savingsGoalEntry.create({ data: { userId, goalId: goal.id, kind: "CONTRIBUTION", amount, date: dbDate(date), note }, select: { id: true } });
      await t.scrollReward.create({ data: { userId, date: dbDate(date), kind, units, amount, entryId: entry.id } });
    });
  } catch (error) {
    // Another tab made this day's reward a moment earlier.
    if ((error as { code?: string }).code === "P2002") return 0;
    throw error;
  }
  return paise;
}

/** Saves (or, with null, clears) the scroll minutes of a day, and its reward. */
export async function saveScrollDay(db: PrismaClient, userId: string, settings: ScrollSettings, date: string, minutes: number | null, today = istDateOf(new Date())): Promise<number> {
  if (date > today) throw new ExpenseError("That day has not come yet.");
  if (date < plusDays(today, -BACKFILL_DAYS)) throw new ExpenseError(`Only the last ${BACKFILL_DAYS} days can be typed in.`);
  const key = { userId_date: { userId, date: dbDate(date) } };
  let day: ScrollDay | null = null;
  if (minutes === null) await db.scrollDay.deleteMany({ where: { userId, date: dbDate(date) } });
  else {
    // A corrected day keeps the limit it was first typed in with; today follows the limit set now.
    const now = date === today ? { limitMinutes: settings.limitMinutes } : {};
    day = toDay(await db.scrollDay.upsert({ where: key, create: { userId, date: dbDate(date), minutes, limitMinutes: settings.limitMinutes }, update: { minutes, ...now } }));
  }
  return syncReward(db, userId, settings.rewards, "DAY", date, dayUnits(day));
}

/** After a focus round: the day's full hours of focus earn their reward. */
export async function rewardFocus(db: PrismaClient, userId: string, settings: ScrollSettings, date: string): Promise<number> {
  if (!rewardsKind(settings.rewards.rule, "HOUR")) return 0;
  return syncReward(db, userId, settings.rewards, "HOUR", date, hourUnits(await focusMinutes(db, userId, date, date)));
}

export async function logCheckin(db: PrismaClient, userId: string, answer: CheckinAnswer, swap: string | null, now = new Date()) {
  if (answer === "SWAP" && !swap) throw new ExpenseError("Choose what you did instead.");
  await db.scrollCheckin.create({ data: { userId, date: dbDate(istDateOf(now)), answer, swap: answer === "SWAP" ? swap : null } });
}

/**
 * Makes the daily reminders match the settings: one for each check-in time, and one before the phone-down time. A reminder
 * whose time did not change is left alone, so saving other settings never makes it pop up again.
 */
export async function syncScrollReminders(db: PrismaClient, userId: string, s: ScrollSettings, now = new Date()) {
  const wanted: { source: string; time: string; title: string; description: string }[] = [];
  if (s.checkins.enabled) for (const time of s.checkins.times) wanted.push({ source: CHECKIN_SOURCE, time, title: "What did you open your phone for?", description: "Scroll check-in" });
  if (s.windDown.enabled) wanted.push({ source: WIND_DOWN_SOURCE, time: timeOfMinutes(minutesOf(s.windDown.time) - s.windDown.remindBefore), title: "Time to wind down", description: s.windDown.remindBefore > 0 ? `Phone down in ${s.windDown.remindBefore} minutes` : "Phone down now" });
  const existing = await db.userReminder.findMany({ where: { userId, deletedAt: null, sourceType: { in: [...SCROLL_SOURCES] } }, select: { id: true, sourceType: true, dueAt: true } });
  const kept = new Set<string>();
  const today = istDateOf(now);
  await db.$transaction(async (t) => {
    for (const w of wanted) {
      const same = existing.find((e) => !kept.has(e.id) && e.sourceType === w.source && istTimeOf(e.dueAt) === w.time);
      if (same) {
        kept.add(same.id);
        await t.userReminder.update({ where: { id: same.id }, data: { title: w.title, description: w.description } });
        continue;
      }
      let dueAt = istInstant(today, w.time);
      if (dueAt <= now) dueAt = istInstant(plusDays(today, 1), w.time);
      await t.userReminder.create({ data: { userId, title: w.title, description: w.description, dueAt, repeat: "DAILY", remindMe: true, sourceType: w.source } });
    }
    await t.userReminder.updateMany({ where: { userId, id: { in: existing.filter((e) => !kept.has(e.id)).map((e) => e.id) } }, data: { deletedAt: now } });
  });
}
