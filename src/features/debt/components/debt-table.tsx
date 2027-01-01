"use client";

import { Loader2, ReceiptText, Search, Trash2, UsersRound, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ChoiceControl } from "@/components/shared/choice-control";
import { DateRangePicker } from "@/components/shared/date-picker";
import { ColumnFilter } from "@/features/quick-pay/components/column-filter";
import { DeleteManualDebt } from "./delete-manual-debt";
import { GroupedItems, ListViewSwitch, useListView } from "./list-view";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { istDateOf, istTimeOf } from "@/features/quick-pay/datetime";
import { formatPercent } from "@/features/quick-pay/split";
import { formatINR } from "@/lib/finance";
import { cn } from "@/lib/utils";
import type { DebtSettings } from "@/features/quick-pay/settings-model";
import type { DebtActions } from "../actions";
import { filterByPayment, FIRST_PEOPLE, visibleDebtRows, type PaymentFilter } from "../view";
import type { DebtHistory, DebtItem, DebtRow, DebtSummary } from "../types";

const when = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true });

/** What is left to pay, in words and colour: owes, settled, or paid ahead. */
function Remaining({ paise }: { paise: number }) {
  if (paise === 0) return <span className="font-semibold text-success tabular-nums">Settled</span>;
  return (
    <span className={cn("font-semibold tabular-nums", paise > 0 ? "text-destructive" : "text-success")}>
      {formatINR(Math.abs(paise))}
      {paise < 0 ? " ahead" : ""}
    </span>
  );
}

const PAYMENT_FILTERS = [
  { value: "all", label: "All" },
  { value: "settled", label: "Settled" },
  { value: "pending", label: "Pending payment" },
] as const satisfies readonly { value: PaymentFilter; label: string }[];

/**
 * One row for every person: what they owe from splits, what they have paid, and what remains. The payment filter narrows the
 * list; under All it starts with the first few people, and "Show all" lists everyone.
 */
