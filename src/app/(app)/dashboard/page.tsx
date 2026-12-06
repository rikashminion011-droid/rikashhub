import type { Metadata } from "next";
import Link from "next/link";
import { DatabaseUnavailable } from "@/components/shared/database-unavailable";
import { PageHeader } from "@/components/shared/page-header";
import { AnalysisView } from "@/features/dashboard/components/analysis-view";
import { AnalysisFilters, type FilterOptions } from "@/features/dashboard/components/analysis-filters";
import { filtersFromParams, debtAnalysis, foodAnalysis, isView, portalAnalysis, shoppingAnalysis, transactionsAnalysis, type Analysis, type ViewKey } from "@/features/dashboard/analysis";
import { HdfcPeriodFilter } from "@/features/debt/components/hdfc-period-filter";
import { PeriodFilter } from "@/features/credit-portal/components/period-filter";
import { listPortals } from "@/features/credit-portal/server/service";
import { listPlatforms } from "@/features/shopping/server/service";
import { sharedCategories } from "@/features/quick-pay/availability";
import { getQuickPayOptions } from "@/features/quick-pay/server/settings";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { getDueOverview, type DueOverview } from "@/features/monthly-due/server/service";
import { istDateOf, rangeToInstants } from "@/features/quick-pay/datetime";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";
import { formatINR, toPaise } from "@/lib/finance";
import { carryPeriod, hdfcFromParams, periodFromParams, type HdfcPeriod, type PagePeriod } from "@/lib/period-params";
import { getSettings } from "@/features/quick-pay/server/prefs";
import { customDefault, customHdfcDefault, type DateDefaults, type DueTicks } from "@/features/quick-pay/settings-model";
import { tickedFigures } from "@/features/monthly-due/model";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Dashboard" };

interface DashboardData {
  overview: DueOverview;
  debitPaise: number;
  creditPaise: number;
  count: number;
  shoppingPaise: number;
  shoppingCount: number;
  pendingShopping: number;
  portals: { id: string; name: string; totalPaise: number; usedPaise: number; cardInfoSaved: boolean }[];
  analysis: Analysis;
  filterOptions: FilterOptions;
}

const signed = (paise: number) => (paise < 0 ? `−${formatINR(-paise)}` : formatINR(paise));

