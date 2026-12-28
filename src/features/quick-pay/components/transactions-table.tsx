"use client";

import { SearchSelect } from "@/components/shared/search-select";
import { AlignLeft, ArrowDown, ArrowUp, CalendarDays, CircleArrowDown, CircleArrowUp, Eye, EyeOff, Landmark, LayoutGrid, MoreVertical, Pencil, Receipt, SquareSplitHorizontal, Trash2, UserRound, Wallet } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { CascadingSelect } from "@/components/shared/cascading-select";
import { ConfirmDialog } from "@/components/shared/option-dialogs";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { formatINR } from "@/lib/finance";
import { cn } from "@/lib/utils";
import type { deleteEntryAction, patchEntryAction, saveTransferAction, setCreditedByAction, QuickAddActions, QuickPayActions } from "../actions";
import { keywordsFor } from "../availability";
import { rowCategorySharing } from "../bulk-rows";
import type { TxBalance } from "../balances";
import { groupCategories } from "../cascade";
import { formatTransactionWhen } from "../datetime";
import { matchCategory } from "../keywords";
import { formatPercent } from "../split";
import type { QuickPayOptions, TxRow } from "../types";
import { MAX_REASON_LENGTH } from "../validation";
import { rowTone } from "../row-tone";
import { DateRangePicker } from "@/components/shared/date-picker";
import { sharedCategories } from "../availability";
import { nextSort, parseAmountSort, sortOn } from "../filters";
import { ColumnFilter, ColumnSearch } from "./column-filter";
import { useHiddenColumns, type TxColumn } from "./column-visibility";
import { EditEntryDialog } from "./edit-entry-dialog";
import { listOf, useTxParams } from "./use-tx-params";
import { SplitDialog, type SplitChoice } from "./split-dialog";

export interface TableActions {
  patchEntry: typeof patchEntryAction;
  setCreditedBy: typeof setCreditedByAction;
  deleteEntry: typeof deleteEntryAction;
  saveEntry: QuickPayActions["saveEntry"];
  getEntry: QuickPayActions["getEntry"];
  getRecentCredits: QuickPayActions["getRecentCredits"];
  getOptions: QuickPayActions["getOptions"];
  addCategory: QuickAddActions["addCategory"];
  addPerson: QuickAddActions["addPerson"];
  /** Lets the Edit pop-up turn an entry into a self transfer (and edit a saved transfer). */
  saveTransfer?: typeof saveTransferAction;
}

/**
 * The Transaction History list. The Reason, Category and Split of every row can be changed right in the table; the ⋮ menu
 * opens a pop-up to edit everything about a transaction, or deletes it. On a phone each transaction is a card.
 */
