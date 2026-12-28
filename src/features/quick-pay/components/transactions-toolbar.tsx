"use client";

import { Columns3, FilePlus2, FilterX, ListFilter, Loader2, Plus, ReceiptText, RefreshCw, Search, TrendingDown, TrendingUp } from "lucide-react";
import Link from "next/link";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { DateRangePicker, MonthStepper } from "@/components/shared/date-picker";
import { MultiSelect } from "@/components/shared/multi-select";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { formatINR } from "@/lib/finance";
import { sharedCategories } from "../availability";
import { monthBounds } from "../datetime";
import type { QuickPayOptions } from "../types";
import { TX_COLUMNS, useHiddenColumns } from "./column-visibility";
import { TOOL_BADGE, TOOL_BUTTON, TOOL_LABEL } from "./tool-button";
import { listOf, useTxParams } from "./use-tx-params";

const KINDS = [
  { value: "DEBIT", label: "Debit" },
  { value: "CREDIT", label: "Credit" },
  { value: "TRANSFER", label: "Self transfer" },
];

const CARD = "flex min-w-0 items-center gap-2.5 rounded-xl border bg-card px-3 py-1.5 text-left shadow-xs";
const CARD_ICON = "flex size-8 shrink-0 items-center justify-center rounded-lg [&_svg]:size-4";

/** "+18.6%" against the previous period, or nothing when there is nothing to compare with. */
function change(now: number, before: number | undefined): number | null {
  if (before === undefined || before <= 0) return null;
  return ((now - before) / before) * 100;
}

/**
 * The top of Transaction History, in three parts.
 * 1. The month on the left; Filters and the actions on the right (Add Transaction, Bulk, Draft, Import, Export, Report, Refresh).
 * 2. Four summary cards: all transactions, Total Credits and Total Debits (each a quick filter, with the change against the
 *    month before when a month is shown) and Not Entered.
 * 3. The filter bar: search, Category, Through, Debit / Credit, Split with, Credited by, Date Range, Columns and Clear.
 * The address holds every choice.
 */
