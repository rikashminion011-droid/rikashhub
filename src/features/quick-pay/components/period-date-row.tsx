"use client";

import { useContext } from "react";
import { DatePicker } from "@/components/shared/date-picker";
import { PeriodContext } from "./period-context";
import { PeriodNavigator } from "./period-navigator";

/**
 * "‹ Today ›" and the date of the entry on one line, at the top of Payment Entry and Food Entry. The first chooses what the
 * totals above cover, the second the day the entry is saved on. In a pop-up (`dateOnly`) there are no totals: the date alone.
 */
export function PeriodDateRow({ date, onDate, today, ariaLabel, dateOnly = false }: { date: string; onDate: (date: string) => void; today: string; ariaLabel: string; dateOnly?: boolean }) {
  const shared = useContext(PeriodContext);
  return (
    <div className="flex items-center gap-2">
      {!dateOnly && shared?.onPeriod ? <PeriodNavigator value={shared.period} onChange={shared.onPeriod} today={shared.today} className="shrink-0 gap-1" /> : null}
      <DatePicker hideIcon ariaLabel={ariaLabel} value={date} max={today} onChange={(d) => onDate(d || today)} className="h-9 min-w-0 flex-1 max-sm:h-8" />
    </div>
  );
}
