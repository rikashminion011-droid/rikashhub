import type { Metadata } from "next";
import { DatabaseUnavailable } from "@/components/shared/database-unavailable";
import { PageHeader } from "@/components/shared/page-header";
import { PeriodFilter } from "@/features/credit-portal/components/period-filter";
import { HdfcPeriodFilter } from "@/features/debt/components/hdfc-period-filter";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { saveBoxDatesAction, saveMonthlyItemsAction } from "@/features/monthly-due/actions";
import { DueSummary, type EditableList } from "@/features/monthly-due/components/due-summary";
import { UpdateBalance } from "@/features/monthly-due/components/update-balance";
import { monthsOfRange, type BoxPeriod } from "@/features/monthly-due/model";
import { loadMonthlyDue, type MonthlyDueView } from "@/features/monthly-due/server/figures";
import { listMonthlyItems, type ExpenseKind } from "@/features/monthly-due/server/service";
import { saveSettingsAction, setOpeningBalanceAction } from "@/features/quick-pay/actions";
import { istDateOf } from "@/features/quick-pay/datetime";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";
import { carryPeriod, hdfcFromParams } from "@/lib/period-params";

export const metadata: Metadata = { title: "Monthly Due" };

export default async function MonthlyDuePage({ searchParams }: PageProps<"/monthly-due">) {
  const user = await requireUser();
  const now = new Date();
  const today = istDateOf(now);
  const params = await searchParams;

  let view: MonthlyDueView;
  let lists: Record<"expenses" | "bills", EditableList>;
  try {
    const db = getPrisma();
    await ensureUserSetup(db, user);
    view = await loadMonthlyDue(db, user.id, params, now);
    // The lists are edited by whole months: every row of the months their box covers, whatever dates it has.
    const listOf = async (kind: ExpenseKind, box: BoxPeriod): Promise<EditableList> => {
      const scope = monthsOfRange(box.from, box.to);
      return { rows: await listMonthlyItems(db, user.id, kind, scope), scope, defaultMonth: box.all ? today.slice(0, 7) : box.from.slice(0, 7) };
    };
    const [expenses, bills] = await Promise.all([listOf("OTHER", view.boxes.myDue), listOf("BILL", view.boxes.bills)]);
    lists = { expenses, bills };
  } catch (error) {
    console.error("[monthly-due] could not load", error);
    return (
      <>
        <PageHeader title="Monthly Due" />
        <DatabaseUnavailable />
      </>
    );
  }

  const { overview, dates, ticks, period, hdfc, boxes } = view;
  // The same period is carried into the pages the figures open.
  const queryOf = (b: BoxPeriod) => `?${carryPeriod(b.own ? { from: b.from, to: b.to, month: b.from.slice(0, 7), custom: !b.all, all: b.all } : period, b.own && b.all ? { from: b.from, to: b.to, custom: false, all: true } : hdfc).toString()}`;

  return (
    <>
      <PageHeader title="Monthly Due" description="What is yours to pay, what others owe you, and your balance once it is all settled. Press any figure to see what it is made of." />
      <div className="space-y-5">
        <PeriodFilter today={today} defaultAll={dates.general === "all"} defaultRange={view.defaultRange} defaultLabel="Default dates" afterDates={<UpdateBalance key={overview.updateBalance.rows.map((r) => `${r.id}:${r.amountPaise}`).join(",")} rows={overview.updateBalance.rows} setOpeningBalance={setOpeningBalanceAction} />} />
        <HdfcPeriodFilter today={today} cycle={hdfcFromParams({}, today)} defaultAll={dates.hdfc === "all"} customDefault={view.hdfcDefault} />
        <DueSummary o={overview} boxes={boxes} queries={{ myDue: queryOf(boxes.myDue), debt: queryOf(boxes.debt) }} ticks={ticks} saveTicks={saveSettingsAction} lists={lists} saveItems={saveMonthlyItemsAction} saveBoxDates={saveBoxDatesAction} />
      </div>
    </>
  );
}
