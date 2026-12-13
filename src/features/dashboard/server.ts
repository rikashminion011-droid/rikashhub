import type { PrismaClient } from "@/generated/prisma/client";
import { istDateOf, rangeToInstants } from "@/features/quick-pay/datetime";
import type { QuickPaySettingsData } from "@/features/quick-pay/settings-model";
import { goalContributions, goalSummary } from "@/features/savings/model";
import { loadSavings } from "@/features/savings/server/service";
import { toPaise } from "@/lib/finance";
import { foodItemCounts, type ChartBar, type ChartSeries } from "./model";

const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Food in the period: what was spent each day, and how many days each item was eaten ("Chicken Gravy · 6 days"). */
export async function foodSeries(db: PrismaClient, userId: string, range: { from: string; to: string }): Promise<{ days: ChartSeries; items: ChartSeries; totalPaise: number }> {
  const bounds = rangeToInstants(range.from, range.to);
  const rows = await db.foodEntry.findMany({ where: { userId, deletedAt: null, ...(bounds.gte || bounds.lt ? { occurredAt: bounds } : {}) }, select: { amount: true, notes: true, occurredAt: true }, orderBy: { occurredAt: "asc" }, take: 20_000 });
  const perDay = new Map<string, number>();
  const entries = rows.map((r) => ({ day: istDateOf(r.occurredAt), notes: r.notes, paise: toPaise(r.amount.toString()) }));
  for (const e of entries) perDay.set(e.day, (perDay.get(e.day) ?? 0) + e.paise);
  const days: ChartBar[] = [...perDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-62)
    .map(([d, valuePaise]) => ({ key: d, label: String(+d.slice(8, 10)), sub: WEEKDAY[new Date(`${d}T00:00:00Z`).getUTCDay()], valuePaise }));
  return {
    days: { bars: days, empty: "No food entries in this period." },
    items: { bars: foodItemCounts(entries), counts: true, empty: "No food items typed in this period." },
    totalPaise: entries.reduce((s, e) => s + e.paise, 0),
  };
}

/** My Savings by category: saved and still to save, added up over the goals of each category. */
export async function savingsSeries(db: PrismaClient, userId: string, settings: QuickPaySettingsData, today: string): Promise<ChartSeries> {
  const data = await loadSavings(db, userId);
  const goals = data.goals.filter((g) => g.status !== "ARCHIVED");
  const contributions = goalContributions(goals, data.entries, data.txs, settings.savings.rules);
  const names = new Map(settings.savings.categories.map((c) => [c.id, c.name]));
  const per = new Map<string, ChartBar & { parts: number[] }>();
  for (const g of goals) {
    const key = g.categoryId && names.has(g.categoryId) ? g.categoryId : "none";
    const s = goalSummary(g, contributions.get(g.id) ?? [], today);
    const bar = per.get(key) ?? { key, label: key === "none" ? "No category" : names.get(key)!, valuePaise: 0, parts: [0, 0], href: "/savings" };
    bar.parts[0]! += s.savedPaise;
    bar.parts[1]! += s.remainingPaise;
    bar.valuePaise = bar.parts[0]!;
    per.set(key, bar);
  }
  return { bars: [...per.values()].sort((a, b) => b.valuePaise - a.valuePaise), partNames: ["Saved", "Still to save"], empty: "No savings goals yet." };
}
