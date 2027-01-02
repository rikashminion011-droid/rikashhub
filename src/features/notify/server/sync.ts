import type { PrismaClient } from "@/generated/prisma/client";
import { GOAL_TYPE_LABEL } from "@/features/hub/model";
import { listItems, ofKind } from "@/features/hub/server/service";
import { formatDay, plusDays } from "@/features/life/dates";
import { emiPlan } from "@/features/quick-pay/emi";
import { istDateOf, istInstant } from "@/features/quick-pay/datetime";
import { listSchedule } from "@/features/schedule/server/service";
import { nextOccurrence, timeText } from "@/features/schedule/model";
import { getDebtSummary } from "@/features/debt/server/service";
import { DEBT_REMAINING, debtReminderTitle } from "@/features/reminders/model";
import { listTasks } from "@/features/todo/server/service";
import { formatINR } from "@/lib/finance";
import type { NotifySettings } from "../model";

/** The reminders My Hub makes by itself (see MADE_SOURCES): unfinished and coming tasks, the day before a schedule entry, EMIs and goals. */
export interface Made {
  source: string;
  /** The record it is about; null where there is only one of its kind. */
  id: string | null;
  title: string;
  description: string;
  dueAt: Date;
}

const names = (list: readonly { title: string }[]) => list.slice(0, 5).map((t) => t.title).join(", ") + (list.length > 5 ? ` and ${list.length - 5} more` : "");
const tasks = (n: number) => `${n} task${n === 1 ? "" : "s"}`;

export async function wanted(db: PrismaClient, userId: string, s: NotifySettings, now: Date): Promise<Made[]> {
  const today = istDateOf(now);
  const tomorrow = plusDays(today, 1);
  const [todos, events, items] = await Promise.all([listTasks(db, userId, today, tomorrow), listSchedule(db, userId), listItems(db, userId, "emi", "goal")]);
  const out: Made[] = [];

  const open = todos.filter((t) => !t.done);
  const left = open.filter((t) => t.date <= today);
  if (s.todo.on && s.todo.eveningOn && left.length) out.push({ source: "todo-evening", id: null, title: `${tasks(left.length)} not done today. Move to another day?`, description: names(left), dueAt: istInstant(today, s.todo.evening) });
  if (s.todo.on && s.todo.morningOn) {
    const day = now < istInstant(today, s.todo.morning) ? today : tomorrow;
    // Today's stays as it was until tomorrow's has something to say.
    const list = open.filter((t) => t.date === day);
    const at = list.length ? day : today;
    const shown = list.length ? list : open.filter((t) => t.date === today);
    if (shown.length) out.push({ source: "todo-morning", id: null, title: `${tasks(shown.length)} for ${formatDay(at, false)}`, description: names(shown), dueAt: istInstant(at, s.todo.morning) });
  }

  if (s.schedule.on && s.schedule.dayBefore)
    for (const e of events) {
      if (e.repeat === "DAILY") continue;
      const day = nextOccurrence(e, tomorrow);
      if (day) out.push({ source: "schedule-day", id: e.id, title: `Tomorrow: ${e.title}`, description: `${formatDay(day)}, ${timeText(e)}`, dueAt: istInstant(plusDays(day, -1), s.schedule.time) });
    }

  if (s.emi.on)
    for (const e of ofKind(items, "emi")) {
      const plan = emiPlan(e.data);
      const next = plan.months.find((m) => !m.paid && m.date >= today);
      if (next) out.push({ source: "emi", id: e.id, title: `${e.data.name}: EMI ${next.number} of ${e.data.months}`, description: `${formatINR(next.totalPaise)} on ${formatDay(next.date)}`, dueAt: istInstant(plusDays(next.date, -s.emi.daysBefore), s.emi.time) });
    }

  if (s.milestones.on)
    for (const g of ofKind(items, "goal")) {
      const { by, completedAt, name, type, steps } = g.data;
      if (!by || completedAt || by < today) continue;
      const undone = steps.filter((x) => !x.done).length;
      out.push({ source: "milestone", id: g.id, title: `Finish by ${formatDay(by, false)}: ${name}`, description: `${GOAL_TYPE_LABEL[type]}${undone ? `, ${undone} step${undone === 1 ? "" : "s"} left` : ""}`, dueAt: istInstant(plusDays(by, -s.milestones.daysBefore), s.milestones.time) });
    }
  return out;
}

