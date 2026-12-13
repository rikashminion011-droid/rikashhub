import type { PrismaClient } from "@/generated/prisma/client";
import { istDateOf, istInstant } from "@/features/quick-pay/datetime";
import { toPaise } from "@/lib/finance";

/**
 * The Dashboard's money overview for the chosen period: money in, money out and what was left, against the period just
 * before it; where the money went (categories) and what it was paid from (banks); the last six months; the weekday pattern;
 * and the biggest expenses. Worked out from the same Quick Pay records as Transaction History.
 */

export interface OverviewRow {
  id: string;
  type: string;
  paise: number;
  /** India date of the payment. */
  day: string;
  categoryId: string | null;
  category: string | null;
  bank: string | null;
  /** The Reason typed for the payment. */
  reason?: string | null;
  title: string;
}

export interface Share {
  key: string;
  label: string;
  paise: number;
  /** Percent of the period's spending. */
  share: number;
  /** The same thing in the period before, when there is one to compare with. */
  previousPaise: number | null;
  count: number;
  href?: string;
}

export interface MoneyOverview {
  from: string;
  to: string;
  days: number;
  inPaise: number;
  outPaise: number;
  netPaise: number;
  /** Net ÷ money in, as a percent; null when nothing came in. */
  savedRate: number | null;
  count: number;
  averageOutPerDayPaise: number;
  /** The period just before, of the same length (null for All time). */
  previous: { from: string; to: string; inPaise: number; outPaise: number } | null;
  categories: Share[];
  banks: Share[];
  months: { month: string; inPaise: number; outPaise: number }[];
  weekdays: { label: string; paise: number }[];
  biggestDay: { day: string; paise: number } | null;
  top: { id: string; title: string; category: string | null; day: string; paise: number }[];
  /** The period's payments out, for the spending chart. */
  spent: { day: string; paise: number; categoryId: string | null; category: string | null; reason: string | null; bank: string | null }[];
}

