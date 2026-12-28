"use client";

import { X } from "lucide-react";
import { useTransition } from "react";
import { toast } from "sonner";
import { DateRangePicker } from "@/components/shared/date-picker";
import { Button } from "@/components/ui/button";
import { AllTimeButton } from "@/features/credit-portal/components/period-filter";
import type { DueBoxDates } from "@/features/quick-pay/settings-model";
import type { DueActions } from "../actions";
import type { BoxPeriod, DueBox } from "../model";

/**
 * One box's own dates, saved to the account: once chosen they stay, whatever month the page shows, until they are changed here.
 * Until some are chosen the box follows the page's dates; "Same as page" goes back to them.
 */
export function BoxDates({ box, label, period, save }: { box: DueBox; label: string; period: BoxPeriod; save: DueActions["saveBoxDates"] }) {
  const [pending, startTransition] = useTransition();

  function choose(dates: DueBoxDates[DueBox]) {
    startTransition(async () => {
      try {
        const r = await save({ box, dates });
        if (!r.ok) toast.error(r.error);
      } catch {
        toast.error("The dates could not be saved. Check your connection and try again.");
      }
    });
  }
  const followPage = () => choose({ mode: "page", from: "", to: "" });

  return (
    <div className="flex flex-wrap items-center gap-2" role="search" aria-label={`Dates of ${label}`} aria-busy={pending}>
      <DateRangePicker from={period.all ? "" : period.from} to={period.all ? "" : period.to} placeholder="All time" ariaLabel={`${label} From and To dates`} className="w-60" onChange={(r) => (r.from || r.to ? choose({ mode: "dates", from: r.from || r.to, to: r.to || r.from }) : followPage())} />
      <AllTimeButton active={period.all} onClick={() => (period.own && period.all ? followPage() : choose({ mode: "all", from: "", to: "" }))} />
      {period.own ? (
        <Button type="button" variant="outline" size="sm" disabled={pending} onClick={followPage}>
          <X /> Same as page
        </Button>
      ) : null}
    </div>
  );
}
