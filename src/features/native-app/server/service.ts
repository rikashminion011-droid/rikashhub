import { withFour } from "@/features/sleep/tracking";
import type { PrismaClient } from "@/generated/prisma/client";
import { ExpenseError } from "@/features/expenses/server/service";
import { loadHabits, setHabitCount } from "@/features/habits/server/service";
import { listRecentFood } from "@/features/food/server/service";
import { MEALS, isNilNotes, type Meal } from "@/features/food/pricing";
import { getSettings } from "@/features/quick-pay/server/prefs";
import { getQuickPayOptions } from "@/features/quick-pay/server/settings";
import type { QuickPaySettingsData } from "@/features/quick-pay/settings-model";
import { toReminder } from "@/features/reminders/server/service";
import { listSchedule } from "@/features/schedule/server/service";
import { getSleepNowState } from "@/features/sleep/server/tracking";
import { toPaise } from "@/lib/finance";
import { challengeAlerts, tasksLeft, type ChallengeAlerts } from "../challenges";
import { deliveryOf, type NotifySettings } from "@/features/notify/model";
import { deliveries } from "@/features/notify/server/deliver";
import { syncMade } from "@/features/notify/server/sync";
import { MAX_RING_DAYS } from "@/features/sleep/alarms";
import { comingRings } from "@/features/sleep/server/alarms";
import { getChosenBalances, getUpdateBalances } from "@/features/monthly-due/server/service";
import { istDateOf } from "@/features/quick-pay/datetime";
import { goalContributions, goalSummary } from "@/features/savings/model";
import { loadSavings } from "@/features/savings/server/service";
import { ringAlerts, upcomingAlerts, type PhoneAlert, type ReminderAlerts } from "../model";
import { favouritesOf, sleepButtons, uniqueNotes, type Favourite } from "../widgets";

export async function phoneAlerts(db: PrismaClient, userId: string, settings: NotifySettings, now = new Date()): Promise<PhoneAlert[]> {
  await syncMade(db, userId, settings, false, now);
  const [reminders, events] = await Promise.all([
    db.userReminder.findMany({ where: { userId, deletedAt: null, status: "ACTIVE", remindMe: true }, orderBy: { dueAt: "asc" }, take: 2000 }),
    listSchedule(db, userId),
  ]);
  const how = await deliveries(db, userId, settings, reminders);
  return upcomingAlerts(reminders.map((r, i) => ({ ...toReminder(r), delivery: how[i] })), events, now, deliveryOf("schedule", settings));
}

/** The alarms and the nap the phone rings by itself (from app version 1.8). */
export const phoneRings = async (db: PrismaClient, userId: string, now = new Date()): Promise<PhoneAlert[]> => ringAlerts(await comingRings(db, userId, MAX_RING_DAYS, now), now);

/** The reminders the app itself shows with buttons, none when notifications are turned off in Settings. */
export async function phoneReminderAlerts(db: PrismaClient, userId: string, settings: QuickPaySettingsData, now = new Date()): Promise<ReminderAlerts> {
  const { browserNotifications, snoozeMinutes } = settings.reminders;
  return { alerts: browserNotifications ? (await phoneAlerts(db, userId, settings.notify, now)).filter((a) => a.reminderId) : [], snoozeMinutes };
}

export async function phoneChallengeAlerts(db: PrismaClient, userId: string, settings: QuickPaySettingsData, now = new Date()): Promise<ChallengeAlerts> {
  const { notify } = settings.habits;
  return { alerts: notify.enabled ? challengeAlerts(await loadHabits(db, userId), notify, now) : [], sound: notify.sound };
}

/** The Done button of a challenge notification: ticks everything still left in that challenge on that day. */
export async function finishChallengeDay(db: PrismaClient, userId: string, challengeId: string, date: string): Promise<void> {
  const data = await loadHabits(db, userId);
  if (data.challenges.find((c) => c.id === challengeId)?.trackType === "NOTE") throw new ExpenseError("Write this one in My Hub.");
  for (const task of tasksLeft(data, challengeId, date)) await setHabitCount(db, userId, task.id, date, task.target);
}

export interface PaymentWidgetData {
  banks: { id: string; label: string }[];
  /** The bank chosen when the box opens: your default, or else the one used last. */
  accountId: string | null;
  favourites: Favourite[];
}

const FAVOURITE_DAYS = 90;

