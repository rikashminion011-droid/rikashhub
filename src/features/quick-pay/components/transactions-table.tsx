"use client";

import { Eye, EyeOff, MoreVertical, Pencil, Receipt, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useCallback, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { CascadingSelect } from "@/components/shared/cascading-select";
import { ConfirmDialog } from "@/components/shared/option-dialogs";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { formatINR } from "@/lib/finance";
import { cn } from "@/lib/utils";
import type { deleteEntryAction, patchEntryAction, setCreditedByAction, QuickAddActions, QuickPayActions } from "../actions";
import { keywordsFor } from "../availability";
import { groupCategories } from "../cascade";
import { formatTransactionWhen } from "../datetime";
import { matchCategory } from "../keywords";
import { formatPercent } from "../split";
import type { QuickPayOptions, TxRow } from "../types";
import { MAX_REASON_LENGTH } from "../validation";
import { rowTone } from "../row-tone";
import { DateRangePicker } from "@/components/shared/date-picker";
import { sharedCategories } from "../availability";
import { ColumnFilter, ColumnSearch } from "./column-filter";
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
}

/**
 * The Transaction History list. The Reason, Category and Split of every row can be changed right in the table; the ⋮ menu
 * opens a pop-up to edit everything about a transaction, or deletes it. On a phone each transaction is a card.
 */