const SYNCED = ["todo-evening", "todo-morning", "schedule-day", "emi", "milestone"];
const last = new Map<string, number>();
const EVERY_MS = 60_000;

/**
 * Brings those reminders in step with the records. One that was shown or answered stays so until its moment changes; one with
 * nothing left to say is taken away. Runs at most once a minute for a user, unless `force`.
 */
export async function syncMade(db: PrismaClient, userId: string, s: NotifySettings, force = false, now = new Date()): Promise<void> {
  if (!force && now.getTime() - (last.get(userId) ?? 0) < EVERY_MS) return;
  last.set(userId, now.getTime());
  const [want, have] = await Promise.all([wanted(db, userId, s, now), db.userReminder.findMany({ where: { userId, deletedAt: null, sourceType: { in: SYNCED } } })]);
  const key = (source: string | null, id: string | null) => `${source}|${id ?? ""}`;
  const kept = new Set<string>();
  for (const w of want) {
    const old = have.find((h) => key(h.sourceType, h.sourceId) === key(w.source, w.id) && !kept.has(h.id));
    const data = { title: w.title.slice(0, 200), description: w.description, remindMe: true, repeat: "NONE" };
    if (!old) {
      await db.userReminder.create({ data: { userId, sourceType: w.source, sourceId: w.id, dueAt: w.dueAt, ...data } });
      continue;
    }
    kept.add(old.id);
    const moved = old.dueAt.getTime() !== w.dueAt.getTime();
    if (!moved && old.title === data.title && old.description === data.description) continue;
    await db.userReminder.update({ where: { id: old.id }, data: { ...data, ...(moved ? { dueAt: w.dueAt, status: "ACTIVE", snoozedUntil: null, notifiedAt: null, dismissedAt: null, completedAt: null } : {}) } });
  }
  const gone = have.filter((h) => !kept.has(h.id)).map((h) => h.id);
  await syncDebts(db, userId);
  if (gone.length) await db.userReminder.updateMany({ where: { id: { in: gone } }, data: { deletedAt: now } });
}

/** Debt reminders for "the full remaining amount" say what remains today. */
async function syncDebts(db: PrismaClient, userId: string): Promise<void> {
  const rows = await db.userReminder.findMany({ where: { userId, deletedAt: null, status: "ACTIVE", sourceType: { in: ["debt", "debt-quiet"] }, description: DEBT_REMAINING }, select: { id: true, title: true, sourceId: true } });
  if (!rows.length) return;
  const people = (await getDebtSummary(db, userId)).rows;
  for (const r of rows) {
    const p = people.find((x) => x.partyId === r.sourceId);
    const title = p ? debtReminderTitle(p.name, p.remainingPaise).slice(0, 200) : null;
    if (title && title !== r.title) await db.userReminder.update({ where: { id: r.id }, data: { title } });
  }
}

/** Something good just happened: a goal was reached or completed. It reaches the phone and the page at once. */
export async function announce(db: PrismaClient, userId: string, source: "savings" | "milestone-done", id: string, title: string, description: string, now = new Date()): Promise<void> {
  const old = await db.userReminder.findFirst({ where: { userId, sourceType: source, sourceId: id, deletedAt: null }, select: { id: true } });
  // Said once for each goal.
  if (!old) await db.userReminder.create({ data: { userId, sourceType: source, sourceId: id, title: title.slice(0, 200), description, dueAt: now, remindMe: true } });
}
/** The goal is open again, so reaching it once more is news. */
export async function unannounce(db: PrismaClient, userId: string, source: "savings" | "milestone-done", id: string, now = new Date()): Promise<void> {
  await db.userReminder.updateMany({ where: { userId, sourceType: source, sourceId: id, deletedAt: null }, data: { deletedAt: now } });
}
