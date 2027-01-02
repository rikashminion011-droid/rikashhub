import { withFour } from "@/features/sleep/tracking";
import { z } from "zod";
import type { PrismaClient } from "@/generated/prisma/client";
import { loadOverview } from "@/features/dashboard/overview";
import { loadHabits } from "@/features/habits/server/service";
import { getDueOverview } from "@/features/monthly-due/server/service";
import { istDateOf, istTimeOf, rangeToInstants } from "@/features/quick-pay/datetime";
import { getSettings } from "@/features/quick-pay/server/prefs";
import { listReminders } from "@/features/reminders/server/service";
import { goalContributions, goalSummary } from "@/features/savings/model";
import { loadSavings } from "@/features/savings/server/service";
import { sleepHistory, summarize as sleepSummary } from "@/features/sleep/server/history";
import { listTasks } from "@/features/todo/server/service";
import { toPaise } from "@/lib/finance";

/**
 * The assistant's lookups, shared by the free built-in assistant and the Claude version. Each reads only the signed-in
 * user's own records (the user id comes from the server) and changes nothing. Amounts are in rupees.
 */

const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD");
const range = { from: DATE.describe("First day, YYYY-MM-DD (India time)"), to: DATE.describe("Last day, YYYY-MM-DD (India time)") };
const rupees = (paise: number) => Math.round(paise) / 100;
const MAX_ROWS = 500;
const ordered = (from: string, to: string) => (from <= to ? { from, to } : { from: to, to: from });

export const SCHEMAS = {
  moneyOverview: z.object(range),
  findTransactions: z.object({
      ...range,
      type: z.enum(["debit", "credit", "any"]).default("any").describe("debit = money spent, credit = money received"),
      category: z.string().max(80).optional().describe("Part of a category name, e.g. Food"),
      bank: z.string().max(80).optional().describe("Part of a bank or account name, e.g. Canara"),
      text: z.string().max(100).optional(),
      minRupees: z.number().nonnegative().optional(),
      maxRupees: z.number().nonnegative().optional(),
      limit: z.number().int().min(1).max(MAX_ROWS).default(100),
    }),
  duesAndDebt: z.object(range),
  foodSpending: z.object(range),
  shoppingRecords: z.object(range),
  sleepNights: z.object(range),
  creditCards: z.object(range),
  savingsGoals: z.object({}),
  tasksRemindersHabits: z.object(range),
};

export type Lookups = ReturnType<typeof lookups>;

