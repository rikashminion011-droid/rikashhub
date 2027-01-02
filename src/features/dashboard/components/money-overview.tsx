import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import Link from "next/link";
import { formatINR } from "@/lib/finance";
import { cn } from "@/lib/utils";
import { IN_COLOR, OUT_COLOR } from "../model";
import { LineChart } from "./dashboard-charts";
import type { MoneyOverview as Overview, Share } from "../overview";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthLabel = (m: string) => `${MONTHS[+m.slice(5, 7) - 1]} ${m.slice(2, 4)}`;
const dayLabel = (d: string) => `${+d.slice(8, 10)} ${MONTHS[+d.slice(5, 7) - 1]}`;
const signed = (paise: number) => (paise < 0 ? `−${formatINR(-paise)}` : formatINR(paise));
/** Short amounts for chart labels: ₹1.2L, ₹45K, ₹900. */
const compact = (paise: number) => {
  const r = Math.abs(paise) / 100;
  const s = r >= 1e7 ? `${(r / 1e7).toFixed(1)}Cr` : r >= 1e5 ? `${(r / 1e5).toFixed(1)}L` : r >= 1e3 ? `${(r / 1e3).toFixed(r >= 1e4 ? 0 : 1)}K` : `${Math.round(r)}`;
  return `${paise < 0 ? "−" : ""}₹${s.replace(".0", "")}`;
};

// Two series (money in, money out): emerald and violet, checked for colour-blind separation. Text stays in text colours.
const IN_BAR = "bg-emerald-600 dark:bg-emerald-400";
const OUT_BAR = "bg-violet-600 dark:bg-violet-400";

/**
 * Change against the period before. For spending, more is marked as a warning and less as good; for money in, the other
 * way round. Always with an arrow and words, never colour alone.
 */