export function DebtTable({ summary: full, actions, settings, range, query }: { summary: DebtSummary; actions: DebtActions; settings: DebtSettings; range: { from: string | null; to: string | null; hdfc?: { from: string; to: string } | null }; query: string }) {
  const [openId, setOpenId] = useState<string | null>(null);
  // Settings decides who is listed and which columns show.
  const everyone = visibleDebtRows(full, settings);
  const [filter, setFilter] = useState<PaymentFilter>("all");
  const [showAll, setShowAll] = useState(false);
  // The totals cover everyone the filter matches, including people not shown until "Show all".
  const summary = filterByPayment(everyone, filter);
  const rows = filter === "all" && !showAll ? summary.rows.slice(0, FIRST_PEOPLE) : summary.rows;
  const total = everyone.rows.length;
  const col = settings.columns;

  if (total === 0) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed py-14 text-center">
        <UsersRound className="size-7 text-muted-foreground" aria-hidden />
        <p className="font-medium">{full.rows.length === 0 ? "No users yet" : "Nobody to show"}</p>
        <p className="max-w-sm text-sm text-muted-foreground">
          {full.rows.length === 0
            ? "Add the people you split expenses with in Settings. They appear here automatically."
            : "Everyone is hidden or settled under your Debt settings. Change them in Settings."}
        </p>
        <Link href={full.rows.length === 0 ? "/quick-pay/settings?tab=split" : "/quick-pay/settings?tab=debt"} className="mt-1 text-sm font-medium underline underline-offset-4">
          {full.rows.length === 0 ? "Add users" : "Debt settings"}
        </Link>
      </div>
    );
  }

  return (
    <>
      <ChoiceControl choices={PAYMENT_FILTERS} value={filter} onChange={setFilter} label="Payment status" />

      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed px-4 py-10 text-center text-sm text-muted-foreground">
          {filter === "pending" ? "Nobody has a pending payment." : settings.hideSettled ? "Settled people are hidden in your Debt settings." : "Nobody is settled yet."}
        </p>
      ) : null}

      {/* Wide screens: a table */}
      <div className={cn("hidden overflow-x-auto rounded-xl border bg-card", rows.length > 0 && "md:block")}>
        <table className="w-full min-w-[44rem] text-sm">
          <thead className="border-b bg-muted/50 text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="px-4 py-2.5 text-left font-medium">User Name</th>
              {col.splitAmount ? <th scope="col" className="px-4 py-2.5 text-right font-medium">Split &amp; Debt</th> : null}
              <th scope="col" className="px-4 py-2.5 text-right font-medium">Shopping</th>
              <th scope="col" className="px-4 py-2.5 text-right font-medium">Credit Portal</th>
              <th scope="col" className="px-4 py-2.5 text-right font-medium">Total Debt</th>
              {col.splitPercent ? <th scope="col" className="px-4 py-2.5 text-right font-medium">Split Percentage</th> : null}
              {col.paid ? <th scope="col" className="px-4 py-2.5 text-right font-medium">Amount Paid</th> : null}
              {col.remaining ? <th scope="col" className="px-4 py-2.5 text-right font-medium">Remaining Amount</th> : null}
              {col.details ? <th scope="col" className="px-4 py-2.5 text-right font-medium">Transaction Details</th> : null}
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((row) => (
              <tr key={row.partyId} className="hover:bg-muted/30">
                <td className="px-4 py-3 font-medium">
                  <Link href={`/debt/${row.partyId}${query}`} className="underline-offset-4 hover:underline">
                    {row.name}
                  </Link>
                </td>
                {col.splitAmount ? <td className="px-4 py-3 text-right tabular-nums">{formatINR(row.totalSplitPaise)}</td> : null}
                <td className="px-4 py-3 text-right tabular-nums">{formatINR(row.shoppingPaise)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{formatINR(row.portalPaise)}</td>
                <td className="px-4 py-3 text-right font-semibold tabular-nums">{formatINR(row.totalDebtPaise)}</td>
                {col.splitPercent ? <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">{row.splitPercent === null ? "—" : formatPercent(row.splitPercent)}</td> : null}
                {col.paid ? <td className="px-4 py-3 text-right tabular-nums text-success">{formatINR(row.paidPaise)}</td> : null}
                {col.remaining ? (
                  <td className="px-4 py-3 text-right">
                    <Remaining paise={row.remainingPaise} />
                  </td>
                ) : null}
                {col.details ? (
                  <td className="px-4 py-2 text-right">
                    <Button type="button" variant="outline" size="sm" onClick={() => setOpenId(row.partyId)}>
                      <ReceiptText /> View{row.splitCount ? ` (${row.splitCount})` : ""}
                    </Button>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t bg-muted/30 font-semibold">
              <td className="px-4 py-3">Total{rows.length < summary.rows.length ? ` (all ${summary.rows.length})` : ""}</td>
              {col.splitAmount ? <td className="px-4 py-3 text-right tabular-nums">{formatINR(summary.totalSplitPaise)}</td> : null}
              <td className="px-4 py-3 text-right tabular-nums">{formatINR(summary.totalShoppingPaise)}</td>
              <td className="px-4 py-3 text-right tabular-nums">{formatINR(summary.totalPortalPaise)}</td>
              <td className="px-4 py-3 text-right tabular-nums">{formatINR(summary.totalDebtPaise)}</td>
              {col.splitPercent ? <td /> : null}
              {col.paid ? <td className="px-4 py-3 text-right tabular-nums text-success">{formatINR(summary.totalPaidPaise)}</td> : null}
              {col.remaining ? (
                <td className="px-4 py-3 text-right">
                  <Remaining paise={summary.totalRemainingPaise} />
                </td>
              ) : null}
              {col.details ? <td /> : null}
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Phones: a card for each person */}
      <ul className="space-y-3 md:hidden">
        {rows.map((row) => (
          <li key={row.partyId} className="space-y-3 rounded-xl border bg-card p-3">
            <div className="flex items-center justify-between gap-2">
              <Link href={`/debt/${row.partyId}${query}`} className="text-base font-semibold underline-offset-4 hover:underline">
                {row.name}
              </Link>
              {col.remaining ? <Remaining paise={row.remainingPaise} /> : null}
            </div>
            <dl className="grid grid-cols-3 gap-2 text-xs">
              <div>
                <dt className="text-muted-foreground">Shopping</dt>
                <dd className="font-medium tabular-nums">{formatINR(row.shoppingPaise)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Credit Portal</dt>
                <dd className="font-medium tabular-nums">{formatINR(row.portalPaise)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Total debt</dt>
                <dd className="font-semibold tabular-nums">{formatINR(row.totalDebtPaise)}</dd>
              </div>
            </dl>
            {col.splitAmount || col.splitPercent || col.paid ? (
              <dl className="grid grid-cols-3 gap-2 text-xs">
                {col.splitAmount ? (
                  <div>
                    <dt className="text-muted-foreground">Split total</dt>
                    <dd className="font-medium tabular-nums">{formatINR(row.totalSplitPaise)}</dd>
                  </div>
                ) : null}
                {col.splitPercent ? (
                  <div>
                    <dt className="text-muted-foreground">Split %</dt>
                    <dd className="font-medium tabular-nums">{row.splitPercent === null ? "—" : formatPercent(row.splitPercent)}</dd>
                  </div>
                ) : null}
                {col.paid ? (
                  <div>
                    <dt className="text-muted-foreground">Paid</dt>
                    <dd className="font-medium tabular-nums text-success">{formatINR(row.paidPaise)}</dd>
                  </div>
                ) : null}
              </dl>
            ) : null}
            {col.details ? (
              <Button nativeButton={false} variant="outline" size="sm" className="w-full" render={<Link href={`/debt/${row.partyId}${query}`} />}>
                <ReceiptText /> Transaction details{row.splitCount ? ` (${row.splitCount})` : ""}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>

      {rows.length < total ? (
        <div className="flex justify-center">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setFilter("all");
              setShowAll(true);
            }}
          >
            Show all ({total})
          </Button>
        </div>
      ) : filter === "all" && total > FIRST_PEOPLE ? (
        <div className="flex justify-center">
          <Button type="button" variant="outline" onClick={() => setShowAll(false)}>
            Show less
          </Button>
        </div>
      ) : null}

      <Dialog open={openId !== null} onOpenChange={(open) => !open && setOpenId(null)}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-[min(96rem,calc(100vw-2rem))]">
          {openId ? <HistoryBody key={openId} partyId={openId} actions={actions} range={range} /> : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function HistoryBody({ partyId, actions, range }: { partyId: string; actions: DebtActions; range: { from: string | null; to: string | null; hdfc?: { from: string; to: string } | null } }) {
  const router = useRouter();
  const [view] = useListView();
  const [history, setHistory] = useState<DebtHistory | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void actions.getHistory({ partyId, ...range }).then((result) => {
      if (cancelled) return;
      if (result.ok) setHistory(result.history);
      else setError(result.error);
    });
    return () => {
      cancelled = true;
    };
  }, [actions, partyId, range]);

  if (error) {
    return (
      <>
        <DialogHeader>
          <DialogTitle>Transaction details</DialogTitle>
        </DialogHeader>
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      </>
    );
  }
  if (!history) {
    return (
      <>
        <DialogHeader>
          <DialogTitle>Transaction details</DialogTitle>
          <DialogDescription>Loading…</DialogDescription>
        </DialogHeader>
        <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Loading…
        </p>
      </>
    );
  }

  const { row } = history;
  const owed = history.items.filter((i) => i.source !== "PAYMENT");
  // After a payment is added or removed, the same period is loaded again, so the dialog and the totals behind it agree.
  const update = () => {
    void actions.getHistory({ partyId, ...range }).then((result) => result.ok && setHistory(result.history));
    router.refresh();
  };

  return (
    <div className="min-w-0 space-y-5">
      <DialogHeader>
        <DialogTitle>{row.name}</DialogTitle>
        <DialogDescription>Everything {row.name} owes from splits, debts, shopping and credit portals, and every payment made.</DialogDescription>
      </DialogHeader>

      <div className="grid grid-cols-3 gap-2">
        <Stat label="Total debt" value={formatINR(row.totalDebtPaise)} />
        <Stat label="Paid" value={formatINR(row.paidPaise)} tone="good" />
        <Stat label={row.remainingPaise < 0 ? "Paid ahead" : "Remaining"} value={formatINR(Math.abs(row.remainingPaise))} tone={row.remainingPaise > 0 ? "bad" : "good"} />
      </div>

      <PaymentForm partyId={row.partyId} actions={actions} onDone={() => update()} />

      <section aria-labelledby="payments-heading" className="space-y-2">
        <h3 id="payments-heading" className="text-sm font-semibold">Payments ({history.payments.length})</h3>
        {history.payments.length === 0 ? (
          <p className="text-sm text-muted-foreground">No payments yet.</p>
        ) : (
          <ul className="divide-y rounded-xl border">
            {history.payments.map((p) => (
              <li key={p.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                <span className="font-semibold tabular-nums text-success">{formatINR(p.amountPaise)}</span>
                <span className="min-w-0 flex-1 truncate text-muted-foreground">{p.note || "—"}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{when.format(new Date(p.paidAt))}</span>
                <DeletePayment id={p.id} partyId={row.partyId} actions={actions} onDone={() => update()} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="splits-heading" className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="splits-heading" className="text-sm font-semibold">Everything owed ({owed.length})</h3>
          {owed.length > 0 ? <ListViewSwitch /> : null}
        </div>
        {view === "category" && owed.length > 0 ? <GroupedItems items={owed} action={(i) => (i.source === "MANUAL" ? <DeleteManualDebt id={i.id.replace("manual:", "")} /> : null)} /> : <DebtItems items={owed} />}
      </section>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "good" | "bad" }) {
  return (
    <div className="rounded-xl border px-3 py-2">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn("text-base font-semibold tabular-nums sm:text-lg", tone === "good" && "text-success", tone === "bad" && "text-destructive")}>{value}</p>
    </div>
  );
}

function PaymentForm({ partyId, actions, onDone }: { partyId: string; actions: DebtActions; onDone: (h: DebtHistory) => void }) {
  const now = new Date();
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(istDateOf(now));
  const [time, setTime] = useState(istTimeOf(now));
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    const result = await actions.addPayment({ partyId, amount, date, time, note });
    setSaving(false);
    if (!result.ok) return setError(result.error);
    setAmount("");
    setNote("");
    toast.success("Payment recorded. The remaining amount is updated.");
    onDone(result.history);
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-2 rounded-xl border bg-muted/30 p-3">
      <p className="text-sm font-semibold">Record a payment</p>
      <div className="grid gap-2 sm:grid-cols-[8rem_9rem_7rem_minmax(0,1fr)_auto]">
        <div className="relative">
          <span aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-xs text-muted-foreground">₹</span>
          <Input aria-label="Amount paid" inputMode="decimal" placeholder="Amount" value={amount} onChange={(e) => setAmount(e.target.value)} className="h-10 pl-6 text-base tabular-nums sm:text-sm" />
        </div>
        <Input aria-label="Date paid" type="date" value={date} max={istDateOf(new Date())} onChange={(e) => setDate(e.target.value)} className="h-10 text-base sm:text-sm" />
        <Input aria-label="Time paid" type="time" value={time} onChange={(e) => setTime(e.target.value)} className="h-10 text-base sm:text-sm" />
        <Input aria-label="Note" placeholder="Note (optional)" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} className="h-10 text-base sm:text-sm" />
        <Button type="submit" disabled={saving || amount.trim() === ""}>
          {saving ? <Loader2 className="animate-spin" /> : null} Add payment
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </form>
  );
}

function DeletePayment({ id, partyId, actions, onDone }: { id: string; partyId: string; actions: DebtActions; onDone: (h: DebtHistory) => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label="Delete this payment"
      disabled={busy}
      className="text-muted-foreground hover:text-destructive"
      onClick={async () => {
        setBusy(true);
        const result = await actions.deletePayment({ id, partyId });
        setBusy(false);
        if (!result.ok) return toast.error(result.error);
        toast.success("Payment deleted.");
        onDone(result.history);
      }}
    >
      {busy ? <Loader2 className="animate-spin" /> : <Trash2 />}
    </Button>
  );
}

const SOURCE_LABEL = { SPLIT: "Split", DEBT: "Debt", SHOPPING: "Shopping", CREDIT_PORTAL: "Credit Portal", MANUAL: "Added debt", PAYMENT: "Payment" } as const;

/**
 * Every line behind a person's total: date, type, reason, category, portal or platform, what is owed, and what was paid or
 * credited (its own green column). Each reason opens its original entry. `flat` draws it as a plain table with the totals under
 * it (the person's page); otherwise it is a small scrolling box (the pop-up).
 */
export function DebtItems({ items, flat = false }: { items: DebtItem[]; flat?: boolean }) {
  // On the person's page: a search over every column and a filter on each column header. They only narrow what is shown.
  const [q, setQ] = useState("");
  const [range, setRange] = useState({ from: "", to: "" });
  const [types, setTypes] = useState<string[]>([]);
  const [cats, setCats] = useState<string[]>([]);
  const [places, setPlaces] = useState<string[]>([]);
  const today = istDateOf(new Date());

  const typeOptions = useMemo(() => [...new Set(items.map((i) => i.source))].map((s) => ({ value: s, label: SOURCE_LABEL[s] })), [items]);
  const catOptions = useMemo(() => [...new Set(items.map((i) => i.category).filter(Boolean))].sort().map((v) => ({ value: v, label: v })), [items]);
  const placeOptions = useMemo(() => [...new Set(items.map((i) => i.related).filter(Boolean))].sort().map((v) => ({ value: v, label: v })), [items]);
  const shownItems = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return items.filter((i) => {
      const day = istDateOf(new Date(i.occurredAt));
      if (range.from && day < range.from) return false;
      if (range.to && day > range.to) return false;
      if (types.length > 0 && !types.includes(i.source)) return false;
      if (cats.length > 0 && !cats.includes(i.category)) return false;
      if (places.length > 0 && !places.includes(i.related)) return false;
      return !needle || [when.format(new Date(i.occurredAt)), SOURCE_LABEL[i.source], i.reason, i.category, i.related, formatINR(i.amountPaise)].join(" ").toLowerCase().includes(needle);
    });
  }, [items, q, range, types, cats, places]);
  const narrowed = q.trim() !== "" || range.from !== "" || range.to !== "" || types.length > 0 || cats.length > 0 || places.length > 0;

  if (items.length === 0) return <p className="text-sm text-muted-foreground">Nothing is recorded in this period.</p>;
  const owed = shownItems.filter((i) => i.source !== "PAYMENT").reduce((s, i) => s + i.amountPaise, 0);
  const paid = shownItems.filter((i) => i.source === "PAYMENT").reduce((s, i) => s + i.amountPaise, 0);
  const showPaid = items.some((i) => i.source === "PAYMENT") || flat;
  return (
    <div className="space-y-3">
      {flat ? (
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-52 flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search transactions" aria-label="Search all transactions" className="h-10 w-full rounded-lg border border-input bg-background pr-3 pl-9 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:text-sm" />
          </div>
          {narrowed ? (
            <>
              <p className="text-sm text-muted-foreground tabular-nums">
                Showing {shownItems.length} of {items.length}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setQ("");
                  setRange({ from: "", to: "" });
                  setTypes([]);
                  setCats([]);
                  setPlaces([]);
                }}
              >
                <X /> Clear filters
              </Button>
            </>
          ) : null}
        </div>
      ) : null}
      <div className={flat ? "table-wrap-cards overflow-x-auto" : "max-h-80 overflow-auto rounded-xl border max-md:max-h-none max-md:overflow-visible max-md:border-0"}>
        <table className="table-cards keep-head w-full min-w-[44rem] text-sm">
          <thead className={cn("text-xs text-muted-foreground", flat ? "border-b" : "sticky top-0 bg-muted")}>
            <tr>
              <th scope="col" className="px-3 py-2 text-left font-medium">
                <span className="inline-flex items-center gap-1">
                  Date and time {flat ? <DateRangePicker iconOnly from={range.from} to={range.to} max={today} ariaLabel="Filter dates" className="size-6 rounded border-0 bg-transparent [&_svg]:size-3.5" onChange={(r) => setRange({ from: r.from, to: r.to })} /> : null}
                </span>
              </th>
              <th scope="col" className="px-3 py-2 text-left font-medium">
                <span className="inline-flex items-center gap-1">
                  Type {flat ? <ColumnFilter label="Type" options={typeOptions} selected={types} searchable={false} onApply={setTypes} /> : null}
                </span>
              </th>
              <th scope="col" className="px-3 py-2 text-left font-medium">Reason</th>
              <th scope="col" className="px-3 py-2 text-left font-medium">
                <span className="inline-flex items-center gap-1">
                  Category {flat ? <ColumnFilter label="Category" options={catOptions} selected={cats} onApply={setCats} /> : null}
                </span>
              </th>
              <th scope="col" className="px-3 py-2 text-left font-medium">
                <span className="inline-flex items-center gap-1">
                  Portal / platform {flat ? <ColumnFilter label="Portal / platform" options={placeOptions} selected={places} onApply={setPlaces} /> : null}
                </span>
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Debt</th>
              {showPaid ? <th scope="col" className="px-3 py-2 text-right font-medium">Paid / Credited</th> : null}
            </tr>
          </thead>
          <tbody className="divide-y">
            {shownItems.length === 0 ? (
              <tr>
                <td colSpan={showPaid ? 7 : 6} className="px-3 py-8 text-center text-muted-foreground">
                  Nothing matches the search and filters.
                </td>
              </tr>
            ) : null}
            {shownItems.map((i) => {
              const payment = i.source === "PAYMENT";
              return (
                <tr key={i.id} className={payment ? "bg-green-50/60 dark:bg-green-500/15" : undefined}>
                  <td className="px-3 py-2 whitespace-nowrap">{when.format(new Date(i.occurredAt))}</td>
                  <td className="px-3 py-2 whitespace-nowrap" data-label="Type">{SOURCE_LABEL[i.source]}</td>
                  <td className="max-w-52 px-3 py-2 break-words max-md:max-w-none" data-label="Reason">
                    {i.href ? (
                      <Link href={i.href} className="underline-offset-4 hover:underline">
                        {i.reason || "Open"}
                      </Link>
                    ) : (
                      i.reason || <span className="text-muted-foreground">—</span>
                    )}
                    {i.source === "MANUAL" ? <DeleteManualDebt id={i.id.replace("manual:", "")} /> : null}
                  </td>
                  <td className="px-3 py-2" data-label="Category">{i.category || <span className="text-muted-foreground">—</span>}</td>
                  <td className="px-3 py-2" data-label="Portal / platform">{i.related || <span className="text-muted-foreground">—</span>}</td>
                  <td className={cn("px-3 py-2 text-right font-medium tabular-nums", i.amountPaise < 0 && "text-success")} data-label="Debt">{payment ? "" : formatINR(i.amountPaise)}</td>
                  {showPaid ? <td className="px-3 py-2 text-right font-medium text-success tabular-nums" data-label="Paid / Credited">{payment ? formatINR(i.amountPaise) : ""}</td> : null}
                </tr>
              );
            })}
          </tbody>
          {flat ? (
            <tfoot>
              <tr className="border-t font-semibold">
                <td className="px-3 py-2.5" colSpan={5}>
                  Total{narrowed ? " (shown)" : ""}
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums" data-label="Debt">{formatINR(owed)}</td>
                {showPaid ? <td className="px-3 py-2.5 text-right text-success tabular-nums" data-label="Paid / Credited">{formatINR(paid)}</td> : null}
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
    </div>
  );
}

export type { DebtRow };
