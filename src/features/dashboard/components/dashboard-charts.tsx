"use client";

import { SearchSelect } from "@/components/shared/search-select";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { formatINR } from "@/lib/finance";
import { cn } from "@/lib/utils";
import { CHART_VIEWS, CHART_VIEW_LABEL, type Slice, type ChartBar, type ChartSeries, type ChartView } from "../model";

/** Short amounts for chart labels: ₹1.2L, ₹45K, ₹900. */
export const compactINR = (paise: number) => {
  const r = Math.abs(paise) / 100;
  const s = r >= 1e7 ? `${(r / 1e7).toFixed(1)}Cr` : r >= 1e5 ? `${(r / 1e5).toFixed(1)}L` : r >= 1e3 ? `${(r / 1e3).toFixed(r >= 1e4 ? 0 : 1)}K` : `${Math.round(r)}`;
  return `${paise < 0 ? "−" : ""}₹${s.replace(".0", "")}`;
};

const PART_COLORS = ["#7c3aed", "#059669", "#d97706"];

/** A ring split into slices, with what it adds up to in the middle. Negative values are left out of the ring. */
export function Donut({ slices, center, sub, size = 168 }: { slices: Slice[]; center: string; sub?: string; size?: number }) {
  const r = 15.9155; // a circle of circumference 100
  const shown = slices.filter((s) => s.valuePaise > 0);
  const total = shown.reduce((s, x) => s + x.valuePaise, 0);
  let offset = 25;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 42 42" className="size-full -rotate-0" role="img" aria-label={shown.map((s) => `${s.label} ${formatINR(s.valuePaise)}`).join(", ") || "Nothing yet"}>
        <circle cx="21" cy="21" r={r} fill="none" strokeWidth="5" className="stroke-muted" />
        {total > 0
          ? shown.map((s) => {
              const pct = (s.valuePaise / total) * 100;
              const el = <circle key={s.label} cx="21" cy="21" r={r} fill="none" stroke={s.color} strokeWidth="5" strokeDasharray={`${pct} ${100 - pct}`} strokeDashoffset={offset} className="transition-[stroke-dasharray] duration-700" />;
              offset -= pct;
              return el;
            })
          : null}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-base font-semibold tabular-nums">{center}</span>
        {sub ? <span className="text-[11px] text-muted-foreground">{sub}</span> : null}
      </div>
    </div>
  );
}

export function Legend({ slices, total }: { slices: Slice[]; total?: number }) {
  const sum = total ?? slices.reduce((s, x) => s + Math.max(0, x.valuePaise), 0);
  return (
    <ul className="min-w-0 flex-1 space-y-1.5 text-sm">
      {slices.map((s) => (
        <li key={s.label} className="flex items-center gap-2">
          <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: s.color }} />
          <span className="min-w-0 flex-1 truncate">{s.label}</span>
          <span className={cn("shrink-0 tabular-nums", s.valuePaise < 0 && "text-destructive")}>{formatINR(s.valuePaise)}</span>
          {sum > 0 && s.valuePaise > 0 ? <span className="w-10 shrink-0 text-right text-xs text-muted-foreground tabular-nums">{Math.round((s.valuePaise / sum) * 100)}%</span> : <span className="w-10 shrink-0" />}
        </li>
      ))}
    </ul>
  );
}

