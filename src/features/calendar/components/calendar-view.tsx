"use client";

import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ChoiceControl } from "@/components/shared/choice-control";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Empty } from "@/features/life/components/fields";
import { WEEKDAY_SHORT, datesBetween, formatDay, formatMonth, formatTime, plusDays } from "@/features/life/dates";
import type { LifeResult } from "@/features/life/result";
import { shiftMonth } from "@/lib/date-range";
import { cn } from "@/lib/utils";
import { CALENDAR_VIEWS, CALENDAR_VIEW_LABEL, SOURCE_LABEL, byDate, monthGrid, rangeOf, type CalendarItem, type CalendarSettings, type CalendarSource, type CalendarView } from "../model";

type Load = (raw: unknown) => Promise<LifeResult<{ items: CalendarItem[]; failed: CalendarSource[] }>>;


export function CalendarView({ today, settings, initial, initialFailed, load }: { today: string; settings: CalendarSettings; initial: CalendarItem[]; initialFailed: CalendarSource[]; load: Load }) {
  const [view, setView] = useState<CalendarView>(settings.defaultView);
  const [anchor, setAnchor] = useState(today);
  const [selected, setSelected] = useState(today);
  const [items, setItems] = useState(initial);
  const [failed, setFailed] = useState(initialFailed);
  const [off, setOff] = useState<CalendarSource[]>([]);
  const range = useMemo(() => rangeOf(view, anchor, settings.weekStartsMonday), [view, anchor, settings.weekStartsMonday]);
  const loaded = useRef(JSON.stringify(rangeOf(settings.defaultView, today, settings.weekStartsMonday)));

  useEffect(() => {
    const key = JSON.stringify(range);
    if (key === loaded.current) return;
    loaded.current = key;
    void load(range).then((r) => {
      if (!r.ok) return void toast.error(r.error);
      setItems(r.items);
      setFailed(r.failed);
    });
  }, [range, load]);

  const shown = items.filter((i) => !off.includes(i.source) && (settings.showCompleted || !i.done));
  const days = byDate(shown, settings.sources);
  const color = (s: CalendarSource) => settings.colors[s];
  const step = (dir: -1 | 1) => setAnchor(view === "month" ? `${shiftMonth(anchor.slice(0, 7), dir)}-01` : plusDays(anchor, dir * (view === "week" ? 7 : 30)));
  const heading = view === "month" ? formatMonth(anchor.slice(0, 7)) : `${formatDay(range.from, false)} – ${formatDay(range.to)}`;
  const weekdays = settings.weekStartsMonday ? [1, 2, 3, 4, 5, 6, 0] : [0, 1, 2, 3, 4, 5, 6];

  return (
    <>
      <PageHeader title="My Calendar" />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <ChoiceControl label="View" value={view} onChange={setView} choices={CALENDAR_VIEWS.map((v) => ({ value: v, label: CALENDAR_VIEW_LABEL[v] }))} />
        <div className="flex items-center gap-1">
          <Button size="icon" variant="outline" aria-label="Earlier" onClick={() => step(-1)}>
            <ChevronLeft />
          </Button>
          <span className="min-w-40 text-center text-sm font-semibold">{heading}</span>
          <Button size="icon" variant="outline" aria-label="Later" onClick={() => step(1)}>
            <ChevronRight />
          </Button>
        </div>
        <Button size="sm" variant="ghost" onClick={() => { setAnchor(today); setSelected(today); }}>
          Today
        </Button>
      </div>
      <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Show">
        {settings.sources.map((s) => (
          <button key={s} type="button" aria-pressed={!off.includes(s)} onClick={() => setOff(off.includes(s) ? off.filter((x) => x !== s) : [...off, s])} className={cn("flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium", off.includes(s) && "opacity-40")}>
            <span className="size-2 rounded-full" style={{ backgroundColor: color(s) }} />
            {SOURCE_LABEL[s]}
          </button>
        ))}
      </div>
      {failed.length > 0 ? <p className="mb-3 text-xs text-muted-foreground">Not shown (could not be read yet): {failed.map((s) => SOURCE_LABEL[s]).join(", ")}.</p> : null}

      {view === "month" ? (
        <div className="grid gap-4 xl:grid-cols-[1fr_22rem]">
          <div className="overflow-hidden rounded-2xl border bg-card">
            <div className="grid grid-cols-7 border-b text-center text-xs font-medium text-muted-foreground">
              {weekdays.map((w) => (
                <div key={w} className="py-1.5">
                  {WEEKDAY_SHORT[w]}
                </div>
              ))}
            </div>
            {monthGrid(anchor.slice(0, 7), settings.weekStartsMonday).map((week) => (
              <div key={week[0]} className="grid grid-cols-7 border-b last:border-b-0">
                {week.map((d) => {
                  const list = days.get(d) ?? [];
                  const inMonth = d.startsWith(anchor.slice(0, 7));
                  return (
                    <button key={d} type="button" onClick={() => setSelected(d)} aria-pressed={d === selected} aria-label={`${formatDay(d)}: ${list.length} items`} className={cn("flex min-h-24 flex-col gap-0.5 border-r p-1 text-left last:border-r-0 hover:bg-muted/50", !inMonth && "bg-muted/30 text-muted-foreground", d === selected && "ring-2 ring-primary ring-inset")}>
                      <span className={cn("mb-0.5 flex size-6 items-center justify-center rounded-full text-xs font-semibold tabular-nums", d === today && "bg-primary text-primary-foreground")}>{+d.slice(8, 10)}</span>
                      {list.slice(0, 3).map((i) => (
                        <span key={i.id} className={cn("truncate rounded px-1 text-[11px] leading-4", i.done && "line-through opacity-60")} style={{ backgroundColor: `${color(i.source)}22`, color: color(i.source) }}>
                          {i.time ? `${formatTime(i.time).replace(":00", "")} ` : ""}
                          {i.title}
                        </span>
                      ))}
                      {list.length > 3 ? <span className="px-1 text-[11px] text-muted-foreground">+{list.length - 3} more</span> : null}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
          <DayList date={selected} today={today} items={days.get(selected) ?? []} color={color} />
        </div>
      ) : view === "week" ? (
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
          {datesBetween(range.from, range.to).map((d) => (
            <DayList key={d} date={d} today={today} items={days.get(d) ?? []} color={color} compact />
          ))}
        </div>
      ) : (
        (() => {
          const dates = datesBetween(range.from, range.to).filter((d) => days.has(d));
          if (dates.length === 0) return <Empty>Nothing in the next 30 days.</Empty>;
          return (
            <div className="space-y-3">
              {dates.map((d) => (
                <DayList key={d} date={d} today={today} items={days.get(d) ?? []} color={color} />
              ))}
            </div>
          );
        })()
      )}
    </>
  );
}

function DayList({ date, today, items, color, compact }: { date: string; today: string; items: CalendarItem[]; color: (s: CalendarSource) => string; compact?: boolean }) {
  return (
    <section className={cn("rounded-2xl border bg-card p-3", date === today && "border-primary/50")}>
      <h2 className="mb-2 text-sm font-semibold">{date === today ? `Today · ${formatDay(date, false)}` : formatDay(date)}</h2>
      {items.length === 0 ? <p className="text-xs text-muted-foreground">Nothing on this day.</p> : null}
      <ul className="space-y-1">
        {items.map((i) => (
          <li key={i.id}>
            <Link href={i.href} className="flex items-start gap-2 rounded-lg px-1.5 py-1 text-sm hover:bg-muted">
              <span className="mt-1.5 size-2 shrink-0 rounded-full" style={{ backgroundColor: color(i.source) }} />
              <span className="min-w-0 flex-1">
                <span className={cn("block truncate", i.done && "text-muted-foreground line-through")}>{i.title}</span>
                {!compact ? (
                  <span className="block truncate text-xs text-muted-foreground">
                    {SOURCE_LABEL[i.source]}
                    {i.time ? ` · ${formatTime(i.time)}` : ""}
                    {i.detail ? ` · ${i.detail}` : ""}
                  </span>
                ) : i.time ? (
                  <span className="block text-[11px] text-muted-foreground">{formatTime(i.time)}</span>
                ) : null}
              </span>
              {i.done ? <Check className="mt-0.5 size-3.5 shrink-0 text-emerald-600" /> : null}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
