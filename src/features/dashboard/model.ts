import { z } from "zod";
import { hdfcCycle } from "@/features/credit-portal/model";
import { monthBounds } from "@/features/quick-pay/datetime";
import { ALL_TIME_FROM, endOfMonth, shiftMonth } from "@/lib/date-range";

/**
 * The Dashboard's own settings (Settings > Dashboard): what "Monthly" means (the calendar month or the 15th to 15th statement
 * cycle), the period it opens on, and what the spending chart is grouped by to begin with.
 */
export const DASHBOARD_PERIODS = ["today", "week", "month"] as const;
export type DashboardPeriodKind = (typeof DASHBOARD_PERIODS)[number];
export const DASHBOARD_PERIOD_LABEL: Record<DashboardPeriodKind, string> = { today: "Today", week: "Weekly", month: "Monthly" };
export const MONTH_BASES = ["month", "statement"] as const;
export type MonthBasis = (typeof MONTH_BASES)[number];
export const MONTH_BASIS_LABEL: Record<MonthBasis, string> = { month: "Calendar month (1st to last day)", statement: "Statement cycle (15th to 15th)" };

/** What the one bar chart can show. */
export const CHART_VIEWS = ["category", "reason", "bank", "date", "weekday", "debt", "savings", "food"] as const;
export type ChartView = (typeof CHART_VIEWS)[number];
export const CHART_VIEW_LABEL: Record<ChartView, string> = {
  category: "By category",
  reason: "By reason",
  bank: "By bank",
  date: "Date-wise",
  weekday: "Weekday-wise",
  debt: "Debt per person",
  savings: "Savings per category",
  food: "Monthly food",
};

export const PALETTE = ["#7c3aed", "#0891b2", "#059669", "#d97706", "#dc2626", "#2563eb", "#db2777", "#65a30d", "#ea580c", "#0d9488", "#9333ea", "#64748b"];
export const IN_COLOR = "#059669";
export const OUT_COLOR = "#7c3aed";

/** The parts of the page, in their first order. */
export const DASHBOARD_PARTS = ["money", "banks", "spending", "bills", "focus", "months", "credit"] as const;
export type DashboardPart = (typeof DASHBOARD_PARTS)[number];
export const DASHBOARD_PART_LABEL: Record<DashboardPart, string> = { money: "Money in and out", banks: "Bank balances", spending: "Spending", bills: "Bills, debt and everyday", focus: "Focus", months: "Last six months", credit: "Credit utilization" };
export const DASHBOARD_TILES = ["food", "shopping", "debt", "myDue", "balance", "balanceOn"] as const;
export type DashboardTile = (typeof DASHBOARD_TILES)[number];
export const DASHBOARD_TILE_LABEL: Record<DashboardTile, string> = { food: "Food", shopping: "Shopping", debt: "Total debt", myDue: "My Due", balance: "Balance Amount", balanceOn: "Balance on the last due date" };
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const dashboardSchema = z.object({
  monthBasis: z.enum(MONTH_BASES).default("month"),
  period: z.enum(DASHBOARD_PERIODS).default("month"),
  chart: z.enum(CHART_VIEWS).default("category"),
  order: z.array(z.enum(DASHBOARD_PARTS)).max(20).default([...DASHBOARD_PARTS]),
  hidden: z.array(z.enum(DASHBOARD_PARTS)).max(20).default([]),
  hiddenTiles: z.array(z.enum(DASHBOARD_TILES)).max(20).default([]),
  charts: z
    .object({ money: z.enum(["ring", "bar"]), banks: z.enum(["ring", "bar", "list"]), spending: z.enum(["bars", "rows", "line"]), months: z.enum(["bars", "line"]) })
    .default({ money: "ring", banks: "ring", spending: "bars", months: "bars" }),
  inColor: hex.default(IN_COLOR),
  outColor: hex.default(OUT_COLOR),
  palette: z.array(hex).min(1).max(12).default([...PALETTE]),
});
export type DashboardSettings = z.infer<typeof dashboardSchema>;

/** Every part once, in the saved order; one added later comes last. */
export const dashboardParts = (s: Pick<DashboardSettings, "order">): DashboardPart[] => [...new Set([...s.order, ...DASHBOARD_PARTS])];

export interface DashboardPeriod {
  kind: DashboardPeriodKind | "all" | "custom";
  from: string;
  to: string;
  /** A day inside the period, which the ‹ › arrows move from (not used for All time or custom dates). */
  at: string;
  label: string;
}