const DAY_MS = 86_400_000;
const plus = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
const between = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);
const shiftMonth = (month: string, by: number) => {
  const d = new Date(`${month}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + by);
  return d.toISOString().slice(0, 7);
};
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
/** Categories beyond this many are added together as "Everything else". */
export const MAX_SHARES = 8;

function shares(rows: OverviewRow[], previous: OverviewRow[] | null, keyOf: (r: OverviewRow) => string | null, labelOf: (r: OverviewRow) => string, total: number, hrefOf?: (key: string) => string | undefined): Share[] {
  const map = new Map<string, Share>();
  for (const r of rows) {
    const key = keyOf(r) ?? "none";
    const s = map.get(key) ?? { key, label: labelOf(r), paise: 0, share: 0, previousPaise: previous ? 0 : null, count: 0, href: key === "none" ? undefined : hrefOf?.(key) };
    s.paise += r.paise;
    s.count++;
    map.set(key, s);
  }
  if (previous) for (const r of previous) {
    const s = map.get(keyOf(r) ?? "none");
    if (s) s.previousPaise = (s.previousPaise ?? 0) + r.paise;
  }
  const list = [...map.values()].sort((a, b) => b.paise - a.paise);
  for (const s of list) s.share = total > 0 ? Math.round((s.paise / total) * 1000) / 10 : 0;
  if (list.length <= MAX_SHARES) return list;
  const rest = list.slice(MAX_SHARES - 1);
  const other: Share = {
    key: "other",
    label: `Everything else (${rest.length})`,
    paise: rest.reduce((s, x) => s + x.paise, 0),
    share: 0,
    previousPaise: previous ? rest.reduce((s, x) => s + (x.previousPaise ?? 0), 0) : null,
    count: rest.reduce((s, x) => s + x.count, 0),
  };
  other.share = total > 0 ? Math.round((other.paise / total) * 1000) / 10 : 0;
  return [...list.slice(0, MAX_SHARES - 1), other];
}

/** Everything on the overview, from the rows (pure, so it can be tested). An empty `from` means All time. */
export function buildOverview(rows: readonly OverviewRow[], range: { from: string; to: string }, today: string): MoneyOverview {
  const earliest = rows.reduce<string | null>((m, r) => (m === null || r.day < m ? r.day : m), null);
  const from = range.from || earliest || today;
  const to = range.to && range.to < today ? range.to : today;
  const days = Math.max(1, between(from, to) + 1);
  const inRange = (r: OverviewRow, a: string, b: string) => r.day >= a && r.day <= b;
  const out = (r: OverviewRow) => r.type === "EXPENSE";
  const income = (r: OverviewRow) => r.type === "INCOME";

  const now = rows.filter((r) => inRange(r, from, range.to || to));
  const spent = now.filter(out);
  const inPaise = now.filter(income).reduce((s, r) => s + r.paise, 0);
  const outPaise = spent.reduce((s, r) => s + r.paise, 0);

  let previous: MoneyOverview["previous"] = null;
  let previousSpent: OverviewRow[] | null = null;
  if (range.from) {
    const length = between(range.from, range.to || to) + 1;
    const pFrom = plus(range.from, -length);
    const pTo = plus(range.from, -1);
    const before = rows.filter((r) => inRange(r, pFrom, pTo));
    previousSpent = before.filter(out);
    previous = { from: pFrom, to: pTo, inPaise: before.filter(income).reduce((s, r) => s + r.paise, 0), outPaise: previousSpent.reduce((s, r) => s + r.paise, 0) };
  }

  const lastMonth = to.slice(0, 7);
  const months = Array.from({ length: 6 }, (_, i) => shiftMonth(lastMonth, i - 5)).map((month) => {
    const mine = rows.filter((r) => r.day.startsWith(month));
    return { month, inPaise: mine.filter(income).reduce((s, r) => s + r.paise, 0), outPaise: mine.filter(out).reduce((s, r) => s + r.paise, 0) };
  });

  const weekdays = WEEKDAYS.map((label) => ({ label, paise: 0 }));
  const perDay = new Map<string, number>();
  for (const r of spent) {
    const w = (new Date(`${r.day}T00:00:00Z`).getUTCDay() + 6) % 7;
    weekdays[w]!.paise += r.paise;
    perDay.set(r.day, (perDay.get(r.day) ?? 0) + r.paise);
  }
  const biggest = [...perDay.entries()].sort((a, b) => b[1] - a[1])[0];
  const q = `from=${from}&to=${range.to || to}`;

  return {
    from,
    to: range.to || to,
    days,
    inPaise,
    outPaise,
    netPaise: inPaise - outPaise,
    savedRate: inPaise > 0 ? Math.round(((inPaise - outPaise) / inPaise) * 100) : null,
    count: now.filter((r) => out(r) || income(r)).length,
    averageOutPerDayPaise: Math.round(outPaise / days),
    previous,
    categories: shares(spent, previousSpent, (r) => r.categoryId, (r) => r.category ?? "No category", outPaise, (id) => `/quick-pay/transactions?cats=${id}&${q}`),
    banks: shares(spent, previousSpent, (r) => r.bank, (r) => r.bank ?? "Not chosen", outPaise),
    months,
    weekdays,
    biggestDay: biggest ? { day: biggest[0], paise: biggest[1] } : null,
    spent: spent.map((r) => ({ day: r.day, paise: r.paise, categoryId: r.categoryId, category: r.category, reason: r.reason?.trim() || null, bank: r.bank })),
    top: [...spent].sort((a, b) => b.paise - a.paise).slice(0, 5).map((r) => ({ id: r.id, title: r.title, category: r.category, day: r.day, paise: r.paise })),
  };
}

/** Reads the Quick Pay records the overview needs: the period, the one before it, and the last six months. */
export async function loadOverview(db: PrismaClient, userId: string, range: { from: string; to: string }, today: string): Promise<MoneyOverview> {
  const to = range.to && range.to < today ? range.to : today;
  const trendStart = `${shiftMonth(to.slice(0, 7), -5)}-01`;
  let start: string | null = trendStart;
  if (!range.from) start = null; // All time: everything
  else {
    const length = between(range.from, range.to || to) + 1;
    const pFrom = plus(range.from, -length);
    if (pFrom < start) start = pFrom;
  }
  const end = plus(range.to || to, 1);
  const rows = await db.transaction.findMany({
    where: { userId, quickPay: true, deletedAt: null, type: { in: ["EXPENSE", "INCOME"] }, occurredAt: { ...(start ? { gte: istInstant(start, "00:00") } : {}), lt: istInstant(end, "00:00") } },
    select: {
      id: true,
      type: true,
      amount: true,
      occurredAt: true,
      categoryId: true,
      description: true,
      details: true,
      category: { select: { name: true } },
      account: { select: { name: true, parent: { select: { name: true } } } },
      toAccount: { select: { name: true, parent: { select: { name: true } } } },
    },
    take: 50_000,
  });
  const bankOf = (a: { name: string; parent: { name: string } | null } | null) => (a ? (a.parent ? `${a.parent.name} · ${a.name}` : a.name) : null);
  return buildOverview(
    rows
      .filter((r) => r.occurredAt)
      .map((r) => ({
        id: r.id,
        type: r.type,
        paise: toPaise(r.amount.toString()),
        day: istDateOf(r.occurredAt!),
        categoryId: r.categoryId,
        category: r.category?.name ?? null,
        bank: bankOf(r.type === "INCOME" ? r.toAccount : r.account),
        reason: r.description,
        title: r.description?.trim() || r.details?.trim() || r.category?.name || "Payment",
      })),
    range,
    today,
  );
}