/** One page of the figures that matter, all worked out from the same records as the other pages, for the chosen period. */
export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const user = await requireUser();
  const today = istDateOf(new Date());
  const sp = await searchParams;
  let period: PagePeriod;
  let hdfc: HdfcPeriod;
  let dates: DateDefaults["dashboard"];
  let ticks: DueTicks;
  const rawView = Array.isArray(sp.view) ? sp.view[0] : sp.view;
  const view: ViewKey = rawView && isView(rawView) ? rawView : "transactions";

  let d: DashboardData;
  try {
    const db = getPrisma();
    await ensureUserSetup(db, user);
    // The page opens on its saved default dates until a month or dates are chosen here.
    const saved = await getSettings(db, user.id);
    dates = saved.dates.dashboard;
    // My Due, My Balance and New Balance count only what is ticked in Monthly Due.
    ticks = saved.dueTicks;
    period = periodFromParams(sp, today, dates.general === "all", customDefault(dates));
    hdfc = hdfcFromParams(sp, today, dates.hdfc === "all", customHdfcDefault(dates));
    const bounds = rangeToInstants(period.from, period.to);
    const when = bounds.gte || bounds.lt ? { occurredAt: bounds } : {};
    const [overview, expense, income, purchases, portals] = await Promise.all([
      getDueOverview(db, user.id, { from: period.from, to: period.to }, { from: hdfc.from, to: hdfc.to }),
      db.transaction.aggregate({ where: { userId: user.id, quickPay: true, deletedAt: null, type: "EXPENSE", ...when }, _sum: { amount: true }, _count: { _all: true } }),
      db.transaction.aggregate({ where: { userId: user.id, quickPay: true, deletedAt: null, type: "INCOME", ...when }, _sum: { amount: true }, _count: { _all: true } }),
      db.shoppingPurchase.findMany({ where: { userId: user.id, deletedAt: null, platform: { deletedAt: null }, ...when }, select: { amount: true, detailsSaved: true, imageType: true, recipientIds: true } }),
      listPortals(db, user.id),
    ]);
    const range = { from: period.from, to: period.to };
    const filters = filtersFromParams(sp);
    const query = `?${carryPeriod(period).toString()}`;
    const analysis =
      view === "transactions" ? await transactionsAnalysis(db, user.id, range, filters)
      : view === "food" ? await foodAnalysis(db, user.id, range, filters)
      : view === "shopping" ? await shoppingAnalysis(db, user.id, range, filters)
      : view === "debt" ? debtAnalysis(overview.debt.people, query, filters)
      : portalAnalysis(portals, filters);
    const [options, platformList] = await Promise.all([getQuickPayOptions(db, user.id, "gpay"), listPlatforms(db, user.id)]);
    const filterOptions: FilterOptions = {
      banks: options.banks.map((b) => ({ value: b.id, label: b.label })),
      categories: sharedCategories(options.categories, options.creditCategories).map((c) => ({ value: c.id, label: c.label })),
      meals: [{ value: "TIFFIN", label: "Tiffin" }, { value: "LUNCH", label: "Lunch" }, { value: "DINNER", label: "Dinner" }],
      platforms: platformList.map((p) => ({ value: p.id, label: p.name })),
      recipients: overview.debt.people.map((p) => ({ value: p.partyId, label: p.name })),
      portals: portals.map((p) => ({ value: p.id, label: p.name })),
    };
    d = {
      analysis,
      filterOptions,
      overview,
      debitPaise: expense._sum.amount ? toPaise(expense._sum.amount.toString()) : 0,
      creditPaise: income._sum.amount ? toPaise(income._sum.amount.toString()) : 0,
      count: expense._count._all + income._count._all,
      shoppingPaise: purchases.reduce((s, p) => s + toPaise(p.amount.toString()), 0),
      shoppingCount: purchases.length,
      pendingShopping: purchases.filter((p) => !p.detailsSaved || !p.imageType || p.recipientIds.length === 0).length,
      portals,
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
  const due = tickedFigures(o, ticks);
  const carry = carryPeriod(period).toString();
  const q = `?${carry}`;
  const tiles: { label: string; value: string; note?: string; href: string; tone?: string }[] = [
    { label: "Spent (debits)", value: formatINR(d.debitPaise), note: `${d.count} transactions`, href: `/quick-pay/transactions${q}` },
    { label: "Money in (credits)", value: formatINR(d.creditPaise), href: `/quick-pay/transactions${q}`, tone: "text-success" },
    { label: "Food", value: formatINR(o.food.totalPaise), note: `${o.food.days.length} days with meals`, href: `/food${q}` },
    { label: "Shopping", value: formatINR(d.shoppingPaise), note: `${d.shoppingCount} purchases${d.pendingShopping ? ` · ${d.pendingShopping} pending` : ""}`, href: "/shopping" },
    { label: "Total debt", value: formatINR(o.debt.totalPaise), note: `${formatINR(o.debt.paidPaise)} paid · ${signed(o.debt.remainingPaise)} remaining`, href: `/debt${q}` },
    { label: "My Due", value: formatINR(due.myDuePaise), href: `/monthly-due${q}` },
    { label: "My Balance", value: signed(due.myBalancePaise), href: `/monthly-due${q}`, tone: due.myBalancePaise < 0 ? "text-destructive" : undefined },
    { label: "New Balance", value: signed(due.newBalancePaise), href: `/monthly-due${q}`, tone: due.newBalancePaise < 0 ? "text-destructive" : undefined },
  ];

  return (
    <>
      <PageHeader title="Dashboard" description="The whole picture for the period, from the same records as every other page. It changes the moment anything is added, edited, deleted or settled." />
      <div className="space-y-6">
        <PeriodFilter today={today} defaultAll={dates.general === "all"} defaultRange={customDefault(dates)} defaultLabel="Default dates" />
        <HdfcPeriodFilter today={today} cycle={hdfcFromParams({}, today)} defaultAll={dates.hdfc === "all"} customDefault={customHdfcDefault(dates)} />

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          {tiles.map((t) => (
            <Link key={t.label} href={t.href} className="rounded-xl border bg-card px-4 py-3 outline-none transition-colors hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/50">
              <p className="text-xs text-muted-foreground">{t.label}</p>
              <p className={cn("text-xl font-semibold tabular-nums", t.tone)}>{t.value}</p>
              {t.note ? <p className="mt-0.5 text-[11px] leading-tight text-muted-foreground">{t.note}</p> : null}
            </Link>
          ))}
        </div>

        <AnalysisFilters view={view} options={d.filterOptions} />
        <AnalysisView
          view={view}
          analysis={d.analysis}
          hrefFor={(v) => {
            const next = new URLSearchParams();
            for (const [k, val] of Object.entries(sp)) if (typeof val === "string" && k !== "view") next.set(k, val);
            next.set("view", v);
            return `/dashboard?${next.toString()}`;
          }}
        />

        <section className="space-y-3" aria-labelledby="util">
          <h2 id="util" className="text-sm font-semibold">
            Credit utilization
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {d.portals.map((p) => {
              const used = p.totalPaise > 0 ? Math.min(100, Math.round((p.usedPaise / p.totalPaise) * 100)) : 0;
              return (
                <li key={p.id} className="space-y-2 rounded-xl border bg-card p-3">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <Link href={`/credit-cards?portal=${p.id}`} className="font-semibold underline-offset-4 hover:underline">
                      {p.name}
                    </Link>
                    <span className="text-xs text-muted-foreground tabular-nums">{p.cardInfoSaved ? `${formatINR(p.usedPaise)} of ${formatINR(p.totalPaise)}` : "Card information not entered"}</span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-emerald-100" role="img" aria-label={p.cardInfoSaved ? `${used}% used` : "No card information"}>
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