const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const isDate = (v: string) => /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v);
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const utc = (d: string) => Date.parse(`${d}T00:00:00Z`);
export const plusDays = (d: string, n: number) => new Date(utc(d) + n * 86_400_000).toISOString().slice(0, 10);
const weekdayOf = (d: string) => new Date(utc(d)).getUTCDay();
export const shortDay = (d: string) => `${+d.slice(8, 10)} ${MONTH[+d.slice(5, 7) - 1]}`;
const fullDay = (d: string) => `${WEEKDAY[weekdayOf(d)]}, ${shortDay(d)} ${d.slice(0, 4)}`;

/** The statement cycle (15th of one month to the 15th of the next) that holds `date`. */
export function statementCycle(date: string) {
  // A cycle runs from the 15th to the 15th: from the 16th the next one has begun.
  return +date.slice(8, 10) > 15 ? hdfcCycle(`${shiftMonth(date.slice(0, 7), 1)}-01`) : hdfcCycle(date);
}

/** The period of one kind that holds the day `at`. */
export function periodOf(kind: DashboardPeriodKind, at: string, basis: MonthBasis): DashboardPeriod {
  if (kind === "today") return { kind, from: at, to: at, at, label: fullDay(at) };
  if (kind === "week") {
    const from = plusDays(at, -((weekdayOf(at) + 6) % 7));
    const to = plusDays(from, 6);
    return { kind, from, to, at, label: `${shortDay(from)} – ${shortDay(to)} ${to.slice(0, 4)}` };
  }
  if (basis === "statement") {
    const c = statementCycle(at);
    return { kind, ...c, at, label: `${shortDay(c.from)} – ${shortDay(c.to)} ${c.to.slice(0, 4)}` };
  }
  const b = monthBounds(at.slice(0, 7))!;
  return { kind, from: b.from, to: b.to, at, label: `${MONTH[+at.slice(5, 7) - 1]} ${at.slice(0, 4)}` };
}

/** The period before (-1) or after (+1) one of the same kind. */
export function stepPeriod(p: DashboardPeriod, dir: -1 | 1, basis: MonthBasis): DashboardPeriod {
  if (p.kind === "today") return periodOf("today", plusDays(p.at, dir), basis);
  if (p.kind === "week") return periodOf("week", plusDays(p.at, dir * 7), basis);
  if (p.kind === "month") return periodOf("month", basis === "statement" ? (dir < 0 ? plusDays(p.from, -1) : plusDays(p.to, 1)) : `${shiftMonth(p.at.slice(0, 7), dir)}-01`, basis);
  return p;
}

/**
 * The Dashboard's one date filter, from the address: ?p=today|week|month with ?at=a day in it, ?p=all, or ?from=…&to=… for
 * any dates. With none of those, the default period of Settings > Dashboard, holding today.
 */
export function dashboardPeriodFromParams(params: Record<string, string | string[] | undefined>, today: string, s: DashboardSettings): DashboardPeriod {
  const from = one(params.from);
  const to = one(params.to);
  if (isDate(from) || isDate(to)) {
    let a = isDate(from) ? from : to;
    let b = isDate(to) ? to : a;
    if (a > b) [a, b] = [b, a];
    return { kind: "custom", from: a, to: b, at: a, label: a === b ? fullDay(a) : `${shortDay(a)} ${a.slice(0, 4)} – ${shortDay(b)} ${b.slice(0, 4)}` };
  }
  const p = one(params.p);
  if (p === "all") return { kind: "all", from: ALL_TIME_FROM, to: endOfMonth(today), at: today, label: "All time" };
  const at = isDate(one(params.at)) ? one(params.at) : today;
  const kind = (DASHBOARD_PERIODS as readonly string[]).includes(p) ? (p as DashboardPeriodKind) : s.period;
  return periodOf(kind, at, s.monthBasis);
}

/** One bar of the chart. `parts` split a bar into two or three amounts drawn side by side (Debt: total, paid, balance). */
export interface ChartBar {
  key: string;
  label: string;
  /** Under the label: a date's weekday, a count. */
  sub?: string;
  valuePaise: number;
  parts?: number[];
  /** Food items: how many days, instead of rupees. */
  count?: number;
  href?: string;
}

export interface ChartSeries {
  bars: ChartBar[];
  /** Names of the parts, when bars have parts. */
  partNames?: string[];
  /** The bars are counts, not money. */
  counts?: boolean;
  empty: string;
}

