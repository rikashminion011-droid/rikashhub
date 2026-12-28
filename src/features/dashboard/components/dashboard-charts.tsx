"use client";

import { SearchSelect } from "@/components/shared/search-select";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { formatINR } from "@/lib/finance";
import { cn } from "@/lib/utils";
import { CHART_VIEWS, CHART_VIEW_LABEL, type Slice, type ChartBar, type ChartSeries, type ChartView, shortDay } from "../model";

/** Short amounts for chart labels: ₹1.2L, ₹45K, ₹900. */
export const compactINR = (paise: number) => {
  const r = Math.abs(paise) / 100;
  const s = r >= 1e7 ? `${(r / 1e7).toFixed(1)}Cr` : r >= 1e5 ? `${(r / 1e5).toFixed(1)}L` : r >= 1e3 ? `${(r / 1e3).toFixed(r >= 1e4 ? 0 : 1)}K` : `${Math.round(r)}`;
  return `${paise < 0 ? "−" : ""}₹${s.replace(".0", "")}`;
};

const PART_COLORS = ["#7c3aed", "#059669", "#d97706"];

/**
 * A ring split into slices, with what it adds up to in the middle. Negative values are left out of the ring. On a phone it is
 * smaller, with the short amount of `phonePaise` inside (the page writes the exact one beside it).
 */
export function Donut({ slices, center, sub, phonePaise }: { slices: Slice[]; center: string; sub?: string; phonePaise?: number }) {
  const r = 15.9155; // a circle of circumference 100
  const shown = slices.filter((s) => s.valuePaise > 0);
  const total = shown.reduce((s, x) => s + x.valuePaise, 0);
  let offset = 25;
  return (
    <div className={cn("relative size-42 shrink-0", phonePaise !== undefined && "max-sm:size-28")}>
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
        {phonePaise !== undefined ? <span className="text-base font-semibold tabular-nums sm:hidden">{compactINR(phonePaise)}</span> : null}
        <span className={cn("text-base font-semibold tabular-nums", phonePaise !== undefined && "max-sm:hidden")}>{center}</span>
        {sub ? <span className={cn("text-[11px] text-muted-foreground", phonePaise !== undefined && "max-sm:hidden")}>{sub}</span> : null}
      </div>
    </div>
  );
}

/** One thin bar split into slices: the ring's stand-in on a phone. Negative values are left out. */
export function SplitBar({ slices }: { slices: Slice[] }) {
  const shown = slices.filter((s) => s.valuePaise > 0);
  return (
    <div className="flex h-3 gap-0.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={shown.map((s) => `${s.label} ${formatINR(s.valuePaise)}`).join(", ") || "Nothing yet"}>
      {shown.map((s) => (
        <span key={s.label} className="h-full min-w-1" style={{ flexGrow: s.valuePaise, flexBasis: 0, backgroundColor: s.color }} />
      ))}
    </div>
  );
}

/** What each slice is. With `stackOnPhone` the amount goes under the name on a phone, for a legend beside a ring. */
export function Legend({ slices, total, stackOnPhone }: { slices: Slice[]; total?: number; stackOnPhone?: boolean }) {
  const sum = total ?? slices.reduce((s, x) => s + Math.max(0, x.valuePaise), 0);
  return (
    <ul className="min-w-0 flex-1 space-y-1.5 text-sm">
      {slices.map((s) => (
        <li key={s.label} className={cn("flex items-center gap-2", stackOnPhone && "max-sm:flex-wrap max-sm:gap-y-0")}>
          <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: s.color }} />
          <span className="min-w-0 flex-1 truncate">{s.label}</span>
          <span className={cn("shrink-0 tabular-nums", s.valuePaise < 0 && "text-destructive", stackOnPhone && "max-sm:order-last max-sm:w-full max-sm:pl-4.5 max-sm:font-medium")}>{formatINR(s.valuePaise)}</span>
          {sum > 0 && s.valuePaise > 0 ? <span className="w-10 shrink-0 text-right text-xs text-muted-foreground tabular-nums">{Math.round((s.valuePaise / sum) * 100)}%</span> : <span className="w-10 shrink-0" />}
        </li>
      ))}
    </ul>
  );
}

const amountOf = (series: ChartSeries, v: number, money: (paise: number) => string) => (series.counts ? `${v} day${v === 1 ? "" : "s"}` : money(v));

function PartNames({ names }: { names: string[] }) {
  return (
    <p className="mt-2 flex flex-wrap gap-3 text-xs text-muted-foreground">
      {names.map((n, i) => (
        <span key={n} className="inline-flex items-center gap-1">
          <span className="size-2.5 rounded-sm" style={{ backgroundColor: PART_COLORS[i] }} /> {n}
        </span>
      ))}
    </p>
  );
}