export function lookups(db: PrismaClient, userId: string, today: string) {
  return {
    moneyOverview: async ({ from, to }: z.input<typeof SCHEMAS.moneyOverview>) => {
        const o = await loadOverview(db, userId, ordered(from, to), today);
        const share = (s: { label: string; paise: number; share: number; previousPaise: number | null; count: number }) => ({ name: s.label, rupees: rupees(s.paise), percent: s.share, previousPeriodRupees: s.previousPaise === null ? null : rupees(s.previousPaise), payments: s.count });
        return ({
          period: { from: o.from, to: o.to, days: o.days },
          moneyIn: rupees(o.inPaise),
          moneyOut: rupees(o.outPaise),
          leftOver: rupees(o.netPaise),
          keptPercentOfMoneyIn: o.savedRate,
          transactions: o.count,
          averageSpendPerDay: rupees(o.averageOutPerDayPaise),
          previousPeriod: o.previous && { from: o.previous.from, to: o.previous.to, moneyIn: rupees(o.previous.inPaise), moneyOut: rupees(o.previous.outPaise) },
          byCategory: o.categories.map(share),
          byBank: o.banks.map(share),
          lastSixMonths: o.months.map((m) => ({ month: m.month, moneyIn: rupees(m.inPaise), moneyOut: rupees(m.outPaise) })),
          byWeekday: o.weekdays.map((w) => ({ day: w.label, rupees: rupees(w.paise) })),
          biggestDay: o.biggestDay && { date: o.biggestDay.day, rupees: rupees(o.biggestDay.paise) },
          biggestExpenses: o.top.map((t) => ({ date: t.day, what: t.title, category: t.category, rupees: rupees(t.paise) })),
        });
    },
    findTransactions: async (input: z.input<typeof SCHEMAS.findTransactions>) => {
        const q = SCHEMAS.findTransactions.parse(input);
        const r = ordered(q.from, q.to);
        const types = q.type === "debit" ? (["EXPENSE"] as const) : q.type === "credit" ? (["INCOME"] as const) : (["EXPENSE", "INCOME"] as const);
        const contains = (s: string) => ({ contains: s, mode: "insensitive" as const });
        const bankMatch = q.bank ? { OR: [{ name: contains(q.bank) }, { parent: { is: { name: contains(q.bank) } } }] } : undefined;
        const where = {
          userId,
          quickPay: true,
          deletedAt: null,
          type: { in: [...types] },
          occurredAt: rangeToInstants(r.from, r.to),
          ...(q.category ? { category: { is: { name: contains(q.category) } } } : {}),
          ...(bankMatch ? { OR: [{ account: { is: bankMatch } }, { toAccount: { is: bankMatch } }] } : {}),
          ...(q.minRupees !== undefined || q.maxRupees !== undefined ? { amount: { ...(q.minRupees !== undefined ? { gte: q.minRupees } : {}), ...(q.maxRupees !== undefined ? { lte: q.maxRupees } : {}) } } : {}),
          ...(q.text ? { AND: [{ OR: [{ description: contains(q.text) }, { details: contains(q.text) }, { category: { is: { name: contains(q.text) } } }] }] } : {}),
        };
        const [rows, sums] = await Promise.all([
          db.transaction.findMany({
            where,
            orderBy: { occurredAt: "desc" },
            take: q.limit,
            select: { type: true, amount: true, occurredAt: true, description: true, details: true, category: { select: { name: true } }, account: { select: { name: true, parent: { select: { name: true } } } }, toAccount: { select: { name: true, parent: { select: { name: true } } } } },
          }),
          db.transaction.groupBy({ by: ["type"], where, _sum: { amount: true }, _count: { _all: true } }),
        ]);
        const bankOf = (a: { name: string; parent: { name: string } | null } | null) => (a ? (a.parent ? `${a.parent.name} · ${a.name}` : a.name) : null);
        const sum = (t: string) => sums.find((s) => s.type === t);
        return ({
          matches: sums.reduce((n, s) => n + s._count._all, 0),
          totalDebits: rupees(toPaise(String(sum("EXPENSE")?._sum.amount ?? 0))),
          totalCredits: rupees(toPaise(String(sum("INCOME")?._sum.amount ?? 0))),
          shown: rows.length,
          rows: rows.map((t) => ({
            date: t.occurredAt ? istDateOf(t.occurredAt) : null,
            time: t.occurredAt ? istTimeOf(t.occurredAt) : null,
            type: t.type === "INCOME" ? "credit" : "debit",
            rupees: rupees(toPaise(t.amount.toString())),
            category: t.category?.name ?? null,
            bank: bankOf(t.type === "INCOME" ? t.toAccount : t.account),
            reason: t.description,
            details: t.details,
          })),
        });
    },
    duesAndDebt: async ({ from, to }: z.input<typeof SCHEMAS.duesAndDebt>) => {
        const o = await getDueOverview(db, userId, ordered(from, to));
        return ({
          myDue: rupees(o.myDuePaise),
          parts: { food: rupees(o.food.totalPaise), hdfcStatement: rupees(o.hdfc.totalPaise), shopping: rupees(o.shopping.totalPaise), otherExpenses: rupees(o.expenses.totalPaise) },
          monthlyBills: rupees(o.bills.totalPaise),
          debt: { total: rupees(o.debt.totalPaise), paid: rupees(o.debt.paidPaise), remaining: rupees(o.debt.remainingPaise), people: o.debt.people.map((p) => ({ name: p.name, owes: rupees(p.totalDebtPaise), paid: rupees(p.paidPaise), remaining: rupees(p.remainingPaise) })) },
          bankBalances: o.updateBalance.rows.map((b) => ({ bank: b.main && b.main !== b.name ? `${b.main} · ${b.name}` : b.name, rupees: rupees(b.amountPaise) })),
          bankBalancesTotal: rupees(o.updateBalance.totalPaise),
          myBalance: rupees(o.myBalancePaise),
          newBalance: rupees(o.newBalancePaise),
        });
    },
    foodSpending: async ({ from, to }: z.input<typeof SCHEMAS.foodSpending>) => {
        const r = ordered(from, to);
        const rows = await db.foodEntry.findMany({ where: { userId, deletedAt: null, occurredAt: rangeToInstants(r.from, r.to) }, orderBy: { occurredAt: "asc" }, select: { meal: true, amount: true, occurredAt: true, notes: true }, take: 2000 });
        const byMeal: Record<string, number> = {};
        const byDay: Record<string, number> = {};
        let total = 0;
        const list = rows.map((e) => {
          const p = toPaise(e.amount.toString());
          const d = istDateOf(e.occurredAt);
          total += p;
          byMeal[e.meal] = (byMeal[e.meal] ?? 0) + p;
          byDay[d] = (byDay[d] ?? 0) + p;
          return { date: d, meal: e.meal.toLowerCase(), rupees: rupees(p), notes: e.notes };
        });
        return ({ total: rupees(total), entries: rows.length, byMeal: Object.fromEntries(Object.entries(byMeal).map(([k, v]) => [k.toLowerCase(), rupees(v)])), byDay: Object.fromEntries(Object.entries(byDay).map(([k, v]) => [k, rupees(v)])), rows: list.slice(-MAX_ROWS) });
    },
    shoppingRecords: async ({ from, to }: z.input<typeof SCHEMAS.shoppingRecords>) => {
        const r = ordered(from, to);
        const rows = await db.shoppingPurchase.findMany({ where: { userId, deletedAt: null, platform: { deletedAt: null }, occurredAt: rangeToInstants(r.from, r.to) }, orderBy: { occurredAt: "desc" }, select: { amount: true, occurredAt: true, reason: true, platform: { select: { name: true } } }, take: MAX_ROWS });
        const byPlatform: Record<string, number> = {};
        for (const p of rows) byPlatform[p.platform.name] = (byPlatform[p.platform.name] ?? 0) + toPaise(p.amount.toString());
        return ({ purchases: rows.length, total: rupees(Object.values(byPlatform).reduce((s, v) => s + v, 0)), byPlatform: Object.fromEntries(Object.entries(byPlatform).map(([k, v]) => [k, rupees(v)])), rows: rows.map((p) => ({ date: istDateOf(p.occurredAt), platform: p.platform.name, rupees: rupees(toPaise(p.amount.toString())), reason: p.reason })) });
    },
    sleepNights: async ({ from, to }: z.input<typeof SCHEMAS.sleepNights>) => {
        const r = ordered(from, to);
        const settings = withFour((await getSettings(db, userId)).sleepTrack);
        const nights = await sleepHistory(db, userId, settings, r.from, r.to);
        const s = sleepSummary(nights);
        const t = (iso: string | null) => (iso ? istTimeOf(new Date(iso)) : null);
        return ({
          summary: { nights: s.nights, averageMinutes: s.averageMinutes, longestMinutes: s.longestMinutes, shortestMinutes: s.shortestMinutes, nightsOf7to8Hours: s.onTarget, usualBedtime: s.averageBedtime, usualWake: s.averageWake },
          nights: nights.slice(0, 120).map((n) => ({ morning: n.date, bed: t(n.bedAt), asleep: t(n.asleepAt), woke: t(n.wakeAt), up: t(n.upAt), asleepMinutes: n.asleepMinutes, inBedMinutes: n.inBedMinutes, wakeUps: n.awakenings, status: n.status, countedFromBedtime: n.estimated, quality: n.quality, mood: n.mood })),
        });
    },
    creditCards: async ({ from, to }: z.input<typeof SCHEMAS.creditCards>) => {
        const r = ordered(from, to);
        const bounds = rangeToInstants(r.from, r.to);
        // Read only: the portals as saved (the Credit Portal page adds the starter ones, not this lookup).
        const [portals, unbilled, statement] = await Promise.all([
          db.creditPortal.findMany({ where: { userId, deletedAt: null }, orderBy: [{ createdAt: "asc" }, { name: "asc" }], select: { id: true, name: true, totalCredit: true, usedCredit: true, cardInfoSaved: true } }),
          db.creditPortalEntry.groupBy({ by: ["portalId", "kind"], where: { userId, deletedAt: null, reconciledStatementId: null }, _sum: { amount: true }, _count: { _all: true } }),
          db.creditStatementEntry.groupBy({ by: ["portalId"], where: { userId, deletedAt: null, occurredAt: bounds }, _sum: { debit: true, credit: true }, _count: { _all: true } }),
        ]);
        const p = (d: { toString(): string } | null | undefined) => toPaise(String(d ?? 0));
        const cards = portals.map((c) => {
          const total = p(c.totalCredit);
          const used = p(c.usedCredit);
          const out = unbilled.find((u) => u.portalId === c.id && u.kind !== "CREDIT");
          const back = unbilled.find((u) => u.portalId === c.id && u.kind === "CREDIT");
          const st = statement.find((s) => s.portalId === c.id);
          return {
            card: c.name,
            limit: c.cardInfoSaved ? rupees(total) : null,
            used: c.cardInfoSaved ? rupees(used) : null,
            available: c.cardInfoSaved ? rupees(total - used) : null,
            usedPercent: c.cardInfoSaved && total > 0 ? Math.round((used / total) * 100) : null,
            unbilled: rupees(p(out?._sum.amount) - p(back?._sum.amount)),
            unbilledEntries: (out?._count._all ?? 0) + (back?._count._all ?? 0),
            statementDebits: rupees(p(st?._sum.debit)),
            statementCredits: rupees(p(st?._sum.credit)),
            statementLines: st?._count._all ?? 0,
          };
        });
        const sum = (k: "unbilled" | "statementDebits" | "statementCredits") => Math.round(cards.reduce((s, c) => s + c[k] * 100, 0)) / 100;
        return { period: r, cards, totals: { unbilled: sum("unbilled"), statementDebits: sum("statementDebits"), statementCredits: sum("statementCredits") } };
    },
    savingsGoals: async () => {
        const [settings, data] = await Promise.all([getSettings(db, userId), loadSavings(db, userId)]);
        const contributions = goalContributions(data.goals, data.entries, data.txs, settings.savings.rules);
        return (data.goals.map((g) => {
          const s = goalSummary(g, contributions.get(g.id) ?? [], today);
          return { goal: g.name, status: g.status, target: rupees(g.targetPaise), saved: rupees(s.savedPaise), remaining: rupees(s.remainingPaise), percent: s.percent, targetDate: g.targetDate, daysLeft: s.daysLeft, neededPerMonth: s.monthlyNeededPaise === null ? null : rupees(s.monthlyNeededPaise) };
        }));
    },
    tasksRemindersHabits: async ({ from, to }: z.input<typeof SCHEMAS.tasksRemindersHabits>) => {
        const r = ordered(from, to);
        const [tasks, reminders, habits] = await Promise.all([listTasks(db, userId, r.from, r.to), listReminders(db, userId), loadHabits(db, userId)]);
        return ({
          tasks: tasks.slice(0, MAX_ROWS).map((t) => ({ date: t.date, title: t.title, priority: t.priority, done: t.done, dueTime: t.dueTime })),
          reminders: reminders.slice(0, 200).map((m) => ({ title: m.title, due: `${istDateOf(new Date(m.dueAt))} ${istTimeOf(new Date(m.dueAt))}`, repeat: m.repeat, status: m.status })),
          habits: habits.habits.map((h) => ({ name: h.name, frequency: h.frequency, target: h.target, status: h.status })),
        });
    },
  };
}
