import type { Metadata } from "next";
import { DatabaseUnavailable } from "@/components/shared/database-unavailable";
import { PageHeader } from "@/components/shared/page-header";
import {
  addCategoryAction,
  assignReasonAction,
  deleteEntryAction,
  getEntryAction,
  getGpayOptionsAction,
  getOptionsAction,
  getRecentCreditsAction,
  importGpayAction,
  patchEntryAction,
  setCreditedByAction,
  saveEntryAction,
  saveTransferAction,
} from "@/features/quick-pay/actions";
import { addPersonAction } from "@/features/users/actions";
import { AddEntryDialog } from "@/features/quick-pay/components/add-entry-dialog";
import { getBulkDraftCount } from "@/features/quick-pay/server/bulk-draft";
import { DraftLink } from "@/features/quick-pay/components/draft-link";
import { ExportReportDialog } from "@/features/quick-pay/components/export-report-dialog";
import { ImportDialog } from "@/features/quick-pay/components/import-dialog";
import { ExportMenu } from "@/features/quick-pay/components/export-menu";
import { linkBankRowAction } from "@/features/bank-statement/actions";
import { NotEnteredDialog } from "@/features/bank-statement/components/not-entered-dialog";
import { listNotEntered } from "@/features/bank-statement/server/service";
import { TransactionsPager } from "@/features/quick-pay/components/transactions-pager";
import { TransactionsTable } from "@/features/quick-pay/components/transactions-table";
import { TransactionsToolbar } from "@/features/quick-pay/components/transactions-toolbar";
import { istDateOf } from "@/features/quick-pay/datetime";
import { effectiveRange, filtersToQuery, hasActiveFilters, parseTxFilters, type TxFilters } from "@/features/quick-pay/filters";
import { getTxBalances, listTransactions } from "@/features/quick-pay/server/entries";
import { getSettings } from "@/features/quick-pay/server/prefs";
import { getQuickPayOptions } from "@/features/quick-pay/server/settings";
import type { QuickPayOptions } from "@/features/quick-pay/types";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";

export const metadata: Metadata = { title: "Transaction History" };

/** "2026-11" for "2026-12". */
function previousMonth(month: string): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

/** "November 2026" for "2026-11". */
const monthLabel = (month: string) => new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });

const KIND_LABEL: Record<string, string> = { DEBIT: "Debit", CREDIT: "Credit", TRANSFER: "Self transfer" };

/** The filters in words, for the Export Report window ("Through: Canara, IDFC"). */
function describeFilters(filters: TxFilters, options: QuickPayOptions): string[] {
  const names = (ids: string[] | undefined, pick: (id: string) => string | undefined) => (ids ?? []).map((id) => pick(id) ?? "").filter(Boolean).join(", ");
  const { from, to } = effectiveRange(filters);
  const lines: string[] = [];
  lines.push(from || to ? `Dates: ${from ?? "…"} to ${to ?? "…"}` : "Dates: all time");
  if (filters.q) lines.push(`Search: ${filters.q}`);
  if (filters.types?.length) lines.push(`Type: ${filters.types.map((t) => KIND_LABEL[t] ?? t).join(", ")}`);
  if (filters.banks?.length) lines.push(`Through: ${names(filters.banks, (id) => options.banks.find((b) => b.id === id)?.label)}`);
  if (filters.categories?.length) lines.push(`Category: ${names(filters.categories, (id) => [...options.categories, ...options.creditCategories].find((c) => c.id === id)?.label)}`);
  if (filters.people?.length) lines.push(`People: ${names(filters.people, (id) => options.persons.find((p) => p.id === id)?.name)}`);
  if (filters.by?.length) lines.push(`Credited by: ${names(filters.by, (id) => options.persons.find((p) => p.id === id)?.name)}`);
  const [column, direction] = filters.sort?.split("-") ?? [];
  lines.push(`Order: ${column ? `${column} amount, ${direction === "desc" ? "high to low" : "low to high"}` : filters.order === "asc" ? "old to new" : "new to old"}`);
  return lines;
}