/** Upright bars, the amount under each. Bars with parts (Debt: total, paid, balance) draw the parts side by side. */
function Bars({ series }: { series: ChartSeries }) {
  const { bars } = series;
  if (bars.length === 0) return <p className="py-12 text-center text-sm text-muted-foreground">{series.empty}</p>;
  const values = bars.flatMap((b) => (b.parts ? b.parts : [b.valuePaise])).map((v) => Math.max(0, v));
  const max = Math.max(...values, 1);
  const crowded = bars.length > 12;
  const show = (b: ChartBar, v: number) => (series.counts ? `${v} day${v === 1 ? "" : "s"}` : compactINR(v));
  return (
    <div>
      <ul className={cn("flex h-52 items-end border-b", crowded ? "gap-px" : "gap-1.5 sm:gap-3")} aria-label="Bar chart">
        {bars.map((b) => {
          const parts = b.parts ?? [b.valuePaise];
          const title = `${b.label}${b.sub ? ` (${b.sub})` : ""}: ${parts.map((v, i) => `${series.partNames?.[i] ? `${series.partNames[i]} ` : ""}${series.counts ? v : formatINR(v)}`).join(" · ")}`;
          const body = (
            <span className="flex h-full w-full items-end justify-center gap-px">
              {parts.map((v, i) => (
                <span key={i} className="w-full max-w-10 rounded-t-sm transition-[height] duration-500" style={{ height: `${Math.max(v > 0 ? 2 : 0, (Math.max(0, v) / max) * 100)}%`, backgroundColor: b.parts ? PART_COLORS[i] : "var(--primary)" }} />
              ))}
            </span>
          );
          return (
            <li key={b.key} className="flex h-full min-w-0 flex-1 items-end" title={title}>
              {b.href ? (
                <Link href={b.href} className="flex h-full w-full items-end" aria-label={title}>
                  {body}
                </Link>
              ) : (
                body
              )}
            </li>
          );
        })}
      </ul>
      <ul className={cn("flex pt-1", crowded ? "gap-px" : "gap-1.5 sm:gap-3")}>
        {bars.map((b) => (
          <li key={b.key} className="flex min-w-0 flex-1 flex-col items-center text-center">
            <span className={cn("w-full truncate text-[11px] font-medium", crowded && "text-[9px]")}>{b.label}</span>
            {b.sub && crowded ? <span className="text-[8px] text-muted-foreground">{b.sub.slice(0, 2)}</span> : null}
            {crowded ? (
              <span className="mt-0.5 text-[9px] text-muted-foreground tabular-nums [writing-mode:vertical-rl]">{b.valuePaise ? show(b, b.valuePaise) : ""}</span>
            ) : (
              <>
                {(b.parts ?? [b.valuePaise]).map((v, i) => (
                  <span key={i} className="w-full truncate text-[11px] tabular-nums" style={b.parts ? { color: PART_COLORS[i] } : undefined}>
                    {show(b, v)}
                  </span>
                ))}
                {b.sub ? <span className="w-full truncate text-[10px] text-muted-foreground">{b.sub}</span> : null}
              </>
            )}
          </li>
        ))}
      </ul>
      {series.partNames ? (
        <p className="mt-2 flex flex-wrap gap-3 text-xs text-muted-foreground">
          {series.partNames.map((n, i) => (
            <span key={n} className="inline-flex items-center gap-1">
              <span className="size-2.5 rounded-sm" style={{ backgroundColor: PART_COLORS[i] }} /> {n}
            </span>
          ))}
        </p>
      ) : null}
    </div>
  );
}

/**
 * "Spending": one bar chart, with a switch for what it shows: the period's spending by category, reason, bank, date or weekday;
 * debt per person; savings per category; or monthly food (day-wise, or how many days each item was eaten).
 */
export function SpendingChart({ series, initial, totalLabel }: { series: Record<Exclude<ChartView, "food">, ChartSeries> & { food: ChartSeries; foodItems: ChartSeries }; initial: ChartView; totalLabel: Record<ChartView, string> }) {
  const [view, setView] = useState<ChartView>(initial);
  const [food, setFood] = useState<"days" | "items">("days");
  const shown = view === "food" ? (food === "days" ? series.food : series.foodItems) : series[view];
  return (
    <section className="space-y-3 rounded-2xl border bg-card p-3 sm:p-4" aria-labelledby="spending-title">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="spending-title" className="text-base font-semibold">
          Spending
        </h2>
        <SearchSelect value={view} onChange={(e) => setView(e.target.value as ChartView)} aria-label="Show" className="h-8 rounded-lg border border-input bg-background px-2 text-sm">
          {CHART_VIEWS.map((v) => (
            <option key={v} value={v}>
              {CHART_VIEW_LABEL[v]}
            </option>
          ))}
        </SearchSelect>
        {view === "food" ? (
          <div className="flex rounded-lg border p-0.5 text-xs" role="group" aria-label="Food">
            {(["days", "items"] as const).map((f) => (
              <button key={f} type="button" aria-pressed={food === f} onClick={() => setFood(f)} className={cn("rounded-md px-2 py-1", food === f ? "bg-primary text-primary-foreground" : "hover:bg-muted")}>
                {f === "days" ? "Day-wise" : "Item counts"}
              </button>
            ))}
          </div>
        ) : null}
        <span className="ml-auto text-sm text-muted-foreground tabular-nums">{totalLabel[view]}</span>
      </div>
      <Bars series={shown} />
    </section>
  );
}

/** Reloads the page's figures when you come back to it, and every minute while it is open, so they stay current. */
export function LiveRefresh({ seconds = 60 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const refresh = () => document.visibilityState === "visible" && router.refresh();
    const id = window.setInterval(refresh, seconds * 1000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [router, seconds]);
  return null;
}
