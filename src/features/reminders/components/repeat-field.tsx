"use client";

import { SearchSelect } from "@/components/shared/search-select";
import { Input } from "@/components/ui/input";
import { selectClass } from "@/features/life/components/fields";
import { WEEKDAY_SHORT, isDate, weekdayOf } from "@/features/life/dates";
import { cn } from "@/lib/utils";
import { REPEATS, REPEAT_LABEL, repeatNumbers, type Repeat } from "../model";

const OWN = { "WEEKDAYS:": "Chosen weekdays", "DATES:": "Chosen dates of the month", "EVERY:": "Every few days" } as const;
type Own = keyof typeof OWN;
const ownOf = (r: Repeat) => (Object.keys(OWN) as Own[]).find((k) => r.startsWith(k));

/** How often: the usual ones, or your own days. */
export function RepeatSelect({ value, onChange, date }: { value: Repeat; onChange: (r: Repeat) => void; date: string }) {
  const own = ownOf(value);
  return (
    <SearchSelect
      aria-label="Repeat"
      value={own ?? value}
      onChange={(e) => {
        const v = e.target.value;
        const day = isDate(date) ? date : null;
        onChange((v === "WEEKDAYS:" ? `WEEKDAYS:${day ? weekdayOf(day) : 1}` : v === "DATES:" ? `DATES:${day ? +day.slice(8, 10) : 1}` : v === "EVERY:" ? "EVERY:2" : v) as Repeat);
      }}
      className={selectClass}
    >
      {REPEATS.map((r) => (
        <option key={r} value={r}>
          {REPEAT_LABEL[r]}
        </option>
      ))}
      {(Object.keys(OWN) as Own[]).map((k) => (
        <option key={k} value={k}>
          {OWN[k]}
        </option>
      ))}
    </SearchSelect>
  );
}

/** Which days, for a repeat of your own. At least one stays chosen. */
export function RepeatDays({ value, onChange }: { value: Repeat; onChange: (r: Repeat) => void }) {
  const own = ownOf(value);
  const on = repeatNumbers(value);
  if (!own) return null;
  if (own === "EVERY:")
    return (
      <label className="flex items-center gap-2 text-sm">
        Every
        <Input inputMode="numeric" value={on[0] ? String(on[0]) : ""} onChange={(e) => onChange(`EVERY:${Math.min(365, Math.round(Number(e.target.value.replace(/\D/g, ""))) || 0) || ""}`)} className="w-20 text-base sm:text-sm" />
        days, from the date above
      </label>
    );
  const days = own === "WEEKDAYS:" ? [1, 2, 3, 4, 5, 6, 0] : Array.from({ length: 31 }, (_, i) => i + 1);
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium text-muted-foreground">{own === "WEEKDAYS:" ? "On these weekdays" : "On these dates every month. In a shorter month, 29 to 31 fall on its last day."}</p>
      <div className="grid grid-cols-7 gap-1">
        {days.map((d) => {
          const chosen = on.includes(d);
          return (
            <button
              key={d}
              type="button"
              aria-pressed={chosen}
              onClick={() => {
                const next = chosen ? on.filter((x) => x !== d) : [...on, d].sort((a, b) => a - b);
                if (next.length) onChange(`${own}${next.join(",")}` as Repeat);
              }}
              className={cn("h-9 rounded-lg border text-xs font-medium tabular-nums", chosen ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}
            >
              {own === "WEEKDAYS:" ? WEEKDAY_SHORT[d] : d}
            </button>
          );
        })}
      </div>
    </div>
  );
}