export default async function TransactionHistoryPage({ searchParams }: PageProps<"/quick-pay/transactions">) {
  const user = await requireUser();
  const todayIst = istDateOf(new Date());
  // Opens on the current month unless a period was chosen.
  const filters = parseTxFilters(await searchParams, { defaultMonth: todayIst.slice(0, 7) });

  let result: Awaited<ReturnType<typeof listTransactions>>;
  let options: QuickPayOptions;
  let quickEntrySettings: QuickPayOptions["settings"];
  let draftCount = 0;
  let previous: { label: string; debitPaise: number; creditPaise: number } | undefined;
  let everything = 0;
  let balances: Awaited<ReturnType<typeof getTxBalances>> = {};
  let missing: Awaited<ReturnType<typeof listNotEntered>> = { rows: [], totals: { debitPaise: 0, creditPaise: 0 }, reviewCount: 0 };
  try {
    const db = getPrisma();
    await ensureUserSetup(db, user);
    [result, options, draftCount, everything, missing, quickEntrySettings] = await Promise.all([
      listTransactions(db, user.id, filters),
      getQuickPayOptions(db, user.id, "gpay"),
      getBulkDraftCount(db, user.id).catch(() => 0),
      db.transaction.count({ where: { userId: user.id, quickPay: true, deletedAt: null } }),
      listNotEntered(db, user.id, effectiveRange(filters)).catch(() => ({ rows: [], totals: { debitPaise: 0, creditPaise: 0 }, reviewCount: 0 })),
      getSettings(db, user.id),
    ]);
    balances = await getTxBalances(db, user.id, result.rows.map((r) => r.id)).catch((error) => {
      console.error("[quick-pay] could not work out the balances", error);
      return {};
    });
    // When one month is shown, the same filters for the month before, for the change on Total Credits and Total Debits.
    if (filters.month && !filters.from && !filters.to && !filters.all) {
      const before = previousMonth(filters.month);
      previous = await listTransactions(db, user.id, { ...filters, month: before, page: 1 }, { pageSize: 1 })
        .then((r) => ({ label: monthLabel(before), debitPaise: r.totals.debitPaise, creditPaise: r.totals.creditPaise }))
        .catch(() => undefined);
    }
  } catch (error) {
    console.error("[quick-pay] could not load transactions", error);
    return (
      <>
        <PageHeader title="Transaction History" />
        <DatabaseUnavailable />
      </>
    );
  }

  const { rows, totals, page, pageCount, typeCounts } = result;
  const query = filtersToQuery(filters);
  const size = filters.size ?? 50;

  return (
    <>
      {/* The heading is drawn by the toolbar, with the actions beside it. */}
      <div className="space-y-2">
        <TransactionsToolbar
          today={todayIst}
          defaultMonth={todayIst.slice(0, 7)}
          options={options}
          total={everything}
          showing={totals.count}
          typeCounts={typeCounts}
          totals={totals}
          previous={previous}
          slots={{
            // Each has a key: the toolbar places these server-made elements beside others, where React asks for one.
            // Add opens Quick Entry in a pop-up on this page, with Quick Entry's own settings.
            add: <AddEntryDialog key="add" initialOptions={{ ...options, settings: quickEntrySettings }} actions={{ saveEntry: saveEntryAction, deleteEntry: deleteEntryAction, getEntry: getEntryAction, getRecentCredits: getRecentCreditsAction, getOptions: getOptionsAction, saveTransfer: saveTransferAction, addCategory: addCategoryAction, addPerson: addPersonAction, assignReason: assignReasonAction }} />,
            notEntered: missing.rows.length > 0 ? <NotEnteredDialog key="notEntered" rows={missing.rows} totals={missing.totals} reviewCount={missing.reviewCount} options={options} actions={{ saveEntry: saveEntryAction, getRecentCredits: getRecentCreditsAction, getOptions: getGpayOptionsAction, addCategory: addCategoryAction, addPerson: addPersonAction, link: linkBankRowAction }} /> : undefined,
            draft: <DraftLink key="draft" iconOnly savedCount={draftCount} />,
            report: <ExportReportDialog key="report" query={query} filters={describeFilters(filters, options)} count={totals.count} defaultName={`transaction-history-${todayIst}`} labelled />,
            import: <ImportDialog key="import" iconOnly actions={{ getOptions: getGpayOptionsAction, importGpay: importGpayAction }} />,
            export: <ExportMenu key="export" iconOnly query={query} />,
          }}
        />

        <TransactionsTable
          rows={rows}
          balances={balances}
          filtered={hasActiveFilters(filters)}
          options={options}
          actions={{
            patchEntry: patchEntryAction,
            setCreditedBy: setCreditedByAction,
            deleteEntry: deleteEntryAction,
            saveEntry: saveEntryAction,
            getEntry: getEntryAction,
            getRecentCredits: getRecentCreditsAction,
            getOptions: getGpayOptionsAction,
            addCategory: addCategoryAction,
            addPerson: addPersonAction,
            saveTransfer: saveTransferAction,
          }}
        />

        <TransactionsPager page={page} pageCount={pageCount} size={size} total={totals.count} />
      </div>
    </>
  );
}