function Change({ now, before, moreIsGood }: { now: number; before: number | null; moreIsGood: boolean }) {
  if (before === null) return null;
  if (before === 0) return <span className="text-[11px] text-muted-foreground">{now === 0 ? "Same as before" : "Nothing in the period before"}</span>;
  const pct = Math.round(((now - before) / before) * 100);
  if (pct === 0)
    return (
      <span className="inline-flex items-center gap-0.5 text-[11px] text-muted-foreground">
        <Minus className="size-3" aria-hidden /> Same as the period before
      </span>
    );
  const up = pct > 0;
  const good = up === moreIsGood;
  return (
    <span className={cn("inline-flex items-center gap-0.5 text-[11px] font-medium", good ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400")}>
      {up ? <ArrowUpRight className="size-3" aria-hidden /> : <ArrowDownRight className="size-3" aria-hidden />}
      {Math.abs(pct)}% {up ? "more" : "less"} than the period before
    </span>
  );
}

function Kpi({ label, value, sub, children, tone }: { label: string; value: string; sub?: string; children?: React.ReactNode; tone?: string }) {
  return (
    <div className="min-w-0 rounded-xl border bg-card px-4 py-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn("truncate text-xl font-semibold tabular-nums sm:text-2xl", tone)}>{value}</p>
      {sub ? <p className="text-[11px] text-muted-foreground">{sub}</p> : null}
      {children}
    </div>
  );
}

/** Ranked horizontal bars in one hue: the share of spending, with the amount, percent and change beside each. */
function ShareBars({ items, empty }: { items: Share[]; empty: string }) {
  if (items.length === 0) return <p className="py-6 text-center text-sm text-muted-foreground">{empty}</p>;
  const max = Math.max(...items.map((i) => i.paise), 1);
  return (
    <ul className="space-y-3">
      {items.map((s) => {
        const change = s.previousPaise === null ? null : s.previousPaise === 0 ? "new" : Math.round(((s.paise - s.previousPaise) / s.previousPaise) * 100);
        return (
          <li key={s.key} className="space-y-1" title={`${s.label}: ${formatINR(s.paise)} · ${s.share}% · ${s.count} payment${s.count === 1 ? "" : "s"}`}>
            <div className="flex items-baseline gap-2 text-sm">
              <span className="min-w-0 flex-1 truncate font-medium">
                {s.href ? (
                  <Link href={s.href} className="underline-offset-4 hover:underline">
                    {s.label}
                  </Link>
                ) : (
                  s.label
                )}
              </span>
              <span className="shrink-0 tabular-nums">{formatINR(s.paise)}</span>
              <span className="w-12 shrink-0 text-right text-xs text-muted-foreground tabular-nums">{s.share}%</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="h-2 flex-1 rounded-full bg-muted">
                <div className="h-full rounded-full bg-violet-500 dark:bg-violet-400" style={{ width: `${Math.max(2, (s.paise / max) * 100)}%` }} />
              </div>
              <span className="w-24 shrink-0 text-right text-[11px] text-muted-foreground tabular-nums">
                {change === null ? `${s.count} paid` : change === "new" ? "new this period" : `${change > 0 ? "▲" : change < 0 ? "▼" : "="} ${Math.abs(change)}%`}
              </span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Money in and out for each of the last six months: pairs of columns on one scale, with a legend. */
export function MonthColumns({ months, colors, line }: { months: Overview["months"]; /** Your own colours (Settings > Dashboard). */ colors?: { in: string; out: string }; line?: boolean }) {
  if (line)
    return (
      <LineChart
        labels={months.map((m) => monthLabel(m.month))}
        lines={[
          { name: "Money in", color: colors?.in ?? IN_COLOR, values: months.map((m) => m.inPaise) },
          { name: "Money out", color: colors?.out ?? OUT_COLOR, values: months.map((m) => m.outPaise) },
        ]}
      />
    );
  const max = Math.max(...months.flatMap((m) => [m.inPaise, m.outPaise]), 1);
  return (
    <div className="space-y-2">
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs" aria-label="Legend">
        <li className="flex items-center gap-1.5">
          <span className={cn("size-2.5 rounded-sm", IN_BAR)} style={{ backgroundColor: colors?.in }} aria-hidden /> Money in
        </li>
        <li className="flex items-center gap-1.5">
          <span className={cn("size-2.5 rounded-sm", OUT_BAR)} style={{ backgroundColor: colors?.out }} aria-hidden /> Money out
        </li>
      </ul>
      <ul className="grid h-44 grid-cols-6 items-end gap-2 border-b border-border/70" aria-label="Money in and out by month">
        {months.map((m) => (
          <li key={m.month} className="flex h-full min-w-0 items-end justify-center gap-0.5" title={`${monthLabel(m.month)}: in ${formatINR(m.inPaise)}, out ${formatINR(m.outPaise)}, left ${signed(m.inPaise - m.outPaise)}`}>
            {[
              { v: m.inPaise, c: IN_BAR, own: colors?.in },
              { v: m.outPaise, c: OUT_BAR, own: colors?.out },
            ].map((b, i) => (
              <div key={i} className="flex h-full w-1/2 max-w-6 flex-col items-center justify-end">
                <div className={cn("w-full rounded-t", b.c)} style={{ backgroundColor: b.own, height: b.v ? `${Math.max(2, (b.v / max) * 100)}%` : "0" }} />
              </div>
            ))}
          </li>
        ))}
      </ul>
      <ul className="grid grid-cols-6 gap-2 text-center">
        {months.map((m) => (
          <li key={m.month} className="min-w-0">
            <p className="text-[11px] font-medium">{monthLabel(m.month)}</p>
            <p className={cn("truncate text-[10px] tabular-nums", m.inPaise - m.outPaise < 0 ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground")}>{compact(m.inPaise - m.outPaise)}</p>
          </li>
        ))}
      </ul>
      <p className="text-[11px] text-muted-foreground">Under each month: what was left (money in minus money out).</p>
    </div>
  );
}

function WeekdayColumns({ weekdays }: { weekdays: Overview["weekdays"] }) {
  const max = Math.max(...weekdays.map((w) => w.paise), 1);
  const top = weekdays.reduce((a, b) => (b.paise > a.paise ? b : a));
  return (
    <div className="space-y-2">
      <ul className="grid h-32 grid-cols-7 items-end gap-1.5" aria-label="Spending by weekday">
        {weekdays.map((w) => (
          <li key={w.label} className="flex h-full flex-col items-center justify-end gap-1" title={`${w.label}: ${formatINR(w.paise)}`}>
            {w.paise > 0 && w === top ? <span className="text-[10px] font-semibold tabular-nums">{compact(w.paise)}</span> : null}
            <div className="w-full max-w-8 rounded-t bg-violet-500 dark:bg-violet-400" style={{ height: w.paise ? `${Math.max(2, (w.paise / max) * 100)}%` : "0" }} />
          </li>
        ))}
      </ul>
      <ul className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-medium">
        {weekdays.map((w) => (
          <li key={w.label}>{w.label}</li>
        ))}
      </ul>
    </div>
  );
}

export function Panel({ title, note, children, className }: { title: string; note?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("min-w-0 space-y-3 rounded-xl border bg-card p-4", className)} aria-label={title}>
      <div>
        <h3 className="text-sm font-semibold">{title}</h3>
        {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
      </div>
      {children}
    </section>
  );
}

/** The top of the Dashboard: totals for the period and where the money went. */
export function MoneyOverview({ o, transactionsHref }: { o: Overview; transactionsHref: string }) {
  const p = o.previous;
  return (
    <section className="space-y-4" aria-labelledby="money-overview">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="money-overview" className="text-base font-semibold">
          Money overview
        </h2>
        <p className="text-xs text-muted-foreground">
          {dayLabel(o.from)} {o.from.slice(0, 4)} – {dayLabel(o.to)} {o.to.slice(0, 4)} · {o.days} day{o.days === 1 ? "" : "s"}
          {p ? ` · compared with ${dayLabel(p.from)} – ${dayLabel(p.to)}` : ""}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Money in" value={formatINR(o.inPaise)}>
          <Change now={o.inPaise} before={p?.inPaise ?? null} moreIsGood />
        </Kpi>
        <Kpi label="Money out" value={formatINR(o.outPaise)} sub={`${o.count} transactions`}>
          <Change now={o.outPaise} before={p?.outPaise ?? null} moreIsGood={false} />
        </Kpi>
        <Kpi label={o.netPaise < 0 ? "Overspent" : "Left over"} value={signed(o.netPaise)} tone={o.netPaise < 0 ? "text-amber-700 dark:text-amber-400" : undefined} sub={o.savedRate === null ? "Nothing came in" : o.netPaise < 0 ? `Spent ${-o.savedRate}% more than came in` : `${o.savedRate}% of money in kept`} />
        <Kpi label="Average spend a day" value={formatINR(o.averageOutPerDayPaise)} sub={o.biggestDay ? `Biggest day: ${dayLabel(o.biggestDay.day)}, ${formatINR(o.biggestDay.paise)}` : "No spending yet"} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Where the money went" note={p ? "By category · share of spending · change from the period before" : "By category · share of spending"}>
          <ShareBars items={o.categories} empty="No spending in this period." />
        </Panel>
        <Panel title="Paid from" note="By bank or account">
          <ShareBars items={o.banks} empty="No spending in this period." />
        </Panel>
        <Panel title="Last six months" note={`Money in and out, up to ${monthLabel(o.to.slice(0, 7))}`}>
          <MonthColumns months={o.months} />
        </Panel>
        <div className="grid min-w-0 gap-4">
          <Panel title="Spending by weekday" note="Which days the money goes">
            <WeekdayColumns weekdays={o.weekdays} />
          </Panel>
          <Panel title="Biggest expenses">
            {o.top.length === 0 ? (
              <p className="py-4 text-center text-sm text-muted-foreground">No spending in this period.</p>
            ) : (
              <ol className="divide-y text-sm">
                {o.top.map((t) => (
                  <li key={t.id} className="flex items-center gap-2 py-1.5">
                    <span className="w-14 shrink-0 text-xs text-muted-foreground tabular-nums">{dayLabel(t.day)}</span>
                    <span className="min-w-0 flex-1 truncate">
                      {t.title}
                      {t.category && t.category !== t.title ? <span className="text-xs text-muted-foreground"> · {t.category}</span> : null}
                    </span>
                    <span className="shrink-0 font-medium tabular-nums">{formatINR(t.paise)}</span>
                  </li>
                ))}
              </ol>
            )}
            <Link href={transactionsHref} className="text-xs font-medium text-primary underline-offset-4 hover:underline">
              All transactions
            </Link>
          </Panel>
        </div>
      </div>
    </section>
  );
}
