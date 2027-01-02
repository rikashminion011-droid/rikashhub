import type { PrismaClient } from "@/generated/prisma/client";
import { addUp } from "@/features/calories/model";
import { listEntries } from "@/features/calories/server/service";
import { periodKey, scheduledOn } from "@/features/habits/model";
import { loadHabits } from "@/features/habits/server/service";
import { dbDate, datesBetween, isoDate } from "@/features/life/dates";
import { listActivities } from "@/features/planner/server/service";
import { istDateOf, istTimeOf, rangeToInstants } from "@/features/quick-pay/datetime";
import type { QuickPaySettingsData } from "@/features/quick-pay/settings-model";
import { listReminders, rollMissedRepeats } from "@/features/reminders/server/service";
import { KIND_LABEL, eventsOn } from "@/features/schedule/model";
import { listSchedule } from "@/features/schedule/server/service";
import { loadTracking } from "@/features/sleep/server/tracking";
import { nightsFrom, withFour } from "@/features/sleep/tracking";
import { listTasks } from "@/features/todo/server/service";
import { formatINR } from "@/lib/finance/money";
import { toPaise } from "@/lib/finance/money";
import { SOURCE_HREF, type CalendarItem, type CalendarSource } from "../model";

const FOOD_MEAL_LABEL: Record<string, string> = { TIFFIN: "Tiffin", LUNCH: "Lunch", DINNER: "Dinner" };

/**
 * Everything with a date between `from` and `to`, from the sources asked for. Each source is read on its own: one that
 * cannot be read (a table not set up yet) is skipped and reported, so the calendar still opens.
 */
