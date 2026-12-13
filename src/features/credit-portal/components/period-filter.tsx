"use client";

import { ChevronLeft, ChevronRight, Loader2, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { DateRangePicker, MonthPicker } from "@/components/shared/date-picker";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { monthBounds } from "@/features/quick-pay/datetime";
import { shiftMonth, shiftRange } from "@/lib/date-range";
import { cn } from "@/lib/utils";

/** The ‹ › buttons beside a date filter. */
export const arrowButton =
  "flex size-9 shrink-0 items-center justify-center rounded-lg border border-input bg-background text-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-40";

/** The All time switch beside a date filter. */
export function AllTimeButton({ active, onClick, label = "All time" }: { active: boolean; onClick: () => void; label?: string }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "h-9 shrink-0 rounded-full border px-4 text-sm font-medium whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        active ? "border-primary bg-primary text-primary-foreground" : "border-input bg-background hover:bg-muted",
      )}
    >
      {label}
    </button>
  );
}

/**
 * The period of a page: a month (the current month to begin with), any From and To dates, or All time. The ‹ › arrows move to
 * the month, billing cycle or range just before or after the one shown. The address holds the choice, so it can be shared and
 * survives a refresh; with nothing in the address the page's saved default is used (Settings > Default dates).
 * Other things in the address (the portal, the tab) are kept.
 */
export function PeriodFilter({
  today,
  defaultRange,
  defaultAll = false,
  allowAll = true,
  defaultLabel,
  children,
  afterDates,
}: {
  today: string;
  /** Shown right beside the Dates control (an icon button). */
  afterDates?: React.ReactNode;
  /** A period to open on instead of the current month (HDFC: its billing cycle). */
  defaultRange?: { from: string; to: string };
  /** The page opens on All time (its saved default). */
  defaultAll?: boolean;
  /** Offer All time on this page. */
  allowAll?: boolean;
  /** What the reset button says when defaultRange is set (custom dates saved as the default: "Default dates"). */
  defaultLabel?: string;
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  const thisMonth = today.slice(0, 7);
  const opensOnAll = allowAll && defaultAll;

  const rawFrom = params.get("from") ?? "";
  const rawTo = params.get("to") ?? "";
  const monthParam = params.get("month");
  const custom = Boolean(rawFrom || rawTo);
  const isAll = allowAll && !custom && (params.get("all") === "1" || (opensOnAll && monthParam === null));
  // With nothing chosen, a given default period (HDFC) is shown instead of the current month.
  const usingDefault = !custom && !isAll && monthParam === null && defaultRange !== undefined;
  const month = custom || usingDefault || isAll ? "" : (monthParam ?? thisMonth);
  const bounds = month ? monthBounds(month) : null;
  const from = isAll ? "" : usingDefault ? defaultRange.from : custom ? rawFrom || rawTo : (bounds?.from ?? "");
  const to = isAll ? "" : usingDefault ? defaultRange.to : custom ? rawTo || rawFrom : (bounds?.to ?? "");
  // What the page opens on: the current month is left out of the address only when it is that default.
  const monthIsDefault = (m: string) => m === thisMonth && !opensOnAll && defaultRange === undefined;
  const changed = custom || (isAll && !opensOnAll) || (!isAll && monthParam !== null && !monthIsDefault(monthParam));

  function go(changes: Record<string, string>) {
    const next = new URLSearchParams(params.toString());
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    startTransition(() => router.replace(`${pathname}?${next.toString()}`, { scroll: false }));
  }

  // The month, billing cycle or range before / after the one shown. Nothing after today's month can be chosen.
  const step = (dir: -1 | 1): Record<string, string> | null => {
    if (isAll) return null;
    if (month) {
      const m = shiftMonth(month, dir);
      return m > thisMonth ? null : { month: monthIsDefault(m) ? "" : m, from: "", to: "", all: "" };
    }
    if (!from || !to) return null;
    const r = shiftRange(from, to, dir);
    return r.from > today ? null : { from: r.from, to: r.to, month: "", all: "" };
  };
  const prev = step(-1);
  const next = step(1);
  const unit = month ? "month" : usingDefault && !defaultLabel ? "billing cycle" : "period";
  const resetLabel = opensOnAll ? "All time" : defaultRange ? (defaultLabel ?? "Billing cycle") : "This month";

  return (
    <div className="flex flex-wrap items-end gap-3" role="search" aria-label="Choose the period">
      <div className="space-y-1">
        <Label className="text-xs text-muted-foreground">Month</Label>
        <div className="flex items-center gap-1.5">
          <button type="button" aria-label={`Previous ${unit}`} title={`Previous ${unit}`} disabled={!prev} onClick={() => prev && go(prev)} className={arrowButton}>
            <ChevronLeft className="size-4" />
          </button>
          <MonthPicker value={month} max={thisMonth} ariaLabel="Month" className="w-44" onChange={(m) => go({ month: monthIsDefault(m) ? "" : m, from: "", to: "", all: "" })} />
          <button type="button" aria-label={`Next ${unit}`} title={`Next ${unit}`} disabled={!next} onClick={() => next && go(next)} className={arrowButton}>
            <ChevronRight className="size-4" />
          </button>
        </div>
      </div>
      <div className="space-y-1">
        <Label className="text-xs text-muted-foreground">Dates</Label>
        <DateRangePicker from={from} to={to} max={today} ariaLabel="From and To dates" className="w-60" onChange={(r) => go({ from: r.from, to: r.to, month: "", all: "" })} />
      </div>
      {allowAll ? <AllTimeButton active={isAll} onClick={() => go({ all: isAll || opensOnAll ? "" : "1", month: isAll && opensOnAll ? thisMonth : "", from: "", to: "" })} /> : null}
      {afterDates}
      {changed ? (
        <Button type="button" variant="outline" size="sm" onClick={() => go({ month: "", from: "", to: "", all: "" })}>
          <X /> {resetLabel}
        </Button>
      ) : null}
      {pending ? <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Updating" /> : null}
      <div className="ml-auto flex min-w-0 max-w-full flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}
