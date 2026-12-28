"use client";

import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { DASHBOARD_PERIODS, DASHBOARD_PERIOD_LABEL, periodOf, stepPeriod, type DashboardPeriod, type DashboardPeriodKind, type MonthBasis } from "../model";

/**
 * The Dashboard's one date filter: ‹ the period › and a button that opens the choices: Today, Weekly, Monthly (the calendar month
 * or the statement cycle, as set in Settings > Dashboard), All time, or any From and To dates. The address keeps the choice.
 */
export function DashboardDateFilter({ period, today, basis, defaultKind }: { period: DashboardPeriod; today: string; basis: MonthBasis; defaultKind: DashboardPeriodKind }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState(period.from);
  const [to, setTo] = useState(period.to);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  function go(changes: Record<string, string>) {
    const next = new URLSearchParams(params.toString());
    for (const k of ["p", "at", "from", "to", "month", "all", "hfrom", "hto", "hall", "hcycle"]) next.delete(k);
    for (const [k, v] of Object.entries(changes)) if (v) next.set(k, v);
    setOpen(false);
    start(() => router.replace(`${pathname}${next.size ? `?${next.toString()}` : ""}`, { scroll: false }));
  }
  const choose = (kind: DashboardPeriodKind, at = today) => go(kind === defaultKind && at === today ? {} : { p: kind, ...(at === today ? {} : { at }) });

  const steppable = period.kind === "today" || period.kind === "week" || period.kind === "month";
  const prev = steppable ? stepPeriod(period, -1, basis) : null;
  const next = steppable ? stepPeriod(period, 1, basis) : null;
  const holdsToday = (p: DashboardPeriod) => p.from <= today && today <= p.to;
  const move = (p: DashboardPeriod | null) => p && choose(p.kind as DashboardPeriodKind, holdsToday(p) ? today : p.at);
  const monthName = basis === "statement" ? "Monthly (statement cycle)" : "Monthly";

  return (
    <div ref={ref} className="relative flex items-center gap-1.5 sm:flex-wrap" role="search" aria-label="Choose the period">
      <Button type="button" size="icon" variant="outline" aria-label="Earlier" disabled={!prev} onClick={() => move(prev)}>
        <ChevronLeft />
      </Button>
      <button type="button" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)} className="flex h-9 min-w-0 items-center gap-2 rounded-lg max-sm:flex-1 max-sm:justify-center border border-input bg-background px-3 text-sm font-medium hover:bg-muted">
        {pending ? <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground sm:hidden" aria-hidden /> : null}
        <CalendarDays className={cn("size-4 shrink-0 text-muted-foreground", pending && "max-sm:hidden")} />
        {/* A phone has room for the dates alone; which kind of period it is shows in the list. */}
        <span className="text-muted-foreground max-sm:sr-only">{period.kind === "custom" ? "Dates" : period.kind === "all" ? "" : period.kind === "month" ? monthName : DASHBOARD_PERIOD_LABEL[period.kind]}</span>
        <span className="truncate">{period.label}</span>
        <ChevronDown className="size-3.5 shrink-0 opacity-60" />
      </button>
      <Button type="button" size="icon" variant="outline" aria-label="Later" disabled={!next || next.from > today} onClick={() => move(next)}>
        <ChevronRight />
      </Button>
      {pending ? <Loader2 className="size-4 animate-spin text-muted-foreground max-sm:hidden" aria-label="Updating" /> : null}

      {open ? (
        <div role="dialog" aria-label="Period" className="absolute top-full left-0 z-40 mt-1 w-full space-y-3 sm:w-72 rounded-xl border bg-popover p-3 shadow-lg">
          <div className="grid grid-cols-2 gap-1.5">
            {DASHBOARD_PERIODS.map((k) => (
              <button key={k} type="button" onClick={() => choose(k)} className={cn("h-9 rounded-lg border text-sm", period.kind === k ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}>
                {k === "month" && basis === "statement" ? "Statement cycle" : DASHBOARD_PERIOD_LABEL[k]}
              </button>
            ))}
            <button type="button" onClick={() => go({ p: "all" })} className={cn("h-9 rounded-lg border text-sm", period.kind === "all" ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}>
              All time
            </button>
          </div>
          <p className="text-[11px] text-muted-foreground">
            {periodOf("month", today, basis).label} is this {basis === "statement" ? "statement cycle" : "month"}. Change what Monthly means in Settings › Dashboard.
          </p>
          <form
            className="space-y-2 border-t pt-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (from && to) go({ from, to });
            }}
          >
            <p className="text-xs font-medium">Any dates</p>
            <div className="flex items-center gap-1.5">
              <input type="date" value={from} max={today} onChange={(e) => setFrom(e.target.value)} aria-label="From" className="h-9 min-w-0 flex-1 rounded-lg border border-input bg-background px-2 text-sm" />
              <span className="text-xs text-muted-foreground">to</span>
              <input type="date" value={to} max={today} onChange={(e) => setTo(e.target.value)} aria-label="To" className="h-9 min-w-0 flex-1 rounded-lg border border-input bg-background px-2 text-sm" />
            </div>
            <Button type="submit" size="sm" className="w-full" disabled={!from || !to}>
              Show these dates
            </Button>
          </form>
        </div>
      ) : null}
    </div>
  );
}