export async function loadCalendar(db: PrismaClient, userId: string, from: string, to: string, sources: readonly CalendarSource[], settings: QuickPaySettingsData): Promise<{ items: CalendarItem[]; failed: CalendarSource[] }> {
  const items: CalendarItem[] = [];
  const failed: CalendarSource[] = [];
  const inRange = (d: string) => d >= from && d <= to;
  const read: Record<CalendarSource, () => Promise<void>> = {
    schedule: async () => {
      const events = await listSchedule(db, userId);
      for (const d of datesBetween(from, to))
        for (const e of eventsOn(events, d)) items.push({ id: `sched-${e.id}-${d}`, source: "schedule", date: d, time: e.startTime, title: e.title, detail: e.notes ? `${KIND_LABEL[e.kind]} · ${e.notes}` : KIND_LABEL[e.kind], done: false, href: `${SOURCE_HREF.schedule}?date=${d}` });
    },
    reminders: async () => {
      await rollMissedRepeats(db, userId);
      for (const r of await listReminders(db, userId)) {
        const at = new Date(r.snoozedUntil ?? r.dueAt);
        const d = istDateOf(at);
        if (inRange(d)) items.push({ id: `rem-${r.id}`, source: "reminders", date: d, time: istTimeOf(at), title: r.title, detail: r.description, done: r.status === "COMPLETED", href: SOURCE_HREF.reminders });
      }
    },
    todo: async () => {
      for (const t of await listTasks(db, userId, from, to, false)) items.push({ id: `todo-${t.id}`, source: "todo", date: t.date, time: t.dueTime, title: t.title, detail: t.description, done: t.done, href: SOURCE_HREF.todo });
    },
    planner: async () => {
      for (const a of await listActivities(db, userId, from, to)) items.push({ id: `plan-${a.id}`, source: "planner", date: a.date, time: a.startTime, title: a.title, detail: a.startTime ? `until ${a.endTime}${a.location ? ` · ${a.location}` : ""}` : a.location, done: a.status === "DONE", href: `${SOURCE_HREF.planner}?date=${a.date}` });
    },
    habits: async () => {
      const { habits, checks } = await loadHabits(db, userId);
      for (const h of habits.filter((x) => x.status === "ACTIVE" && x.frequency !== "WEEKLY" && x.frequency !== "MONTHLY" && x.frequency !== "YEARLY")) {
        for (const d of datesBetween(from, to)) {
          if (!scheduledOn(h, d)) continue;
          const n = checks[h.id]?.[periodKey(h.frequency, d)] ?? 0;
          items.push({ id: `habit-${h.id}-${d}`, source: "habits", date: d, time: h.reminderTime, title: h.name, detail: h.target > 1 ? `${n} of ${h.target}` : null, done: n >= h.target, href: SOURCE_HREF.habits });
        }
      }
    },
    bills: async () => {
      const dues = await db.monthlyDue.findMany({ where: { userId, deletedAt: null, dueDate: { gte: dbDate(from), lte: dbDate(to) } }, select: { id: true, name: true, amount: true, paidAmount: true, dueDate: true, status: true } });
      for (const b of dues) items.push({ id: `bill-${b.id}`, source: "bills", date: isoDate(b.dueDate), time: null, title: b.name, detail: formatINR(toPaise(String(b.amount))), done: b.status === "PAID", href: SOURCE_HREF.bills });
    },
    savings: async () => {
      const goals = await db.savingsGoal.findMany({ where: { userId, deletedAt: null, targetDate: { gte: dbDate(from), lte: dbDate(to) } }, select: { id: true, name: true, target: true, targetDate: true, status: true } });
      for (const g of goals) items.push({ id: `goal-${g.id}`, source: "savings", date: isoDate(g.targetDate!), time: null, title: `${g.name} target`, detail: formatINR(toPaise(String(g.target))), done: g.status === "COMPLETED", href: SOURCE_HREF.savings });
    },
    transactions: async () => {
      const rows = await db.transaction.findMany({
        where: { userId, deletedAt: null, date: { gte: dbDate(from), lte: dbDate(to) } },
        select: { id: true, type: true, amount: true, date: true, occurredAt: true, description: true, category: { select: { name: true } } },
        orderBy: [{ occurredAt: "asc" }],
        take: 3000,
      });
      for (const t of rows) {
        const incoming = t.type === "INCOME" || t.type === "SAVINGS_WITHDRAWAL";
        const amount = formatINR(toPaise(String(t.amount)));
        items.push({
          id: `tx-${t.id}`,
          source: "transactions",
          date: t.occurredAt ? istDateOf(t.occurredAt) : isoDate(t.date),
          time: t.occurredAt ? istTimeOf(t.occurredAt) : null,
          title: `${incoming ? "+" : "−"}${amount} ${t.description?.trim() || t.category?.name || (incoming ? "Money in" : "Money out")}`,
          detail: t.category?.name ?? null,
          done: true,
          href: SOURCE_HREF.transactions,
        });
      }
    },
    food: async () => {
      const rows = await db.foodEntry.findMany({ where: { userId, deletedAt: null, occurredAt: rangeToInstants(from, to) }, select: { id: true, meal: true, notes: true, amount: true, occurredAt: true } });
      for (const f of rows) items.push({ id: `food-${f.id}`, source: "food", date: istDateOf(f.occurredAt), time: istTimeOf(f.occurredAt), title: `${FOOD_MEAL_LABEL[f.meal] ?? f.meal}: ${f.notes}`, detail: formatINR(toPaise(String(f.amount))), done: true, href: SOURCE_HREF.food });
    },
    calories: async () => {
      const entries = await listEntries(db, userId, from, to);
      const target = settings.calories.targets.calories;
      for (const d of [...new Set(entries.map((e) => e.date))]) {
        const kcal = Math.round(addUp(entries.filter((e) => e.date === d)).calories);
        items.push({ id: `kcal-${d}`, source: "calories", date: d, time: null, title: `${kcal} kcal`, detail: target ? `target ${target}` : null, done: true, href: `${SOURCE_HREF.calories}?date=${d}` });
      }
    },
    sleep: async () => {
      const days = Math.min(400, Math.max(2, Math.ceil((Date.now() - new Date(`${from}T00:00:00Z`).getTime()) / 86_400_000) + 2));
      const { events } = await loadTracking(db, userId, days);
      for (const n of nightsFrom(events, withFour(settings.sleepTrack))) {
        if (!inRange(n.date) || n.open) continue;
        const h = Math.floor(n.asleepMinutes / 60);
        items.push({ id: `sleep-${n.date}`, source: "sleep", date: n.date, time: n.wakeAt ? istTimeOf(new Date(n.wakeAt)) : null, title: `Slept ${h}h ${n.asleepMinutes % 60}m`, detail: n.awakenings ? `${n.awakenings} wake-ups` : null, done: true, href: SOURCE_HREF.sleep });
      }
      // Nights from the older Sleep Tracker buttons, when no actions were pressed that night.
      const sessions = await db.sleepSession.findMany({ where: { userId, deletedAt: null, endedAt: rangeToInstants(from, to) }, select: { id: true, endedAt: true, durationMinutes: true } });
      for (const s of sessions) {
        const d = istDateOf(s.endedAt!);
        if (items.some((i) => i.source === "sleep" && i.date === d)) continue;
        const m = s.durationMinutes ?? 0;
        items.push({ id: `sleeps-${s.id}`, source: "sleep", date: d, time: istTimeOf(s.endedAt!), title: `Slept ${Math.floor(m / 60)}h ${m % 60}m`, detail: null, done: true, href: SOURCE_HREF.sleep });
      }
    },
  };
  for (const s of sources) {
    try {
      await read[s]();
    } catch (error) {
      console.error(`[calendar] ${s} could not be read`, error);
      failed.push(s);
    }
  }
  return { items, failed };
}