export function TransactionsTable({
  rows,
  balances,
  filtered,
  options,
  actions,
}: {
  rows: readonly TxRow[];
  /** The overall and bank balance right after each transaction, by id. */
  balances: Readonly<Record<string, TxBalance>>;
  /** True when filters or a search are active, so the empty state can say so. */
  filtered: boolean;
  options: QuickPayOptions;
  actions: TableActions;
}) {
  const router = useRouter();
  // The column filters read and write the address, like the toolbar above the table.
  const { params, go } = useTxParams();
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const bankFilter = useMemo(() => options.banks.map((b) => ({ value: b.id, label: b.label })), [options.banks]);
  const categoryFilter = useMemo(() => sharedCategories(options.categories, options.creditCategories).map((c) => ({ value: c.id, label: c.label })), [options.categories, options.creditCategories]);
  const personFilter = useMemo(() => options.persons.map((p) => ({ value: p.id, label: p.name })), [options.persons]);
  const kindFilter = [
    { value: "DEBIT", label: "Debit" },
    { value: "CREDIT", label: "Credit" },
    { value: "TRANSFER", label: "Self transfer" },
  ];
  const kinds = listOf(params.get("types"));
  const descending = params.get("order") !== "asc";
  // Columns hidden with the Columns menu above the table.
  const { hidden } = useHiddenColumns();
  const show = (id: TxColumn) => !hidden.has(id);
  const rawFrom = params.get("from") ?? "";
  const rawTo = params.get("to") ?? "";
  // Rows changed in place; they show the saved result straight away, before the page reloads.
  const [patched, setPatched] = useState<Record<string, TxRow>>({});
  const [editing, setEditing] = useState<string | null>(null);
  const [splitting, setSplitting] = useState<TxRow | null>(null);
  const [deleting, setDeleting] = useState<TxRow | null>(null);
  // Transaction details are hidden to begin with; the ⋮ menu shows them for one row. A refresh hides them again.
  const [shownDetails, setShownDetails] = useState<ReadonlySet<string>>(new Set());
  const toggleDetails = (id: string) =>
    setShownDetails((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const view = useMemo(() => rows.map((r) => patched[r.id] ?? r), [rows, patched]);

  // The table fills the screen down to the page bar at the bottom, and its rows scroll inside it (the heading stays in view).
  const box = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<number | null>(null);
  const hasRows = view.length > 0;
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      const pager = document.getElementById("tx-pager");
      // The page bar, the gap above it and the space under the page.
      const below = (pager?.offsetHeight ?? 0) + 16;
      const top = el.getBoundingClientRect().top + window.scrollY;
      setFit(Math.max(320, Math.floor(window.innerHeight - top - below)));
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(document.body);
    window.addEventListener("resize", measure);
    return () => {
      watch.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [hasRows]);
  const labels = options.settings.fields.labels;
  // A Debit and a Credit have different categories.
  const categoryGroups = useMemo(() => groupCategories(options.categories), [options.categories]);
  const creditCategoryGroups = useMemo(() => groupCategories(options.creditCategories), [options.creditCategories]);

  /** Saves a change to one row. Returns an error message, or null when saved. */
  const patch = useCallback(
    async (id: string, change: { reason?: string; categoryId?: string | null; split?: SplitChoice | null }): Promise<string | null> => {
      const result = await actions.patchEntry({ id, ...change });
      if (!result.ok) return result.error;
      setPatched((p) => ({ ...p, [id]: result.row }));
      router.refresh(); // totals, balances and the other panels
      return null;
    },
    [actions, router],
  );

  /**
   * The Split or Debt that changes with the category, saved with it: what Settings > Categories says for the new one (Office
   * puts the Debt on Office), and the Debt the old category put on stops when the category changes to something else.
   */
  const sharingFor = useCallback(
    (row: TxRow, categoryId: string | null): { split?: SplitChoice | null } => {
      const sheet = {
        debit: row.type === "DEBIT" ? "1" : "",
        credit: row.type === "CREDIT" ? "1" : "",
        splitKind: row.splitKind,
        shares: row.shares.map((s) => ({ partyId: s.partyId, method: "PERCENT" as const, value: String(Number(s.percent.toFixed(2))) })),
      };
      const next = rowCategorySharing(sheet, row.categoryId, categoryId, options);
      if (next.shares === undefined) return {};
      return { split: next.shares.length > 0 && next.splitKind ? { kind: next.splitKind, shares: [...next.shares] } : null };
    },
    [options],
  );

  const commitReason = useCallback(
    async (row: TxRow, reason: string) => {
      // A keyword in the new Reason fills the category, but only when the row has none (yours is never overwritten).
      const auto = !row.categoryId ? matchCategory(reason, keywordsFor(options, row.type)) : null;
      const problem = await patch(row.id, { reason, ...(auto ? { categoryId: auto, ...sharingFor(row, auto) } : {}) });
      if (problem) toast.error(problem);
      else if (auto) toast.success("Category picked from the reason.");
      return problem;
    },
    [patch, options, sharingFor],
  );

  const commitCategory = useCallback(
    async (row: TxRow, categoryId: string | null) => {
      const problem = await patch(row.id, { categoryId, ...sharingFor(row, categoryId) });
      if (problem) toast.error(problem);
    },
    [patch, sharingFor],
  );

  const commitCreditedBy = useCallback(
    async (row: TxRow, personId: string | null, otherDetail?: string) => {
      const result = await actions.setCreditedBy({ id: row.id, creditedById: personId, ...(otherDetail !== undefined ? { otherDetail } : {}) });
      if (!result.ok) return toast.error(result.error);
      const name = personId ? (options.persons.find((p) => p.id === personId)?.name ?? "") : "";
      setPatched((p) => ({ ...p, [row.id]: { ...row, creditedBy: name, creditedById: personId, creditedByOther: personId ? "" : (otherDetail ?? row.creditedByOther) } }));
      router.refresh();
    },
    [actions, options.persons, router],
  );

  const removeSplit = useCallback(
    async (row: TxRow) => {
      const problem = await patch(row.id, { split: null });
      if (problem) toast.error(problem);
      else toast.success("Split removed.");
    },
    [patch],
  );

  async function confirmDelete(): Promise<string | null> {
    if (!deleting) return null;
    const result = await actions.deleteEntry({ id: deleting.id });
    if (!result.ok) return result.error;
    toast.success("Transaction deleted. Totals and balances updated.");
    router.refresh();
    return null;
  }

  // Sorted by the amounts of the Debit or the Credit column, one of them at a time; without it the list goes by date.
  const amountSort = parseAmountSort(params.get("sort"));

  if (view.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed py-14 text-center">
        <Receipt className="size-7 text-muted-foreground" aria-hidden />
        <p className="font-medium">{filtered ? "No transactions match these filters" : "No transactions yet"}</p>
        <p className="max-w-sm text-sm text-muted-foreground">
          {filtered ? "Try a different month or date range, or clear the filters." : "Add your first entry, import a statement, or paste in a sheet of entries with Add Bulk."}
        </p>
        {!filtered ? (
          <Link href="/quick-pay" className="mt-1 text-sm font-medium underline underline-offset-4">
            Add an entry
          </Link>
        ) : null}
      </div>
    );
  }

  const cells = (row: TxRow) =>
    row.transfer
      ? {
          // A self transfer is one transaction between two banks: it has no category or split, and the Edit pop-up changes its banks,
          // amount, reason and date, or turns it back into a Debit or Credit.
          reason: <span className="px-1 text-sm">{row.reason || "—"}</span>,
          category: <span className="px-1 text-muted-foreground">—</span>,
          split: <span className="px-1 text-muted-foreground">—</span>,
          menu: <RowMenu onEdit={actions.saveTransfer ? () => setEditing(row.id) : null} onDelete={() => setDeleting(row)} details={null} />,
        }
      : {
    reason: <ReasonCell compact value={row.reason} onCommit={(text) => commitReason(row, text)} />,
    category: (
      <CascadingSelect
        compact
        clearable
        ariaLabel={`${labels.category} of ${row.reason || row.details || "this transaction"}`}
        groups={row.type === "CREDIT" ? creditCategoryGroups : categoryGroups}
        value={row.categoryId}
        triggerClassName={cn("h-7 rounded-md px-2 text-xs font-medium", row.categoryId && cn("border-transparent", pillTone(row.categoryId)))}
        onChange={(v) => void commitCategory(row, v)}
        placeholder={labels.category}
        searchPlaceholder="Search categories…"
      />
    ),
    split: <SplitCell row={row} label={labels.split} onOpen={() => setSplitting(row)} onRemove={() => void removeSplit(row)} />,
    menu: <RowMenu onEdit={() => setEditing(row.id)} onDelete={() => setDeleting(row)} details={row.details ? { shown: shownDetails.has(row.id), toggle: () => toggleDetails(row.id) } : null} />,
  };

  return (
    <>
      {/* Wide screens: a table */}
      <div ref={box} style={fit ? { maxHeight: fit } : undefined} className="hidden max-h-[calc(100dvh-14rem)] overflow-auto rounded-2xl border bg-card shadow-xs md:block">
        <table className="w-full min-w-[78rem] text-[13px] leading-tight">
          {/* The heading stays in view while the rows scroll */}
          <thead className="sticky top-0 z-10 border-b bg-muted shadow-[0_1px_0_var(--color-border)]">
            <tr>
              <th scope="col" className={TH}>
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays className={TH_ICON} aria-hidden />
                  Date &amp; Time
                  <button type="button" onClick={() => go(amountSort ? { sort: "" } : { order: descending ? "asc" : "" })} title={amountSort ? "Sorted by amount: press to sort by date" : descending ? "Newest first: press for oldest first" : "Oldest first: press for newest first"} aria-label={amountSort ? "Sort by date" : `Order: ${descending ? "new to old" : "old to new"}`} className={cn("rounded p-0.5 text-muted-foreground outline-none hover:bg-background/70 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50", amountSort && "opacity-40")}>
                    {descending ? <ArrowDown className="size-3.5" aria-hidden /> : <ArrowUp className="size-3.5" aria-hidden />}
                  </button>
                  <DateRangePicker iconOnly from={rawFrom} to={rawTo} max={today} ariaLabel="Filter dates" className="size-6 rounded border-0 bg-transparent [&_svg]:size-3.5" onChange={(r) => go({ from: r.from, to: r.to, month: "", all: "" })} />
                </span>
              </th>
              {show("reason") ? <th scope="col" className={TH}><span className="inline-flex items-center gap-1.5"><AlignLeft className={TH_ICON} aria-hidden />{labels.reason} <ColumnSearch label={labels.reason} value={params.get("q") ?? ""} onApply={(text) => go({ q: text })} /></span></th> : null}
              {show("category") ? <th scope="col" className={cn(TH, "w-44")}><span className="inline-flex items-center gap-1.5"><LayoutGrid className={TH_ICON} aria-hidden />{labels.category} <ColumnFilter label={labels.category} options={categoryFilter} selected={listOf(params.get("cats"))} onApply={(v) => go({ cats: v.join(",") })} /></span></th> : null}
              {show("through") ? <th scope="col" className={TH}><span className="inline-flex items-center gap-1.5"><Landmark className={TH_ICON} aria-hidden />Through <ColumnFilter label="Through" options={bankFilter} selected={listOf(params.get("banks"))} onApply={(v) => go({ banks: v.join(",") })} /></span></th> : null}
              {show("debit") ? <th scope="col" className={cn(TH, "text-right")}><span className="inline-flex items-center justify-end gap-1.5"><CircleArrowDown className={cn(TH_ICON, "text-red-500")} aria-hidden />Debit <ColumnFilter label="Type" sort={{ label: "Debit", value: sortOn(amountSort, "debit") }} options={kindFilter} selected={kinds} searchable={false} onApply={(v, s) => go({ types: v.join(","), sort: nextSort(amountSort, "debit", s) })} /></span></th> : null}
              {show("credit") ? <th scope="col" className={cn(TH, "text-right")}><span className="inline-flex items-center justify-end gap-1.5"><CircleArrowUp className={cn(TH_ICON, "text-green-600 dark:text-green-400")} aria-hidden />Credit <ColumnFilter label="Type" sort={{ label: "Credit", value: sortOn(amountSort, "credit") }} options={kindFilter} selected={kinds} searchable={false} onApply={(v, s) => go({ types: v.join(","), sort: nextSort(amountSort, "credit", s) })} /></span></th> : null}
              {show("balances") ? (
                <th scope="col" className={cn(TH, "text-right")}>
                  <span className="inline-flex items-center justify-end gap-1.5"><Wallet className={TH_ICON} aria-hidden />Balances</span>
                  <span className="block text-[11px] font-normal text-muted-foreground">Overall | Bank</span>
                </th>
              ) : null}
              {show("split") ? <th scope="col" className={TH}><span className="inline-flex items-center gap-1.5"><SquareSplitHorizontal className={TH_ICON} aria-hidden />{labels.split} <ColumnFilter label={labels.split} options={personFilter} selected={listOf(params.get("people"))} onApply={(v) => go({ people: v.join(",") })} /></span></th> : null}
              {show("creditedBy") ? <th scope="col" className={TH}><span className="inline-flex items-center gap-1.5"><UserRound className={TH_ICON} aria-hidden />Credited By <ColumnFilter label="Credited by" options={personFilter} selected={listOf(params.get("by"))} onApply={(v) => go({ by: v.join(",") })} /></span></th> : null}
              {/* The ⋮ menu stays at the right edge while the table scrolls sideways. */}
              <th scope="col" className="sticky right-0 z-20 w-10 border-l bg-muted px-1 py-2">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {view.map((row) => {
              const when = formatTransactionWhen(new Date(row.occurredAt));
              const c = cells(row);
              return (
                <Fragment key={row.id}>
                <tr className={cn("align-middle", rowTone(row))}>
                  <td className="px-3 py-1 whitespace-nowrap">
                    <p className="font-medium">{when.date}</p>
                    <p className="text-[11px] text-muted-foreground">{when.timeAndDay}</p>
                  </td>
                  {show("reason") ? <td className="max-w-60 px-2 py-1">{c.reason}</td> : null}
                  {show("category") ? <td className="px-3 py-1">{c.category}</td> : null}
                  {show("through") ? <td className="px-3 py-1 whitespace-nowrap">{row.bankName ? <span className="font-medium">{row.bankName}</span> : <span className="text-muted-foreground">–</span>}</td> : null}
                  {show("debit") ? <td className={cn("px-3 py-1 text-right font-semibold whitespace-nowrap tabular-nums", row.type !== "DEBIT" ? "text-muted-foreground" : row.transfer ? "text-yellow-700 dark:text-yellow-400" : "text-destructive")}>{row.type === "DEBIT" ? `${row.transfer ? "⇄ " : ""}${formatINR(row.amountPaise)}` : "–"}</td> : null}
                  {show("credit") ? <td className={cn("px-3 py-1 text-right font-semibold whitespace-nowrap tabular-nums", row.type === "CREDIT" && !row.transfer ? "text-success" : "text-muted-foreground")}>{row.type === "CREDIT" && !row.transfer ? formatINR(row.amountPaise) : "–"}</td> : null}
                  {show("balances") ? <td className="px-3 py-1 text-right whitespace-nowrap tabular-nums"><BalancesCell balance={balances[row.id]} /></td> : null}
                  {show("split") ? <td className="px-3 py-1">{c.split}</td> : null}
                  {show("creditedBy") ? <td className="px-3 py-1 whitespace-nowrap">{row.type === "CREDIT" && !row.transfer ? <CreditedBySelect row={row} persons={options.persons} onChange={commitCreditedBy} /> : <span className="px-1 text-muted-foreground">–</span>}</td> : null}
                  <td className="sticky right-0 z-[1] border-l bg-card px-1 py-1 text-right">{c.menu}</td>
                </tr>
                {shownDetails.has(row.id) && row.details ? (
                  <tr className="bg-muted/30">
                    <td colSpan={10 - hidden.size} className="px-4 py-2 text-xs break-words text-muted-foreground">
                      <span className="font-medium text-foreground">Transaction details: </span>
                      {row.details}
                    </td>
                  </tr>
                ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Phones: a card for each transaction */}
      <ul className="space-y-3 md:hidden">
        {view.map((row) => {
          const when = formatTransactionWhen(new Date(row.occurredAt));
          const c = cells(row);
          const debit = row.type === "DEBIT";
          return (
            <li key={row.id} className={cn("space-y-2 rounded-xl border p-3", rowTone(row))}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className={cn("text-lg font-semibold tabular-nums", row.transfer ? "text-yellow-700 dark:text-yellow-400" : debit ? "text-destructive" : "text-success")}>
                    {row.transfer ? "⇄ " : debit ? "−" : "+"}
                    {formatINR(row.amountPaise)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {when.date} · {when.timeAndDay}
                  </p>
                  {show("balances") && balances[row.id] ? (
                    <p className="mt-0.5 text-xs tabular-nums">
                      <span className="text-muted-foreground">Overall | Bank </span>
                      <BalancesCell balance={balances[row.id]} />
                    </p>
                  ) : null}
                </div>
                <div className="flex items-center gap-1">
                  {row.bankName ? <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-medium">{row.bankName}</span> : null}
                  {c.menu}
                </div>
              </div>
              {row.type === "CREDIT" && !row.transfer ? <div className="flex items-center gap-2 text-xs text-muted-foreground">Credited by <CreditedBySelect row={row} persons={options.persons} onChange={commitCreditedBy} /></div> : null}
              {row.details && shownDetails.has(row.id) ? <p className="text-xs break-words text-muted-foreground">{row.details}</p> : null}
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">{labels.reason}</p>
                {c.reason}
              </div>
              <div className="grid grid-cols-2 items-end gap-2">
                <div className="min-w-0 space-y-1">
                  <p className="text-xs font-medium text-muted-foreground">{labels.category}</p>
                  {c.category}
                </div>
                <div className="space-y-1">
                  <p className="text-xs font-medium text-muted-foreground">{labels.split}</p>
                  {c.split}
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      <EditEntryDialog
        entryId={editing}
        options={options}
        actions={actions}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setPatched((p) => {
            const rest = { ...p };
            if (editing) delete rest[editing];
            return rest;
          });
          router.refresh();
        }}
      />
      <SplitDialog row={splitting} options={options} actions={actions} onClose={() => setSplitting(null)} onSave={(choice) => patch(splitting!.id, { split: choice })} />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Delete this transaction?"
        description={deleting ? `${deleting.transfer ? "Self transfer" : deleting.type === "DEBIT" ? "Debit" : "Credit"} of ${formatINR(deleting.amountPaise)} will be removed from Transaction History, and the totals and the bank ${deleting.transfer ? "balances" : "balance"} will be recalculated. This cannot be undone.` : ""}
        confirmLabel="Delete transaction"
        onConfirm={confirmDelete}
      />
    </>
  );
}

/** "₹4,578.00 | ₹250.00": the money in all banks and Cash, then the transaction's own bank, right after it. A self transfer shows both banks. */
function BalancesCell({ balance }: { balance: TxBalance | undefined }) {
  if (!balance) return <span className="text-muted-foreground">–</span>;
  const money = (paise: number, title: string) => <span title={title} className={cn(paise < 0 && "text-destructive")}>{formatINR(paise)}</span>;
  return (
    <>
      <span className="font-semibold">{money(balance.overallPaise, "Overall balance after this transaction")}</span>
      <span className="px-1.5 text-muted-foreground" aria-hidden>|</span>
      {balance.bankPaise === null ? <span className="text-muted-foreground">–</span> : money(balance.bankPaise, "Bank balance after this transaction")}
      {balance.toBankPaise === null ? null : <> → {money(balance.toBankPaise, "Balance of the bank the money went to")}</>}
    </>
  );
}

/** The Reason: click to edit in place. Enter or leaving the box saves; Escape cancels. */
export function ReasonCell({ value, onCommit, compact = false }: { value: string; onCommit: (text: string) => Promise<string | null>; /** One line, for the Transaction History table (the full text is in the tooltip). */ compact?: boolean }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(value);
  const [saving, setSaving] = useState(false);
  const finished = useRef(false);

  async function commit() {
    if (finished.current) return;
    finished.current = true;
    const next = text.trim();
    if (next === value.trim()) return setEditing(false);
    setSaving(true);
    const problem = await onCommit(next);
    setSaving(false);
    // On a problem the old text stays (the message was shown); either way the box closes.
    if (problem) setText(value);
    setEditing(false);
  }

  if (!editing) {
    return (
      <button
        type="button"
        onClick={() => {
          finished.current = false;
          setText(value);
          setEditing(true);
        }}
        className={cn("group flex w-full items-center gap-1.5 rounded-md px-1.5 text-left hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none", compact ? "min-h-7 py-0.5" : "min-h-8 py-1")}
        title={compact && value ? value : undefined}
        aria-label={value ? `Edit reason: ${value}` : "Add a reason"}
      >
        <span className={cn("min-w-0 flex-1", compact ? "truncate" : "break-words", !value && "text-muted-foreground")}>{value || "Add reason…"}</span>
        <Pencil className="size-3 shrink-0 text-muted-foreground opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 max-md:opacity-60" aria-hidden />
      </button>
    );
  }
  return (
    <Input
      autoFocus
      value={text}
      maxLength={MAX_REASON_LENGTH}
      disabled={saving}
      aria-label="Reason"
      onChange={(e) => setText(e.target.value)}
      onBlur={() => void commit()}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          void commit();
        } else if (e.key === "Escape") {
          finished.current = true;
          setText(value);
          setEditing(false);
        }
      }}
      className="h-8 text-base sm:text-sm"
    />
  );
}

/** The Split box: tick it to choose the people and their shares; each person and share shows beside it, and clicking them changes it. */
function SplitCell({ row, label, onOpen, onRemove }: { row: TxRow; label: string; onOpen: () => void; onRemove: () => void }) {
  const on = row.shares.length > 0;
  return (
    <div className="flex items-center gap-2">
      <Checkbox checked={on} onCheckedChange={(next) => (next === true ? onOpen() : onRemove())} aria-label={`${label}: ${on ? "on, untick to remove" : "off, tick to split"}`} />
      {on ? (
        <button type="button" onClick={onOpen} className="flex max-w-72 flex-wrap items-center gap-x-1.5 rounded-md bg-primary/10 px-1.5 py-0.5 text-left text-[11px] leading-4 whitespace-nowrap text-primary hover:bg-primary/15" title="Change the split">
          {row.splitKind === "DEBT" ? <span className="text-[10px] font-semibold tracking-wide text-primary/80 uppercase">Debt ·</span> : null}
          {row.shares.map((share) => (
            <span key={share.partyId}>
              <span className="font-medium">{share.name}</span>
              <span> · {formatPercent(share.percent)}</span>
              <span> · {formatINR(share.sharePaise)}</span>
            </span>
          ))}
        </button>
      ) : null}
    </div>
  );
}

/** ⋮ menu: Edit (opens the pop-up) and Delete. */
export function RowMenu({ onEdit, onDelete, details }: { onEdit: (() => void) | null; onDelete: () => void; details: { shown: boolean; toggle: () => void } | null }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Row actions" />}>
        <MoreVertical />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        {onEdit ? (
          <DropdownMenuItem onClick={onEdit}>
            <Pencil /> Edit
          </DropdownMenuItem>
        ) : null}
        {details ? (
          <DropdownMenuItem onClick={details.toggle}>
            {details.shown ? <EyeOff /> : <Eye />} {details.shown ? "Hide transaction details" : "Show transaction details"}
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem onClick={onDelete} className="text-destructive focus:text-destructive">
          <Trash2 /> Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The Credited By of a Credit, changed right in the table: Others, or one of your people. */
function CreditedBySelect({ row, persons, onChange }: { row: TxRow; persons: { id: string; name: string }[]; onChange: (row: TxRow, personId: string | null, otherDetail?: string) => Promise<unknown> }) {
  const [busy, setBusy] = useState(false);
  const [detail, setDetail] = useState(row.creditedByOther ?? "");
  return (
    <span className="inline-flex items-center gap-1">
    <SearchSelect
      aria-label="Credited by"
      value={row.creditedById ?? ""}
      disabled={busy}
      onChange={async (e) => {
        setBusy(true);
        await onChange(row, e.target.value || null);
        setBusy(false);
      }}
      className="h-8 max-w-40 rounded-md border border-input bg-background px-2 text-base text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60 sm:text-sm"
    >
      <option value="">Others</option>
      {persons.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
        </option>
      ))}
    </SearchSelect>
    {/* Others asks who it was; saved when you leave the box. */}
    {!row.creditedById ? (
      <input
        aria-label="Credited by: Others details"
        placeholder="Who?"
        maxLength={100}
        value={detail}
        disabled={busy}
        onChange={(e) => setDetail(e.target.value)}
        onBlur={async () => {
          if (detail.trim() === (row.creditedByOther ?? "")) return;
          setBusy(true);
          await onChange(row, null, detail.trim());
          setBusy(false);
        }}
        className="h-8 w-32 rounded-md border border-input bg-background px-2 text-base outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:text-sm"
      />
    ) : null}
    </span>
  );
}

const TH = "bg-muted px-3 py-2 text-left text-xs font-semibold whitespace-nowrap text-foreground";
const TH_ICON = "size-3.5 shrink-0 text-primary";

/** Soft colours for category pills, picked from the id so one category always has the same colour. */
const PILLS = [
  "bg-slate-100 text-slate-800 dark:bg-slate-500/15 dark:text-slate-200",
  "bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-200",
  "bg-violet-100 text-violet-900 dark:bg-violet-500/15 dark:text-violet-200",
  "bg-emerald-100 text-emerald-900 dark:bg-emerald-500/15 dark:text-emerald-200",
  "bg-rose-100 text-rose-900 dark:bg-rose-500/15 dark:text-rose-200",
  "bg-sky-100 text-sky-900 dark:bg-sky-500/15 dark:text-sky-200",
  "bg-orange-100 text-orange-900 dark:bg-orange-500/15 dark:text-orange-200",
  "bg-teal-100 text-teal-900 dark:bg-teal-500/15 dark:text-teal-200",
];

function hashOf(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** The colour of a category's pill. */
export const pillTone = (id: string | null) => (id ? PILLS[hashOf(id) % PILLS.length] : "");
