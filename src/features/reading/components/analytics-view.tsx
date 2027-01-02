"use client";

import { useState } from "react";
import { Empty, Stat } from "@/features/life/components/fields";
import { formatDay, plusDays } from "@/features/life/dates";
import { cn } from "@/lib/utils";
import { lastMonths, readingSpeed, streaks, type ReadDay } from "../model";
import { Bar, Panel } from "./bits";

const time = (seconds: number) => {
  const m = Math.round(seconds / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
};
const monthName = (m: string, year = false) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "short", timeZone: "UTC", ...(year ? { year: "numeric" } : {}) });
type Measure = "seconds" | "pages";

/** One measure over time. Point at a bar, or tap it, to read it. */
function Bars({ bars, show, every = 1 }: { bars: { key: string; label: string; name: string; value: number }[]; show: (v: number) => string; /** Which labels are written below. */ every?: number }) {
  const [at, setAt] = useState<string | null>(null);
  const max = Math.max(1, ...bars.map((b) => b.value));
  const top = bars.reduce((a, b) => (b.value > a.value ? b : a), bars[0]!);
  const told = bars.find((b) => b.key === at) ?? top;
  return (
    <div>
      <p className="mb-2 text-sm" aria-live="polite">
        <span className="text-muted-foreground">{at ? told.name : `Most: ${told.name}`}</span> <span className="font-semibold tabular-nums">{show(told.value)}</span>
      </p>
      <ul className="flex h-40 border-b" onPointerLeave={(e) => e.pointerType === "mouse" && setAt(null)}>
        {bars.map((b) => (
          <li key={b.key} className="min-w-0 flex-1">
            <button type="button" aria-label={`${b.name}: ${show(b.value)}`} onPointerEnter={() => setAt(b.key)} onFocus={() => setAt(b.key)} onClick={() => setAt(b.key)} className="flex size-full items-end justify-center px-px outline-none focus-visible:bg-muted">
              <span className={cn("w-full max-w-6 rounded-t-[4px] bg-primary transition-[height,opacity] duration-500", at && at !== b.key && "opacity-45")} style={{ height: b.value > 0 ? `${Math.max(2, (b.value / max) * 100)}%` : 0 }} />
            </button>
          </li>
        ))}
      </ul>
      <ul aria-hidden className="flex pt-1 text-[11px] text-muted-foreground">
        {bars.map((b, i) => (
          <li key={b.key} className="flex min-w-0 flex-1 justify-center">
            {i % every === 0 ? <span className="whitespace-nowrap">{b.label}</span> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function AnalyticsView({ days, today, finished, words, entries }: { days: ReadDay[]; today: string; finished: number; /** Words saved. */ words: number; entries: number }) {
  const [measure, setMeasure] = useState<Measure>("seconds");
  const [month, setMonth] = useState(today.slice(0, 7));
  if (!days.length) return <Empty>Your reading time, pages and streak show here once you have read a little.</Empty>;
  const of = (d: ReadDay | undefined) => d?.[measure] ?? 0;
  const byDate = new Map(days.map((d) => [d.date, d]));
  const sum = (list: ReadDay[], m: "seconds" | "pages" | "words") => list.reduce((s, d) => s + d[m], 0);
  const show = (v: number) => (measure === "seconds" ? time(v) : `${v} page${v === 1 ? "" : "s"}`);
  const run = streaks(days, today);
  const speed = readingSpeed(days);
  const months = lastMonths(today, 12);
  const inMonth = days.filter((d) => d.date.startsWith(month));
  const length = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5), 0)).getUTCDate();
  const week = Array.from({ length: 7 }, (_, i) => byDate.get(plusDays(today, -i))).filter((d) => d !== undefined);
  const books = new Map<string, { title: string; seconds: number; pages: number }>();
  for (const d of inMonth)
    for (const [id, b] of Object.entries(d.books)) {
      const was = books.get(id);
      books.set(id, { title: b.title, seconds: (was?.seconds ?? 0) + b.seconds, pages: (was?.pages ?? 0) + b.pages });
    }
  const top = [...books.values()].sort((a, b) => b.seconds - a.seconds);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Today" value={time(byDate.get(today)?.seconds ?? 0)} hint={`${byDate.get(today)?.pages ?? 0} pages`} />
        <Stat label="Last 7 days" value={time(sum(week, "seconds"))} hint={`${sum(week, "pages")} pages`} />
        <Stat label="Streak" value={`${run.now} day${run.now === 1 ? "" : "s"}`} hint={`Longest: ${run.best}`} />
        <Stat label="Books finished" value={finished} hint={`${sum(days, "pages").toLocaleString("en-IN")} pages in all`} />
        <Stat label="Time in all" value={time(sum(days, "seconds"))} />
        <Stat label="Words read" value={sum(days, "words").toLocaleString("en-IN")} hint="On finished pages" />
        <Stat label="Your speed" value={speed ? `${speed} a minute` : "Not yet"} hint={speed ? "Words, estimated" : "Read a few pages first"} />
        <Stat label="Kept" value={`${words} word${words === 1 ? "" : "s"}`} hint={`${entries} in the journal`} />
      </div>
      <div role="group" aria-label="Show" className="flex w-fit rounded-lg border p-0.5 text-sm">
        {(["seconds", "pages"] as const).map((m) => (
          <button key={m} type="button" aria-pressed={measure === m} onClick={() => setMeasure(m)} className={cn("h-8 rounded-md px-3", measure === m ? "bg-primary text-primary-foreground" : "hover:bg-muted")}>
            {m === "seconds" ? "Time" : "Pages"}
          </button>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Month by month">
          <Bars bars={months.map((m) => ({ key: m, label: monthName(m), name: monthName(m, true), value: days.filter((d) => d.date.startsWith(m)).reduce((s, d) => s + of(d), 0) }))} show={show} every={2} />
        </Panel>
        <section className="space-y-3 rounded-2xl border bg-card p-4">
          <div className="flex items-center gap-2">
            <h2 className="flex-1 font-semibold">Day by day</h2>
            <input type="month" aria-label="Month" value={month} max={today.slice(0, 7)} onChange={(e) => /^\d{4}-\d{2}$/.test(e.target.value) && setMonth(e.target.value)} className="h-9 rounded-lg border border-input bg-background px-2 text-sm" />
          </div>
          <Bars key={month} bars={Array.from({ length }, (_, i) => {
            const date = `${month}-${String(i + 1).padStart(2, "0")}`;
            return { key: date, label: String(i + 1), name: formatDay(date, false), value: of(byDate.get(date)) };
          })} show={show} every={5} />
        </section>
      </div>
      {top.length ? (
        <Panel title={`Books in ${monthName(month, true)}`}>
          <ul className="space-y-3">
            {top.map((b) => (
              <li key={b.title} className="space-y-1 text-sm">
                <div className="flex gap-2">
                  <span className="min-w-0 flex-1 truncate">{b.title}</span>
                  <span className="text-muted-foreground tabular-nums">
                    {time(b.seconds)} · {b.pages} pages
                  </span>
                </div>
                <Bar percent={Math.round((b.seconds / Math.max(1, top[0]!.seconds)) * 100)} />
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}
    </div>
  );
}
