"use client";

import { X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { DateRangePicker } from "@/components/shared/date-picker";
import { Button } from "@/components/ui/button";
import { AllTimeButton } from "@/features/credit-portal/components/period-filter";
import type { BoxPeriod, DueBox } from "../model";

/** One box's own dates. Until some are chosen it follows the page's dates; "Same as page" goes back to them. */
export function BoxDates({ box, label, period }: { box: DueBox; label: string; period: BoxPeriod }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();

  function go(changes: Record<string, string>) {
    const next = new URLSearchParams(params.toString());
    for (const key of ["From", "To", "All"]) next.delete(`${box}${key}`);
    for (const [key, value] of Object.entries(changes)) if (value) next.set(`${box}${key}`, value);
    startTransition(() => router.replace(`${pathname}?${next.toString()}`, { scroll: false }));
  }

  return (
    <div className="flex flex-wrap items-center gap-2" role="search" aria-label={`Dates of ${label}`} aria-busy={pending}>
      <DateRangePicker from={period.all ? "" : period.from} to={period.all ? "" : period.to} placeholder="All time" ariaLabel={`${label} From and To dates`} className="w-60" onChange={(r) => go({ From: r.from, To: r.to })} />
      <AllTimeButton active={period.all} onClick={() => go(period.all ? {} : { All: "1" })} />
      {period.own ? (
        <Button type="button" variant="outline" size="sm" onClick={() => go({})}>
          <X /> Same as page
        </Button>
      ) : null}
    </div>
  );
}
