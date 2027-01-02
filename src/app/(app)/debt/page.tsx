import type { Metadata } from "next";
import Link from "next/link";
import { Settings2 } from "lucide-react";
import { DatabaseUnavailable } from "@/components/shared/database-unavailable";
import { PageHeader } from "@/components/shared/page-header";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PeriodFilter } from "@/features/credit-portal/components/period-filter";
import { addDebtEntriesAction, addPaymentAction, deletePaymentAction, getDebtHistoryAction } from "@/features/debt/actions";
import { AddDebtDialog } from "@/features/debt/components/add-debt-dialog";
import { HdfcPeriodFilter } from "@/features/debt/components/hdfc-period-filter";
import { DebtTable } from "@/features/debt/components/debt-table";
import { RecipientFilter } from "@/features/debt/components/recipient-filter";
import { getDebtSummary, listDebtCategories } from "@/features/debt/server/service";
import type { DebtRow, DebtSummary } from "@/features/debt/types";
import { totals } from "@/features/debt/view";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { setDebtRecipientsAction } from "@/features/monthly-due/actions";
import { getDebtRecipients, getPersonalPartyId } from "@/features/monthly-due/server/service";
import { istDateOf } from "@/features/quick-pay/datetime";
import { getSettings } from "@/features/quick-pay/server/prefs";
import { customDefault, customHdfcDefault, type DateDefaults, type DebtSettings } from "@/features/quick-pay/settings-model";
import type { ReminderRow } from "@/features/reminders/model";
import { listReminders } from "@/features/reminders/server/service";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";
import { formatINR } from "@/lib/finance";
import { carryPeriod, hdfcFromParams, monthShown, periodFromParams, type HdfcPeriod, type PagePeriod } from "@/lib/period-params";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Debt Management" };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function DebtPage({ searchParams }: PageProps<"/debt">) {
  const user = await requireUser();
  const params = await searchParams;
  const today = istDateOf(new Date());
  // An address can still name recipients; otherwise the ones chosen last time are used.
  const fromAddress = one(params.people).split(",").filter((id) => /^[0-9a-f-]{36}$/i.test(id));

  let summary: DebtSummary;
  let settings: DebtSettings;
  let dates: DateDefaults["debt"];
  let period: PagePeriod;
  let hdfc: HdfcPeriod;
  let everyone: { id: string; name: string }[];
  let picked: string[] = fromAddress;
  let rikash: DebtRow | null = null;
  let reminders: ReminderRow[] = [];
  let categories: { id: string; name: string }[] = [];
  try {
    const db = getPrisma();
    await ensureUserSetup(db, user);
    const [personal, all] = await Promise.all([getPersonalPartyId(db, user.id), getSettings(db, user.id)]);
    settings = all.debt;
    // The page opens on its saved default dates (All time to begin with) until a month or dates are chosen here.
    dates = all.dates.debt;
    period = periodFromParams(params, today, dates.general === "all", customDefault(dates, today));
    hdfc = hdfcFromParams(params, today, dates.hdfc === "all", customHdfcDefault(dates, monthShown(period, today), today));
    if (fromAddress.length === 0) picked = await getDebtRecipients(db, user.id);
    const full = await getDebtSummary(db, user.id, { from: period.from, to: period.to, hdfc: { from: hdfc.from, to: hdfc.to }, excludePartyIds: personal ? [personal] : [] });
    if (picked.length === 1) categories = await listDebtCategories(db, user.id);
    reminders = (await listReminders(db, user.id)).filter((r) => r.sourceType?.startsWith("debt"));
    summary = picked.length > 0 ? totals(full.rows.filter((r) => picked.includes(r.partyId))) : full;
    // Rikash is shown on his own at the top. He is found by his recipient id (the one chosen in Monthly Due, else the recipient named Rikash), never by his name in the list, so he is never shown twice.
    if (personal) rikash = (await getDebtSummary(db, user.id, { from: period.from, to: period.to, hdfc: { from: hdfc.from, to: hdfc.to } })).rows.find((r) => r.partyId === personal) ?? null;
    // He is also first in the Recipients list (his box at the top shows while he is ticked, or when nobody is), never in the table.
    const me = personal ? (rikash ? { id: rikash.partyId, name: rikash.name } : await db.expenseParty.findFirst({ where: { id: personal, userId: user.id, deletedAt: null }, select: { id: true, name: true } })) : null;
    everyone = [...(me ? [me] : []), ...full.rows.map((r) => ({ id: r.partyId, name: r.name }))];
    if (rikash && picked.length > 0 && !picked.includes(rikash.partyId)) rikash = null;
  } catch (error) {
    console.error("[debt] could not load", error);
    return (
      <>
        <PageHeader title="Debt Management" />
        <DatabaseUnavailable />
      </>
    );
  }

  // A recipient whose total debt is 0.00 is not listed in the table, even when chosen in the Recipients list.
  const listed = totals(summary.rows.filter((r) => r.totalDebtPaise !== 0));

  // One recipient chosen: Add Debt appears at the top for that person.
  const chosenOne = picked.length === 1 ? (everyone.find((p) => p.id === picked[0]) ?? null) : null;

  // The same period and recipients are carried into a person's page.
  const carry = carryPeriod(period, hdfc);
  const query = carry.toString() ? `?${carry.toString()}` : "";

  return (
    <>
      <PageHeader
        title="Debt Management"
        description="What each person owes from splits, debts, shopping and credit portals, what they have paid, and what remains. It updates by itself whenever anything is added, changed, removed or settled."
        actions={
          <Link href="/quick-pay/settings?tab=debt" className={cn(buttonVariants({ variant: "outline" }))}>
            <Settings2 /> <span className="hidden sm:inline">Customize</span>
          </Link>
        }
      />
      <div className="space-y-3">
        {chosenOne ? <AddDebtDialog partyId={chosenOne.id} name={chosenOne.name} categories={categories} add={addDebtEntriesAction} /> : null}
        <PeriodFilter today={today} defaultAll={dates.general === "all"} defaultRange={customDefault(dates, today)} defaultLabel="Default dates">
          <RecipientFilter key={picked.join(",")} people={everyone} selected={picked} save={setDebtRecipientsAction} />
        </PeriodFilter>
        <HdfcPeriodFilter today={today} cycle={hdfcFromParams({}, today)} defaultAll={dates.hdfc === "all"} customDefault={customHdfcDefault(dates, monthShown(period, today), today)} />

        {rikash ? (
          <section className="rounded-2xl border border-primary/30 bg-primary/5 px-3 py-2" aria-label={`${rikash.name}'s debt`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold">{rikash.name}</h2>
              <Link href={`/debt/${rikash.partyId}${query}`} className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
                View transactions
              </Link>
            </div>
            <dl className="mt-1.5 grid grid-cols-3 gap-x-3 gap-y-1.5 text-sm lg:grid-cols-6">
              {[
                ["Split & Debt", rikash.totalSplitPaise],
                ["Shopping", rikash.shoppingPaise],
                ["Credit Portal", rikash.portalPaise],
                ["Total Debt", rikash.totalDebtPaise],
                ["Paid", rikash.paidPaise],
                ["Remaining", rikash.remainingPaise],
              ].map(([label, value]) => (
                <div key={label as string}>
                  <dt className="text-xs text-muted-foreground">{label as string}</dt>
                  <dd className={cn("font-semibold tabular-nums", label === "Remaining" && (value as number) > 0 && "text-destructive", label === "Paid" && "text-success")}>{formatINR(value as number)}</dd>
                </div>
              ))}
            </dl>
          </section>
        ) : null}

        {settings.showTotals ? (
          <div className="grid grid-cols-3 gap-2">
            <Card className="py-2">
              <CardContent className="px-3">
                <p className="text-xs text-muted-foreground">Total debt</p>
                <p className="text-base font-semibold sm:text-xl tabular-nums">{formatINR(summary.totalDebtPaise)}</p>
              </CardContent>
            </Card>
            <Card className="py-2">
              <CardContent className="px-3">
                <p className="text-xs text-muted-foreground">Paid</p>
                <p className="text-base font-semibold sm:text-xl text-success tabular-nums">{formatINR(summary.totalPaidPaise)}</p>
              </CardContent>
            </Card>
            <Card className="py-2">
              <CardContent className="px-3">
                <p className="text-xs text-muted-foreground">Remaining</p>
                <p className={cn("text-base font-semibold sm:text-xl tabular-nums", summary.totalRemainingPaise > 0 && "text-destructive")}>{formatINR(summary.totalRemainingPaise)}</p>
              </CardContent>
            </Card>
          </div>
        ) : null}
        <DebtTable settings={settings} summary={listed} range={{ from: period.from, to: period.to, hdfc: { from: hdfc.from, to: hdfc.to } }} query={query} reminders={reminders} actions={{ getHistory: getDebtHistoryAction, addPayment: addPaymentAction, deletePayment: deletePaymentAction }} />
      </div>
    </>
  );
}