/** Bars in a fixed number: the biggest first, the rest added together as "Others". */
export function topBars(bars: ChartBar[], max: number): ChartBar[] {
  const list = [...bars].sort((a, b) => b.valuePaise - a.valuePaise);
  if (list.length <= max) return list;
  const rest = list.slice(max - 1);
  return [...list.slice(0, max - 1), { key: "others", label: `Others (${rest.length})`, valuePaise: rest.reduce((s, b) => s + b.valuePaise, 0) }];
}

export interface SpendRow {
  day: string;
  paise: number;
  categoryId: string | null;
  category: string | null;
  reason: string | null;
  bank: string | null;
}

const WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** The money spent in the period grouped five ways, ready for the chart. */
export function spendingSeries(rows: readonly SpendRow[], from: string, to: string, query: string): Record<"category" | "reason" | "bank" | "date" | "weekday", ChartSeries> {
  const group = (keyOf: (r: SpendRow) => string, labelOf: (r: SpendRow) => string, hrefOf?: (r: SpendRow) => string | undefined) => {
    const map = new Map<string, ChartBar & { n: number }>();
    for (const r of rows) {
      const key = keyOf(r);
      const bar = map.get(key) ?? { key, label: labelOf(r), valuePaise: 0, n: 0, href: hrefOf?.(r) };
      bar.valuePaise += r.paise;
      bar.n++;
      map.set(key, bar);
    }
    return [...map.values()].map(({ n, ...b }) => ({ ...b, sub: `${n} payment${n === 1 ? "" : "s"}` }));
  };
  const empty = "Nothing was spent in this period.";
  const perDay = new Map<string, number>();
  for (const r of rows) perDay.set(r.day, (perDay.get(r.day) ?? 0) + r.paise);
  // Date-wise: every day of the period up to today (at most the last 62), so quiet days show as gaps.
  const last = to;
  const days: string[] = [];
  for (let d = from > ALL_TIME_FROM ? from : (rows.reduce<string | null>((m, r) => (m === null || r.day < m ? r.day : m), null) ?? to); d <= last && days.length < 400; d = plusDays(d, 1)) days.push(d);
  const shownDays = days.slice(-62);
  const weekdays = WEEK.map((label, i) => ({ key: label, label, valuePaise: 0, i }));
  for (const r of rows) weekdays[(weekdayOf(r.day) + 6) % 7]!.valuePaise += r.paise;
  return {
    category: { bars: topBars(group((r) => r.categoryId ?? "none", (r) => r.category ?? "No category", (r) => (r.categoryId ? `/quick-pay/transactions?cats=${r.categoryId}&${query}` : undefined)), 12), empty },
    reason: { bars: topBars(group((r) => (r.reason ?? "").toLowerCase() || "none", (r) => r.reason || "No reason"), 12), empty },
    bank: { bars: topBars(group((r) => r.bank ?? "none", (r) => r.bank ?? "Not chosen"), 12), empty },
    date: { bars: shownDays.map((d) => ({ key: d, label: String(+d.slice(8, 10)), sub: WEEKDAY[weekdayOf(d)], valuePaise: perDay.get(d) ?? 0 })), empty },
    weekday: { bars: weekdays.map((w) => ({ key: w.key, label: w.label, valuePaise: w.valuePaise })), empty },
  };
}

/** Food items as typed ("Idli, Dosa"), each counted once a day. */
export function foodItemCounts(entries: readonly { day: string; notes: string }[]): ChartBar[] {
  const days = new Map<string, { label: string; days: Set<string> }>();
  for (const e of entries) {
    for (const raw of e.notes.split(/[,+&\n]| and /i)) {
      const item = raw.trim().replace(/\s+/g, " ");
      if (!item) continue;
      const key = item.toLowerCase();
      const found = days.get(key) ?? { label: item, days: new Set<string>() };
      found.days.add(e.day);
      days.set(key, found);
    }
  }
  return [...days.entries()]
    .map(([key, v]) => ({ key, label: v.label, valuePaise: v.days.size, count: v.days.size, sub: `${v.days.size} day${v.days.size === 1 ? "" : "s"}` }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 20);
}

export const monthLabelOf = (from: string, to: string) => (from.slice(0, 7) === to.slice(0, 7) ? `${MONTH[+from.slice(5, 7) - 1]} ${from.slice(0, 4)}` : `${shortDay(from)} – ${shortDay(to)}`);
export { shiftMonth };

/** Colours for slices and bar parts, apart enough to tell side by side. */

/** One slice of a ring chart. */
export interface Slice {
  label: string;
  valuePaise: number;
  color: string;
}
