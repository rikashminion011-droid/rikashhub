"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { DatePicker } from "@/components/shared/date-picker";
import { Button } from "@/components/ui/button";
import { plusDays } from "../dates";

/** Previous / date / next, and Today, for pages that show one day or one week at a time. */
export function DayNav({ date, onChange, today, step = 1, label = "Date" }: { date: string; onChange: (d: string) => void; today: string; step?: number; label?: string }) {
  return (
    <div className="flex items-center gap-1">
      <Button size="icon" variant="outline" aria-label={step === 7 ? "Previous week" : "Previous day"} onClick={() => onChange(plusDays(date, -step))}>
        <ChevronLeft />
      </Button>
      <DatePicker value={date} onChange={(d) => d && onChange(d)} ariaLabel={label} />
      <Button size="icon" variant="outline" aria-label={step === 7 ? "Next week" : "Next day"} onClick={() => onChange(plusDays(date, step))}>
        <ChevronRight />
      </Button>
      {date !== today ? (
        <Button variant="ghost" size="sm" onClick={() => onChange(today)}>
          Today
        </Button>
      ) : null}
    </div>
  );
}