export function TransactionsToolbar({
  today,
  defaultMonth,
  options,
  total,
  showing,
  typeCounts,
  totals,
  previous,
  slots,
}: {
  today: string;
  defaultMonth: string;
  options: Pick<QuickPayOptions, "banks" | "categories" | "creditCategories" | "persons">;
  /** Every transaction there is, and how many match what is chosen. */
  total: number;
  showing: number;
  typeCounts: { debit: number; credit: number };
  totals: { debitPaise: number; creditPaise: number };
  /** The same totals for the month before, when one month is shown. */
  previous?: { label: string; debitPaise: number; creditPaise: number };
  /** The buttons that need the server (Add, Draft, Export Report, Import, Export) and the Not Entered card. Without Add, it links to Quick Entry. */
  slots: { add?: ReactNode; draft: ReactNode; report: ReactNode; import: ReactNode; export: ReactNode; /** Bank statement rows that are not entered yet. */ notEntered?: ReactNode };
}) {
  const { params, go, pending, refresh } = useTxParams();
  const [search, setSearch] = useState(params.get("q") ?? "");
  const [bar, setBar] = useState(true);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const columns = useHiddenColumns();

  const all = params.get("all") === "1";
  const rawFrom = params.get("from") ?? "";
  const rawTo = params.get("to") ?? "";
  const custom = Boolean(rawFrom || rawTo);
  const month = custom || all ? "" : (params.get("month") ?? defaultMonth);
  const bounds = month ? monthBounds(month) : null;
  const from = custom ? rawFrom : (bounds?.from ?? "");

  const banks = listOf(params.get("banks"));
  const cats = listOf(params.get("cats"));
  const people = listOf(params.get("people"));
  const by = listOf(params.get("by"));
  const types = listOf(params.get("types"));
  const q = params.get("q") ?? "";
  const activeFilters = banks.length + cats.length + people.length + by.length + types.length + (q ? 1 : 0) + (custom ? 1 : 0);
  // Total Credits and Total Debits are also the quick filters.
  const onlyCredit = types.length === 1 && types[0] === "CREDIT";
  const onlyDebit = types.length === 1 && types[0] === "DEBIT";
  const plainMonth = Boolean(month) && activeFilters === 0;

  const bankOptions = useMemo(() => options.banks.map((b) => ({ value: b.id, label: b.label })), [options.banks]);
  const categoryOptions = useMemo(() => sharedCategories(options.categories, options.creditCategories).map((c) => ({ value: c.id, label: c.label })), [options.categories, options.creditCategories]);
  const personOptions = useMemo(() => options.persons.map((p) => ({ value: p.id, label: p.name })), [options.persons]);

  function onSearch(value: string) {
    setSearch(value);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => go({ q: value.trim() }), 350);
  }

  function clearAll() {
    if (timer.current) clearTimeout(timer.current);
    setSearch("");
    go({ q: "", banks: "", cats: "", people: "", by: "", types: "", all: "", from: "", to: "", sort: "" });
  }

  /** Total Credits or Total Debits: a card that is also a quick filter. */
  const moneyCard = (kind: "credit" | "debit") => {
    const credit = kind === "credit";
    const active = credit ? onlyCredit : onlyDebit;
    const excluded = credit ? onlyDebit : onlyCredit;
    const value = credit ? totals.creditPaise : totals.debitPaise;
    const pct = previous && !excluded ? change(value, credit ? previous.creditPaise : previous.debitPaise) : null;
    // More money in is good; more money out is not.
    const good = pct !== null && (credit ? pct >= 0 : pct <= 0);
    const label = credit ? "Total Credits" : "Total Debits";
    const count = credit ? typeCounts.credit : typeCounts.debit;
    return (
      <button
        type="button"
        aria-pressed={active}
        title={active ? `Showing only ${credit ? "credits" : "debits"}: press to show all` : `Show only ${credit ? "credits" : "debits"} (${count})`}
        onClick={() => go({ types: active ? "" : credit ? "CREDIT" : "DEBIT" })}
        className={cn(CARD, "outline-none transition-colors hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/50", active && "border-primary ring-1 ring-primary")}
      >
        <span className={cn(CARD_ICON, credit ? "bg-green-50 text-green-600 dark:text-green-400 dark:bg-green-500/10" : "bg-red-50 text-red-600 dark:text-red-400 dark:bg-red-500/10")}>{credit ? <TrendingUp aria-hidden /> : <TrendingDown aria-hidden />}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-xs text-muted-foreground">
            {label} <span className="text-xs tabular-nums">· {count}</span>
          </span>
          {excluded ? (
            <span className="block text-sm leading-6 text-muted-foreground">Press to show</span>
          ) : (
            <span className={cn("block truncate text-lg leading-6 font-bold tabular-nums", credit ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400")}>{formatINR(value)}</span>
          )}
        </span>
        {pct !== null ? (
          <span title={`Against ${previous!.label}`} className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums", good ? "bg-green-50 text-green-700 dark:text-green-400 dark:bg-green-500/10" : "bg-red-50 text-red-700 dark:text-red-400 dark:bg-red-500/10")}>
            {pct >= 0 ? "+" : "−"}
            {Math.abs(pct).toFixed(1)}%
          </span>
        ) : null}
      </button>
    );
  };

  return (
    <div className="space-y-2" role="search" aria-label="Transaction History filters">
      {/* 1. The month, and the actions (no visible heading: the top bar already names the page) */}
      <h1 className="sr-only">Transaction History</h1>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="mr-auto flex min-w-0 items-center gap-3">
          <MonthStepper value={month} fallback={(from || today).slice(0, 7)} max={today.slice(0, 7)} onChange={(m) => go({ month: m, from: "", to: "", all: "" })} />
          {pending ? <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" aria-label="Updating" /> : null}
        </div>

        <div className="flex flex-wrap items-center gap-2" role="toolbar" aria-label="Transaction History actions">
          <button
            type="button"
            aria-expanded={bar}
            aria-label={`Filters${activeFilters ? `: ${activeFilters} applied` : ""}`}
            title={bar ? "Hide the filter bar" : "Show the filter bar"}
            onClick={() => setBar((b) => !b)}
            className={cn(TOOL_BUTTON, activeFilters > 0 && "border-primary bg-primary/10")}
          >
            <ListFilter aria-hidden />
            <span className="hidden pr-0.5 sm:inline">Filters</span>
            {activeFilters > 0 ? <span className={cn(TOOL_BADGE, "bg-red-500")}>{activeFilters}</span> : null}
          </button>
          {slots.add ?? (
            <Link href="/quick-pay" title="Add Transaction" aria-label="Add Transaction" className={cn(TOOL_BUTTON, "border-primary bg-primary px-3 text-primary-foreground hover:bg-primary/90")}>
              <Plus strokeWidth={2.6} aria-hidden />
              <span className="pr-0.5">Add Transaction</span>
            </Link>
          )}
          <Link href="/quick-pay/transactions/bulk" title="Add Bulk Transaction" aria-label="Add Bulk Transaction" className={TOOL_BUTTON}>
            <FilePlus2 aria-hidden />
            <span className={TOOL_LABEL}>Bulk</span>
          </Link>
          {slots.draft}
          {slots.import}
          {slots.export}
          {slots.report}
          <button type="button" title="Refresh" aria-label="Refresh" onClick={refresh} className={TOOL_BUTTON}>
            <RefreshCw className={cn(pending && "animate-spin")} aria-hidden />
            <span className={TOOL_LABEL}>Refresh</span>
          </button>
        </div>
      </div>

      {/* 2. The summary cards */}
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4" aria-live="polite">
        <div className={CARD}>
          <span className={cn(CARD_ICON, "bg-primary/10 text-primary")}>
            <ReceiptText aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-xs text-muted-foreground">Total Transactions</span>
            <span className="block text-lg leading-6 font-bold tabular-nums">{total.toLocaleString("en-IN")}</span>
          </span>
          <span className="shrink-0 rounded-full bg-primary/10 px-2.5 py-0.5 text-xs text-primary">
            <span className="text-sm font-bold tabular-nums">{showing.toLocaleString("en-IN")}</span> {plainMonth ? "this month" : "showing"}
          </span>
        </div>
        {moneyCard("credit")}
        {moneyCard("debit")}
        {slots.notEntered ?? (
          <div className={CARD}>
            <span className={cn(CARD_ICON, "bg-green-50 text-green-600 dark:text-green-400 dark:bg-green-500/10")}>
              <ReceiptText aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-xs text-muted-foreground">Not Entered</span>
              <span className="block text-lg leading-6 font-bold tabular-nums text-green-600 dark:text-green-400">0</span>
            </span>
            <span className="shrink-0 rounded-full bg-green-50 px-2.5 py-0.5 text-xs font-semibold text-green-700 dark:text-green-400 dark:bg-green-500/10">All entered</span>
          </div>
        )}
      </div>

      {/* 3. The filter bar */}
      {bar ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-1.5 shadow-xs">
          <div className="relative min-w-52 flex-1 lg:max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <input
              type="search"
              value={search}
              onChange={(e) => onSearch(e.target.value)}
              placeholder="Search transactions…"
              aria-label="Search all transactions"
              className="h-8 w-full rounded-lg border border-input bg-background pr-3 pl-9 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:text-sm"
            />
          </div>
          <MultiSelect label="Category" options={categoryOptions} selected={cats} onChange={(v) => go({ cats: v.join(",") })} className="h-8 min-w-32" />
          <MultiSelect label="Through" options={bankOptions} selected={banks} onChange={(v) => go({ banks: v.join(",") })} className="h-8 min-w-32" />
          <MultiSelect label="Debit / Credit" options={KINDS} selected={types} searchable={false} onChange={(v) => go({ types: v.join(",") })} className="h-8 min-w-36" />
          <MultiSelect label="Split with" options={personOptions} selected={people} onChange={(v) => go({ people: v.join(",") })} className="h-8 min-w-32" />
          <MultiSelect label="Credited by" options={personOptions} selected={by} onChange={(v) => go({ by: v.join(",") })} className="h-8 min-w-32" />
          <DateRangePicker from={rawFrom} to={rawTo} max={today} placeholder="Date Range" ariaLabel="Date range" className="h-8 w-auto min-w-40 sm:h-8" onChange={(r) => go({ from: r.from, to: r.to, month: "", all: "" })} />
          <div className="ml-auto flex items-center gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger render={<button type="button" title="Show or hide columns" aria-label="Columns" className={cn(TOOL_BUTTON, "border-transparent bg-primary/10 text-primary hover:bg-primary/15")} />}>
                <Columns3 aria-hidden />
                <span className="hidden pr-0.5 sm:inline">Columns</span>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                {TX_COLUMNS.map((c) => (
                  <DropdownMenuCheckboxItem key={c.id} checked={!columns.hidden.has(c.id)} onCheckedChange={() => columns.toggle(c.id)} closeOnClick={false}>
                    {c.label}
                  </DropdownMenuCheckboxItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={columns.showAll}>Show all</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <button type="button" title="Clear filters" aria-label="Clear filters" disabled={activeFilters === 0 && !params.get("sort")} onClick={clearAll} className={cn(TOOL_BUTTON, "disabled:pointer-events-none disabled:opacity-40")}>
              <FilterX aria-hidden />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