export function TransactionsTable({
  rows,
  filtered,
  options,
  actions,
}: {
  rows: readonly TxRow[];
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

  const commitReason = useCallback(
    async (row: TxRow, reason: string) => {
      // A keyword in the new Reason fills the category, but only when the row has none (yours is never overwritten).
      const auto = !row.categoryId ? matchCategory(reason, keywordsFor(options, row.type)) : null;
      const problem = await patch(row.id, { reason, ...(auto ? { categoryId: auto } : {}) });
      if (problem) toast.error(problem);
      else if (auto) toast.success("Category picked from the reason.");
      return problem;
    },
    [patch, options],
  );

  const commitCategory = useCallback(
    async (row: TxRow, categoryId: string | null) => {
      const problem = await patch(row.id, { categoryId });
      if (problem) toast.error(problem);
    },
    [patch],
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
          // A self transfer is one transaction between two banks: it can be deleted, but not edited like a payment.
          reason: <span className="px-1 text-sm">{row.reason || "—"}</span>,
          category: <span className="px-1 text-muted-foreground">—</span>,
          split: <span className="px-1 text-muted-foreground">—</span>,
          menu: <RowMenu onEdit={null} onDelete={() => setDeleting(row)} details={null} />,
        }
      : {
    reason: <ReasonCell value={row.reason} onCommit={(text) => commitReason(row, text)} />,
    category: (
      <CascadingSelect
        compact
        clearable
        ariaLabel={`${labels.category} of ${row.reason || row.details || "this transaction"}`}
        groups={row.type === "CREDIT" ? creditCategoryGroups : categoryGroups}
        value={row.categoryId}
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
      <div className="hidden max-h-[calc(100dvh-14rem)] overflow-auto rounded-xl border bg-card md:block">
        <table className="w-full min-w-[72rem] text-sm">
          {/* The heading stays in view while the rows scroll */}
          <thead className="sticky top-0 z-10 border-b bg-muted text-xs text-muted-foreground shadow-[0_1px_0_var(--color-border)]">
            <tr>
              <th scope="col" className="bg-muted px-3 py-2.5 text-left font-medium "><span className="inline-flex items-center gap-1">Date &amp; Time <DateRangePicker iconOnly from={rawFrom} to={rawTo} max={today} ariaLabel="Filter dates" className="size-6 rounded border-0 bg-transparent [&_svg]:size-3.5" onChange={(r) => go({ from: r.from, to: r.to, month: "", all: "" })} /></span></th>
              <th scope="col" className="bg-muted px-3 py-2.5 text-right font-medium"><span className="inline-flex items-center justify-end gap-1">Debit <ColumnFilter label="Type" options={kindFilter} selected={kinds} searchable={false} onApply={(v) => go({ types: v.join(",") })} /></span></th>
              <th scope="col" className="bg-muted px-3 py-2.5 text-right font-medium"><span className="inline-flex items-center justify-end gap-1">Credit <ColumnFilter label="Type" options={kindFilter} selected={kinds} searchable={false} onApply={(v) => go({ types: v.join(",") })} /></span></th>
              <th scope="col" className="bg-muted px-3 py-2.5 text-left font-medium "><span className="inline-flex items-center gap-1">{labels.reason} <ColumnSearch label={labels.reason} value={params.get("q") ?? ""} onApply={(text) => go({ q: text })} /></span></th>
              <th scope="col" className="bg-muted px-3 py-2.5 text-left font-medium "><span className="inline-flex items-center gap-1">Through <ColumnFilter label="Through" options={bankFilter} selected={listOf(params.get("banks"))} onApply={(v) => go({ banks: v.join(",") })} /></span></th>
              <th scope="col" className="bg-muted px-3 py-2.5 text-left font-medium w-44"><span className="inline-flex items-center gap-1">{labels.category} <ColumnFilter label={labels.category} options={categoryFilter} selected={listOf(params.get("cats"))} onApply={(v) => go({ cats: v.join(",") })} /></span></th>
              <th scope="col" className="bg-muted px-3 py-2.5 text-left font-medium "><span className="inline-flex items-center gap-1">{labels.split} <ColumnFilter label={labels.split} options={personFilter} selected={listOf(params.get("people"))} onApply={(v) => go({ people: v.join(",") })} /></span></th>
              <th scope="col" className="bg-muted px-3 py-2.5 text-left font-medium "><span className="inline-flex items-center gap-1">Credited By <ColumnFilter label="Credited by" options={personFilter} selected={listOf(params.get("by"))} onApply={(v) => go({ by: v.join(",") })} /></span></th>
              <th scope="col" className="w-12 bg-muted px-2 py-2.5">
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
                <tr className={cn("align-top", rowTone(row))}>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    <p className="font-medium">{when.date}</p>
                    <p className="text-xs text-muted-foreground">{when.timeAndDay}</p>
                  </td>
                  <td className={cn("px-3 py-2.5 text-right font-medium tabular-nums", row.transfer ? "text-yellow-700" : "text-destructive")}>{row.type === "DEBIT" ? `${row.transfer ? "⇄ " : ""}${formatINR(row.amountPaise)}` : ""}</td>
                  <td className="px-3 py-2.5 text-right font-medium text-success tabular-nums">{row.type === "CREDIT" && !row.transfer ? formatINR(row.amountPaise) : ""}</td>
                  <td className="max-w-56 px-3 py-1.5">{c.reason}</td>
                  <td className="px-3 py-2.5 whitespace-nowrap">{row.bankName || <span className="text-muted-foreground">—</span>}</td>
                  <td className="px-3 py-1.5">{c.category}</td>
                  <td className="px-3 py-2">{c.split}</td>
                  <td className="px-3 py-1.5 whitespace-nowrap">{row.type === "CREDIT" && !row.transfer ? <CreditedBySelect row={row} persons={options.persons} onChange={commitCreditedBy} /> : ""}</td>
                  <td className="px-2 py-1.5 text-right">{c.menu}</td>
                </tr>
                {shownDetails.has(row.id) && row.details ? (
                  <tr className="bg-muted/30">
                    <td colSpan={9} className="px-3 py-2 text-xs break-words text-muted-foreground">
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
                  <p className={cn("text-lg font-semibold tabular-nums", row.transfer ? "text-yellow-700" : debit ? "text-destructive" : "text-success")}>
                    {row.transfer ? "⇄ " : debit ? "−" : "+"}
                    {formatINR(row.amountPaise)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {when.date} · {when.timeAndDay}
                  </p>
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
        description={deleting ? `${deleting.type === "DEBIT" ? "Debit" : "Credit"} of ${formatINR(deleting.amountPaise)} will be removed from Transaction History, and the totals and the bank balance will be recalculated. This cannot be undone.` : ""}
        confirmLabel="Delete transaction"
        onConfirm={confirmDelete}
      />
    </>
  );
}

/** The Reason: click to edit in place. Enter or leaving the box saves; Escape cancels. */
export function ReasonCell({ value, onCommit }: { value: string; onCommit: (text: string) => Promise<string | null> }) {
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
        className="group flex min-h-8 w-full items-center gap-1.5 rounded-md px-1.5 py-1 text-left hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        aria-label={value ? `Edit reason: ${value}` : "Add a reason"}
      >
        <span className={cn("min-w-0 flex-1 break-words", !value && "text-muted-foreground")}>{value || "Add reason…"}</span>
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
    <div className="flex flex-wrap items-start gap-x-2 gap-y-1">
      <Checkbox className="mt-0.5" checked={on} onCheckedChange={(next) => (next === true ? onOpen() : onRemove())} aria-label={`${label}: ${on ? "on, untick to remove" : "off, tick to split"}`} />
      {on ? (
        <button type="button" onClick={onOpen} className="flex flex-col gap-0.5 rounded-md bg-amber-50 px-2 py-0.5 text-left text-xs text-amber-900 hover:bg-amber-100" title="Change the split">
          {row.splitKind === "DEBT" ? <span className="text-[10px] font-semibold tracking-wide text-amber-700 uppercase">Debt</span> : null}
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
    <select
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
    </select>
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
