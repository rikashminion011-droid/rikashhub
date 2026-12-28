import type { Metadata } from "next";
import Link from "next/link";
import { DatabaseUnavailable } from "@/components/shared/database-unavailable";
import { PageHeader } from "@/components/shared/page-header";
import { Donut, Legend, LiveRefresh, SpendingChart, SplitBar } from "@/features/dashboard/components/dashboard-charts";
import { DashboardDateFilter } from "@/features/dashboard/components/dashboard-date-filter";
import { MonthColumns, Panel } from "@/features/dashboard/components/money-overview";
import { CHART_VIEWS, PALETTE, dashboardPeriodFromParams, type Slice, spendingSeries, type ChartSeries, type ChartView, type DashboardPeriod } from "@/features/dashboard/model";
import { loadOverview, type MoneyOverview as Overview } from "@/features/dashboard/overview";
import { foodSeries, savingsSeries } from "@/features/dashboard/server";
import { focusTotals } from "@/features/focus/server/service";
import { formatDuration } from "@/features/life/dates";
import { scrolledOn } from "@/features/less-scroll/server/service";
import { listPortals } from "@/features/credit-portal/server/service";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { getDueOverview, type DueOverview } from "@/features/monthly-due/server/service";
import { balanceOnTitle, latestDueDate, tickedFigures } from "@/features/monthly-due/model";
import { istDateOf, rangeToInstants } from "@/features/quick-pay/datetime";
import { getSettings } from "@/features/quick-pay/server/prefs";
import { getBalances } from "@/features/quick-pay/server/entries";
import type { DueTicks } from "@/features/quick-pay/settings-model";
import type { DashboardSettings } from "@/features/dashboard/model";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";
import { formatINR, toPaise } from "@/lib/finance";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Dashboard" };

type Series = Record<Exclude<ChartView, "food">, ChartSeries> & { food: ChartSeries; foodItems: ChartSeries };

interface DashboardData {
  overview: DueOverview;
  money: Overview;
  series: Series;
  foodPaise: number;
  banks: Slice[];
  bankTotalPaise: number;
  shoppingPaise: number;
  shoppingCount: number;
  pendingShopping: number;
  /** Hours focused and minutes scrolled today; null when they cannot be read. */
  focus: { today: number; week: number; scrolled: number | null; limit: number } | null;
  portals: { id: string; name: string; totalPaise: number; usedPaise: number; cardInfoSaved: boolean }[];
}

/** One small figure box. On a phone two sit side by side, so the padding and the amount are a little smaller there. */
const TILE = "min-w-0 rounded-xl border bg-card px-3 py-2.5 outline-none transition-colors hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/50 sm:px-4 sm:py-3";
const TILE_VALUE = "text-base font-semibold whitespace-nowrap tabular-nums min-[400px]:text-lg sm:text-xl";

const signed = (paise: number) => (paise < 0 ? `−${formatINR(-paise)}` : formatINR(paise));

/**
 * The whole picture for one period, chosen with one date filter (Today, Weekly, Monthly or the statement cycle, All time, or any
 * dates): money in against money out, a spending chart that can be switched to debt, savings or food, bank balances, the bills and
 * credit utilisation. All of it from the same records as the other pages; it refreshes itself while it is open.
 */