export async function paymentWidget(db: PrismaClient, userId: string, now = new Date()): Promise<PaymentWidgetData> {
  const [options, rows] = await Promise.all([
    getQuickPayOptions(db, userId),
    // Only entries typed in Quick Entry or a widget, not imported statements.
    db.transaction.findMany({
      where: { userId, quickPay: true, deletedAt: null, type: "EXPENSE", accountId: { not: null }, dedupeKey: { startsWith: "quick-pay:" }, occurredAt: { gte: new Date(now.getTime() - FAVOURITE_DAYS * 86_400_000) } },
      orderBy: { occurredAt: "desc" },
      take: 1000,
      select: { description: true, amount: true, accountId: true, categoryId: true },
    }),
  ]);
  const past = rows.map((r) => ({ reason: r.description ?? "", amountPaise: toPaise(r.amount.toString()), accountId: r.accountId!, categoryId: r.categoryId }));
  const has = (id: string | null | undefined) => options.banks.some((b) => b.id === id);
  const usual = options.settings.fields.defaults.bankId;
  return {
    banks: options.banks.map(({ id, label }) => ({ id, label })),
    accountId: has(usual) ? usual : (past.find((p) => has(p.accountId))?.accountId ?? options.banks[0]?.id ?? null),
    favourites: favouritesOf(past, options),
  };
}

export interface FoodWidgetData {
  /** What was eaten lately at each meal, to pick from. */
  recent: Record<Meal, string[]>;
  /** Your word for a meal not eaten (Settings › Food). */
  nilLabel: string;
}

export async function foodWidget(db: PrismaClient, userId: string): Promise<FoodWidgetData> {
  const [lists, settings] = await Promise.all([Promise.all(MEALS.map((meal) => listRecentFood(db, userId, meal, 20))), getSettings(db, userId)]);
  const recent = Object.fromEntries(MEALS.map((meal, i) => [meal, uniqueNotes(lists[i]!.map((e) => e.notes).filter((n) => !isNilNotes(n)))])) as Record<Meal, string[]>;
  return { recent, nilLabel: settings.foodTrack.nilLabel };
}

/** The accounts chosen in Settings › Widgets, or those of Monthly Due. */
export async function balanceWidget(db: PrismaClient, userId: string) {
  const { accountIds } = (await getSettings(db, userId)).balanceWidget;
  const chosen = accountIds.length ? await getChosenBalances(db, userId, accountIds) : null;
  return chosen?.rows.length ? chosen : getUpdateBalances(db, userId);
}

export interface SavingsWidgetData {
  /** Saved for every goal still open or completed. */
  totalPaise: number;
  leftPaise: number | null;
  rows: { name: string; amountPaise: number }[];
}
export async function savingsWidget(db: PrismaClient, userId: string, now = new Date()): Promise<SavingsWidgetData> {
  const [data, settings] = await Promise.all([loadSavings(db, userId), getSettings(db, userId)]);
  const added = goalContributions(data.goals, data.entries, data.txs, settings.savings.rules);
  const goals = data.goals.filter((g) => g.status !== "ARCHIVED").map((g) => ({ name: g.name, ...goalSummary(g, added.get(g.id) ?? [], istDateOf(now)) }));
  const { left, goals: each, show } = settings.savingsWidget;
  return {
    totalPaise: goals.reduce((t, g) => t + g.savedPaise, 0),
    leftPaise: left ? goals.reduce((t, g) => t + g.remainingPaise, 0) : null,
    rows: each ? goals.map((g) => ({ name: g.name, amountPaise: show === "left" ? g.remainingPaise : g.savedPaise })) : [],
  };
}

export interface SleepWidgetData {
  last: { name: string; at: string } | null;
  /** Where the timer counts from and the words before it, or null when there is nothing to time. */
  since: string | null;
  sinceLabel: string | null;
  buttons: { id: string; name: string }[];
  /** Whether a button asks for a second tap. */
  confirm: boolean;
}

export async function sleepWidget(db: PrismaClient, userId: string, now = new Date()): Promise<SleepWidgetData> {
  const { sleepTrack: saved, sleepWidget: widget } = await getSettings(db, userId);
  const sleepTrack = withFour(saved);
  const { last, since, sinceLabel, next } = await getSleepNowState(db, userId, sleepTrack, now);
  return { last: last && { name: last.name, at: last.at }, since, sinceLabel, buttons: sleepButtons(widget, sleepTrack.actions, next), confirm: widget.confirm };
}