/** The same bars lying down, for a phone: the whole name and exact amount above each bar, which upright bars have no room for. */
function Rows({ series }: { series: ChartSeries }) {
  const max = Math.max(...series.bars.flatMap((b) => b.parts ?? [b.valuePaise]), 1);
  return (
    <div>
      <ul className="space-y-2.5">
        {series.bars.map((b) => {
          const parts = b.parts ?? [b.valuePaise];
          const body = (
            <>
              <span className="flex items-baseline gap-2 text-sm">
                <span className="min-w-0 flex-1 truncate font-medium">{b.label}</span>
                {b.sub && !series.counts ? <span className="shrink-0 text-[11px] text-muted-foreground">{b.sub}</span> : null}
                {b.parts ? null : <span className="shrink-0 tabular-nums">{amountOf(series, b.valuePaise, formatINR)}</span>}
              </span>
              {parts.map((v, i) => (
                <span key={i} className="mt-1 flex items-center gap-2">
                  <span className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-muted">
                    <span className="block h-full rounded-full transition-[width] duration-500" style={{ width: `${v > 0 ? Math.max(2, (v / max) * 100) : 0}%`, backgroundColor: b.parts ? PART_COLORS[i] : "var(--primary)" }} />
                  </span>
                  {b.parts ? (
                    <span className="w-24 shrink-0 text-right text-xs tabular-nums">
                      <span className="sr-only">{series.partNames?.[i]} </span>
                      {amountOf(series, v, formatINR)}
                    </span>
                  ) : null}
                </span>
              ))}
            </>
          );
          return (
            <li key={b.key}>
              {b.href ? (
                <Link href={b.href} className="block rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                  {body}
                </Link>
              ) : (
                body
              )}
            </li>
          );
        })}
      </ul>
      {series.partNames ? <PartNames names={series.partNames} /> : null}
    </div>
  );
}

/**
 * Upright bars, the amount under each. Bars with parts (Debt: total, paid, balance) draw the parts side by side. When there are
 * many (one a day), a phone shows every fifth or tenth date and writes one day's amount above: the highest, or the one tapped.
 */
function Bars({ series }: { series: ChartSeries }) {
  const { bars } = series;
  const [picked, setPicked] = useState<string | null>(null);
  if (bars.length === 0) return <p className="py-12 text-center text-sm text-muted-foreground">{series.empty}</p>;
  const values = bars.flatMap((b) => (b.parts ? b.parts : [b.valuePaise])).map((v) => Math.max(0, v));
  const max = Math.max(...values, 1);
  const crowded = bars.length > 12;
  const show = (v: number) => amountOf(series, v, compactINR);
  const every = bars.length > 31 ? 10 : 5;
  const highest = bars.reduce((a, b) => (b.valuePaise > a.valuePaise ? b : a));
  const tapped = bars.find((b) => b.key === picked);
  const told: ChartBar = tapped ?? highest;
  return (
    <div>
      {crowded && max > 1 ? (
        <p className="mb-2 text-xs text-muted-foreground sm:hidden" aria-live="polite">
          {tapped ? "" : "Highest: "}
          {/^\d{4}-\d{2}-\d{2}$/.test(told.key) ? shortDay(told.key) : told.label}
          {told.sub ? ` (${told.sub})` : ""} <span className="font-semibold text-foreground tabular-nums">{amountOf(series, told.valuePaise, formatINR)}</span>
          {tapped ? null : " · tap any bar"}
        </p>
      ) : null}
      <ul className={cn("flex h-44 items-end sm:h-52 border-b", crowded ? "gap-px" : "gap-1.5 sm:gap-3")} aria-label="Bar chart">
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
              ) : crowded ? (
                <button type="button" tabIndex={-1} aria-label={title} onClick={() => setPicked(b.key)} className={cn("flex h-full w-full items-end", b !== told && "max-sm:opacity-55")}>
                  {body}
                </button>
              ) : (
                body
              )}
            </li>
          );
        })}
      </ul>
      <ul className={cn("flex pt-1", crowded ? "gap-px" : "gap-1.5 sm:gap-3")}>
        {bars.map((b, n) => (
          <li key={b.key} className="flex min-w-0 flex-1 flex-col items-center text-center">
            <span className={cn("w-full truncate text-[11px] font-medium", crowded && "text-[9px] max-sm:w-auto max-sm:overflow-visible max-sm:text-[10px]", crowded && n % every !== 0 && "max-sm:hidden")}>{b.label}</span>
            {b.sub && crowded ? <span className="text-[8px] text-muted-foreground max-sm:hidden">{b.sub.slice(0, 2)}</span> : null}
            {crowded ? (
              <span className="mt-0.5 text-[9px] text-muted-foreground tabular-nums [writing-mode:vertical-rl] max-sm:hidden">{b.valuePaise ? show(b.valuePaise) : ""}</span>
            ) : (
              <>
                {(b.parts ?? [b.valuePaise]).map((v, i) => (
                  <span key={i} className="w-full truncate text-[11px] tabular-nums" style={b.parts ? { color: PART_COLORS[i] } : undefined}>
                    {show(v)}
                  </span>
                ))}
                {b.sub ? <span className="w-full truncate text-[10px] text-muted-foreground">{b.sub}</span> : null}
              </>
            )}
          </li>
        ))}
      </ul>
      {series.partNames ? <PartNames names={series.partNames} /> : null}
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
  // Days and weekdays read best as upright bars everywhere; named things lie down on a phone so their names fit.
  const upright = view === "date" || view === "weekday" || (view === "food" && food === "days") || shown.bars.length === 0;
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
      {upright ? null : (
        <div className="sm:hidden">
          <Rows series={shown} />
        </div>
      )}
      <div className={upright ? undefined : "max-sm:hidden"}>
        <Bars series={shown} />
      </div>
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