export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const user = await requireUser();
  const today = istDateOf(new Date());
  const sp = await searchParams;
  let period: DashboardPeriod;
  let ticks: DueTicks;
  let dash: DashboardSettings;

  let d: DashboardData;
  try {
    const db = getPrisma();
    await ensureUserSetup(db, user);
    const saved = await getSettings(db, user.id);
    dash = saved.dashboard;
    ticks = saved.dueTicks;
    period = dashboardPeriodFromParams(sp, today, dash);
    const range = { from: period.from, to: period.to };
    const bounds = rangeToInstants(period.from, period.to);
    const when = bounds.gte || bounds.lt ? { occurredAt: bounds } : {};
    const query = `from=${period.from}&to=${period.to}`;
    const [overview, money, purchases, portals, balances, food, savings, focus] = await Promise.all([
      // The one filter covers the HDFC statement lines too.
      getDueOverview(db, user.id, range, range),
      loadOverview(db, user.id, range, today),
      db.shoppingPurchase.findMany({ where: { userId: user.id, deletedAt: null, platform: { deletedAt: null }, ...when }, select: { amount: true, detailsSaved: true, imageType: true, recipientIds: true } }),
      listPortals(db, user.id),
      getBalances(db, user.id),
      foodSeries(db, user.id, range),
      savingsSeries(db, user.id, saved, today),
      Promise.all([focusTotals(db, user.id, today), scrolledOn(db, user.id, today)])
        .then(([f, scrolled]) => ({ ...f, scrolled, limit: saved.scroll.limitMinutes }))
        .catch((error) => {
          console.error("[dashboard] could not load focus", error);
          return null;
        }),
    ]);
    const spend = spendingSeries(money.spent, money.from, money.to, query);
    const people = overview.debt.people.filter((p) => p.totalDebtPaise !== 0 || p.paidPaise !== 0);
    // Every bank account with its current balance: an account under a main file (GPay › Canara) counts on its own.
    const lines = balances.groups.flatMap((g) => (g.accounts.length > 0 ? [...g.accounts.map((a) => ({ name: a.name, paise: a.currentPaise })), ...(g.direct ? [{ name: g.name, paise: g.direct.currentPaise }] : [])] : [{ name: g.name, paise: g.total.currentPaise }]));
    d = {
      overview,
      money,
      series: {
        ...spend,
        debt: { bars: people.map((p) => ({ key: p.partyId, label: p.name, valuePaise: p.totalDebtPaise, parts: [p.totalDebtPaise, p.paidPaise, p.remainingPaise], href: `/debt?${query}` })), partNames: ["Total debt", "Paid", "Balance"], empty: "No debts yet." },
        savings,
        food: food.days,
        foodItems: food.items,
      },
      foodPaise: food.totalPaise,
      banks: lines.filter((l) => l.paise !== 0).map((l, i) => ({ label: l.name, valuePaise: l.paise, color: PALETTE[i % PALETTE.length]! })),
      bankTotalPaise: balances.totalCurrentPaise,
      shoppingPaise: purchases.reduce((s, p) => s + toPaise(p.amount.toString()), 0),
      shoppingCount: purchases.length,
      pendingShopping: purchases.filter((p) => !p.detailsSaved || !p.imageType || p.recipientIds.length === 0).length,
      portals,
      focus,
    };
  } catch (error) {
    console.error("[dashboard] could not load", error);
    return (
      <>
        <PageHeader title="Dashboard" />
        <DatabaseUnavailable />
      </>
    );
  }

  const o = d.overview;
  const m = d.money;
  const due = tickedFigures(o, ticks);
  const q = `?from=${period.from}&to=${period.to}`;
  const tiles: { label: string; value: string; note?: string; href: string; tone?: string }[] = [
    { label: "Food", value: formatINR(o.food.totalPaise), note: `${o.food.days.length} days with meals`, href: `/food${q}` },
    { label: "Shopping", value: formatINR(d.shoppingPaise), note: `${d.shoppingCount} purchases${d.pendingShopping ? ` · ${d.pendingShopping} pending` : ""}`, href: "/shopping" },
    { label: "Total debt", value: formatINR(o.debt.totalPaise), note: `${formatINR(o.debt.paidPaise)} paid · ${signed(o.debt.remainingPaise)} remaining`, href: `/debt${q}` },
    { label: "My Due", value: formatINR(due.myDuePaise), href: `/monthly-due${q}` },
    { label: "Balance Amount", value: signed(o.updateBalance.totalPaise), href: `/monthly-due${q}`, tone: o.updateBalance.totalPaise < 0 ? "text-destructive" : undefined },
    { label: balanceOnTitle(latestDueDate(o, ticks)), value: signed(due.newBalancePaise), href: `/monthly-due${q}`, tone: due.newBalancePaise < 0 ? "text-destructive" : undefined },
  ];
  const sum = (s: ChartSeries) => s.bars.reduce((t, b) => t + (b.parts ? b.parts[0]! : b.valuePaise), 0);
  const totalLabel = Object.fromEntries(CHART_VIEWS.map((v) => [v, v === "food" ? `${formatINR(d.foodPaise)} on food` : v === "debt" ? `${formatINR(o.debt.remainingPaise)} still owed` : v === "savings" ? `${formatINR(sum(d.series.savings))} saved` : `${formatINR(m.outPaise)} spent`])) as Record<ChartView, string>;
  const inOut: Slice[] = [
    { label: "Money in", valuePaise: m.inPaise, color: "#059669" },
    { label: "Money out", valuePaise: m.outPaise, color: "#7c3aed" },
  ];

  return (
    <>
      <LiveRefresh />
      <PageHeader title="Dashboard" description="The whole picture for the period, from the same records as every other page. It updates by itself while it is open." />
      <div className="space-y-4 sm:space-y-5">
        <DashboardDateFilter period={period} today={today} basis={dash.monthBasis} defaultKind={dash.period} />

        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Money in and out" note={`${m.count} transactions`}>
            <div className="flex items-center gap-4">
              <Donut slices={inOut} center={signed(m.netPaise)} sub={m.netPaise < 0 ? "more out than in" : "in minus out"} phonePaise={m.netPaise} />
              <div className="w-full min-w-0 flex-1 space-y-2">
                <p className="text-xs text-muted-foreground sm:hidden">
                  {m.netPaise < 0 ? "More out than in" : "In minus out"}
                  <span className={cn("block text-lg font-semibold tabular-nums", m.netPaise < 0 ? "text-destructive" : "text-foreground")}>{signed(m.netPaise)}</span>
                </p>
                <Legend slices={inOut} stackOnPhone />
                <Link href={`/quick-pay/transactions${q}`} className="text-xs font-medium text-primary underline-offset-4 hover:underline">
                  All transactions
                </Link>
              </div>
            </div>
          </Panel>
          <Panel title="Bank balances" note="Now, across every account">
            {d.banks.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">No bank balances yet. Set opening balances in Quick Entry.</p>
            ) : (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
                {/* On a phone the total and one thin bar take the ring's place, so every bank is in view at once. */}
                <div className="space-y-2 sm:hidden">
                  <p className={cn("text-xl font-semibold tabular-nums", d.bankTotalPaise < 0 && "text-destructive")}>
                    {signed(d.bankTotalPaise)} <span className="text-xs font-normal text-muted-foreground">in all</span>
                  </p>
                  <SplitBar slices={d.banks} />
                </div>
                <div className="hidden sm:block">
                  <Donut slices={d.banks} center={signed(d.bankTotalPaise)} sub="in all" />
                </div>
                <Legend slices={d.banks} />
              </div>
            )}
          </Panel>
        </div>

        <SpendingChart series={d.series} initial={dash.chart} totalLabel={totalLabel} />

        <h2 className="text-base font-semibold">Bills, debt and everyday</h2>
        <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-3">
          {tiles.map((t) => (
            <Link key={t.label} href={t.href} className={TILE}>
              <p className="text-xs text-muted-foreground">{t.label}</p>
              <p className={cn(TILE_VALUE, t.tone)}>{t.value}</p>
              {t.note ? <p className="mt-0.5 text-[11px] leading-tight text-muted-foreground">{t.note}</p> : null}
            </Link>
          ))}
        </div>

        {d.focus ? (
          <section className="space-y-3" aria-labelledby="focus">
            <h2 id="focus" className="text-base font-semibold">
              Focus and screen time
            </h2>
            <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-3">
              {[
                { label: "Focused today", value: formatDuration(d.focus.today), note: "Start focus on any task", href: "/todo" },
                { label: "Focused this week", value: formatDuration(d.focus.week), note: "Since Monday", href: "/planner" },
                { label: "Scrolled today", value: d.focus.scrolled === null ? "–" : formatDuration(d.focus.scrolled), note: d.focus.scrolled === null ? "Not typed in yet" : `Limit ${formatDuration(d.focus.limit)}`, href: "/habits", tone: d.focus.scrolled === null ? undefined : d.focus.scrolled > d.focus.limit ? "text-destructive" : "text-emerald-700 dark:text-emerald-400" },
              ].map((t) => (
                <Link key={t.label} href={t.href} className={cn(TILE, "max-lg:last:col-span-2")}>
                  <p className="text-xs text-muted-foreground">{t.label}</p>
                  <p className={cn(TILE_VALUE, t.tone)}>{t.value}</p>
                  <p className="mt-0.5 text-[11px] leading-tight text-muted-foreground">{t.note}</p>
                </Link>
              ))}
            </div>
          </section>
        ) : null}

        <Panel title="Last six months" note="Money in and out">
          <MonthColumns months={m.months} />
        </Panel>

        <section className="space-y-3" aria-labelledby="util">
          <h2 id="util" className="text-sm font-semibold">
            Credit utilization
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {d.portals.map((p) => {
              const used = p.totalPaise > 0 ? Math.min(100, Math.round((p.usedPaise / p.totalPaise) * 100)) : 0;
              return (
                <li key={p.id} className="space-y-2 rounded-xl border bg-card p-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-sm">
                    <Link href={`/credit-cards?portal=${p.id}`} className="font-semibold underline-offset-4 hover:underline">
                      {p.name}
                    </Link>
                    <span className="text-xs text-muted-foreground tabular-nums">{p.cardInfoSaved ? `${formatINR(p.usedPaise)} of ${formatINR(p.totalPaise)}` : "Card information not entered"}</span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-emerald-100 dark:bg-emerald-500/15" role="img" aria-label={p.cardInfoSaved ? `${used}% used` : "No card information"}>
                    <div className="h-full bg-amber-500" style={{ width: `${p.cardInfoSaved ? used : 0}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </>
  );
}
