"use client";

import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { DateRangePicker } from "@/components/shared/date-picker";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { AllTimeButton, arrowButton } from "@/features/credit-portal/components/period-filter";
import { shiftRange } from "@/lib/date-range";

/**
 * The Credit Portal > HDFC > Statement date: its own From and To, apart from the general date. HDFC statement lines follow only
 * this; everything else follows the general date. It opens on the page's saved default: HDFC's 15th to 15th cycle, or All time.
 * The ‹ › arrows move one billing cycle (or one range of the same length) back or forward.
 */
export function HdfcPeriodFilter({ today, cycle, defaultAll = false, customDefault }: { today: string; cycle: { from: string; to: string }; defaultAll?: boolean; /** Custom dates saved as the default (Settings > Default dates). */ customDefault?: { from: string; to: string } }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [, startTransition] = useTransition();
  const rawFrom = params.get("hfrom") ?? "";
  const rawTo = params.get("hto") ?? "";
  const custom = Boolean(rawFrom || rawTo);
  const wantsCycle = params.get("hcycle") === "1";
  const isAll = !custom && (params.get("hall") === "1" || (defaultAll && !wantsCycle));
  const usingCustom = !custom && !isAll && !wantsCycle && customDefault !== undefined;
  const from = isAll ? "" : custom ? rawFrom || rawTo : usingCustom ? customDefault.from : cycle.from;
  const to = isAll ? "" : custom ? rawTo || rawFrom : usingCustom ? customDefault.to : cycle.to;
  // The billing cycle is not the default when All time or custom dates were saved instead: it then needs ?hcycle=1.
  const cycleIsDefault = !defaultAll && customDefault === undefined;
  const onCycle = !custom && !isAll && !usingCustom;
  const changed = custom || (params.get("hall") === "1" && !defaultAll) || (wantsCycle && !cycleIsDefault);

  function go(changes: Record<string, string>) {
    const next = new URLSearchParams(params.toString());
    for (const key of ["hfrom", "hto", "hall", "hcycle"]) next.delete(key);
    for (const [key, value] of Object.entries(changes)) if (value) next.set(key, value);
    startTransition(() => router.replace(`${pathname}?${next.toString()}`, { scroll: false }));
  }

  // The cycle (or range) before / after the one shown; nothing that starts after today.
  const step = (dir: -1 | 1): Record<string, string> | null => {
    if (isAll || !from || !to) return null;
    const r = shiftRange(from, to, dir);
    if (r.from > today) return null;
    // Landing back on the current billing cycle is the cycle itself, not dates.
    if (r.from === cycle.from && r.to === cycle.to) return cycleIsDefault ? {} : { hcycle: "1" };
    return { hfrom: r.from, hto: r.to };
  };
  const prev = step(-1);
  const next = step(1);
  const unit = onCycle ? "billing cycle" : "period";

  return (
    <div className="flex flex-wrap items-end gap-3" role="search" aria-label="Choose the HDFC statement period">
      <div className="space-y-1">
        <Label className="text-xs text-muted-foreground">HDFC statement date</Label>
        <div className="flex items-center gap-1.5">
          <button type="button" aria-label={`Previous HDFC ${unit}`} title={`Previous ${unit}`} disabled={!prev} onClick={() => prev && go(prev)} className={arrowButton}>
            <ChevronLeft className="size-4" />
          </button>
          <DateRangePicker from={from} to={to} max={today} ariaLabel="HDFC statement From and To dates" className="w-60" onChange={(r) => go({ hfrom: r.from, hto: r.to })} />
          <button type="button" aria-label={`Next HDFC ${unit}`} title={`Next ${unit}`} disabled={!next} onClick={() => next && go(next)} className={arrowButton}>
            <ChevronRight className="size-4" />
          </button>
        </div>
      </div>
      <AllTimeButton active={isAll} onClick={() => go(isAll ? (defaultAll ? { hcycle: "1" } : {}) : defaultAll ? {} : { hall: "1" })} />
      {!onCycle && !cycleIsDefault ? (
        <Button type="button" variant="outline" size="sm" onClick={() => go({ hcycle: "1" })}>
          Billing cycle
        </Button>
      ) : null}
      {changed ? (
        <Button type="button" variant="outline" size="sm" onClick={() => go({})}>
          <X /> {defaultAll ? "All time" : customDefault ? "Default dates" : "Billing cycle"}
        </Button>
      ) : null}
    </div>
  );
}
