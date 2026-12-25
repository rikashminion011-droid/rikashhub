"use client";

import { Check, ChevronDown, ChevronLeft, ChevronRight, Filter } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ChoiceControl } from "@/components/shared/choice-control";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Empty } from "@/features/life/components/fields";
import { WEEKDAY_SHORT, datesBetween, formatDay, formatMonth, formatTime, plusDays } from "@/features/life/dates";
import type { LifeResult } from "@/features/life/result";
import { shiftMonth } from "@/lib/date-range";
import { cn } from "@/lib/utils";
import { CALENDAR_VIEWS, CALENDAR_VIEW_LABEL, SOURCE_LABEL, allSources, byDate, monthGrid, rangeOf, type CalendarItem, type CalendarSettings, type CalendarSource, type CalendarView } from "../model";

type Load = (raw: unknown) => Promise<LifeResult<{ items: CalendarItem[]; failed: CalendarSource[] }>>;
type SaveFilter = (raw: unknown) => Promise<LifeResult<{ visible: CalendarSource[] | null }>>;

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Closes a pop-over when you click or tap outside it, or press Escape. */
function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close]);
  return ref;
}

/**
 * My Calendar. A "Show" dropdown at the top (All, or any mix of Reminders, To-Do, Planner, Habits, Monthly Due, Savings goals,
 * Transactions, Food entries…) decides what is drawn; the choice is kept on the account until changed. The month name opens a
 * picker to jump to any month. The month fits the screen without scrolling, on a phone too, where a day's list opens from the bottom.
 */
export function CalendarView({ today, settings, initial, initialFailed, load, saveFilter }: { today: string; settings: CalendarSettings; initial: CalendarItem[]; initialFailed: CalendarSource[]; load: Load; saveFilter: SaveFilter }) {
  const sources = allSources(settings);
  const [view, setView] = useState<CalendarView>(settings.defaultView);
  const [anchor, setAnchor] = useState(today);
  const [selected, setSelected] = useState(today);
  const [dayOpen, setDayOpen] = useState(false);
  const [items, setItems] = useState(initial);
  const [failed, setFailed] = useState(initialFailed);
  const [visible, setVisible] = useState<CalendarSource[] | null>(settings.visible);
  const sourceKey = sources.join(",");
  const visibleKey = visible === null ? "*" : visible.join(",");
  // eslint-disable-next-line react-hooks/exhaustive-deps -- recomputed when the lists change, not on every render
  const shownSources = useMemo(() => (visible === null ? sources : sources.filter((s) => visible.includes(s))), [sourceKey, visibleKey]);
  const range = useMemo(() => rangeOf(view, anchor, settings.weekStartsMonday), [view, anchor, settings.weekStartsMonday]);
  const loaded = useRef(JSON.stringify({ ...rangeOf(settings.defaultView, today, settings.weekStartsMonday), s: shownSources.join(",") }));

  useEffect(() => {
    const key = JSON.stringify({ ...range, s: shownSources.join(",") });
    if (key === loaded.current) return;
    loaded.current = key;
    void load({ ...range, sources: shownSources }).then((r) => {
      if (!r.ok) return void toast.error(r.error);
      setItems(r.items);
      setFailed(r.failed);
    });
  }, [range, load, shownSources]);

  async function changeVisible(next: CalendarSource[] | null) {
    setVisible(next);
    const r = await saveFilter(next);
    if (!r.ok) toast.error(r.error);
  }

  const shown = items.filter((i) => shownSources.includes(i.source) && (settings.showCompleted || !i.done));
  const days = byDate(shown, sources);
  const color = (s: CalendarSource) => settings.colors[s];
  const step = (dir: -1 | 1) => setAnchor(view === "month" ? `${shiftMonth(anchor.slice(0, 7), dir)}-01` : plusDays(anchor, dir * (view === "week" ? 7 : 30)));
  const heading = view === "month" ? formatMonth(anchor.slice(0, 7)) : `${formatDay(range.from, false)} – ${formatDay(range.to)}`;
  const weekdays = settings.weekStartsMonday ? [1, 2, 3, 4, 5, 6, 0] : [0, 1, 2, 3, 4, 5, 6];
  const grid = monthGrid(anchor.slice(0, 7), settings.weekStartsMonday);

  function pick(d: string) {
    setSelected(d);
    // Below the wide layout the day's list has no room beside the month: it opens from the bottom.
    if (!window.matchMedia("(min-width: 1280px)").matches) setDayOpen(true);
  }

  return (
    // The page is as tall as the screen (less the header, the page's padding and a phone footer when there is one), so nothing scrolls.
    <div className="flex h-[calc(100dvh-3.5rem-2.5rem-var(--footer-h,0px))] min-h-[26rem] flex-col gap-2 lg:h-[calc(100dvh-3.5rem-4rem-var(--footer-h,0px))]">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-1 text-lg font-semibold tracking-tight sm:text-xl">My Calendar</h1>
        <ShowFilter sources={sources} visible={visible} color={color} onChange={(v) => void changeVisible(v)} />
        <div className="flex items-center gap-1">
          <Button size="icon-sm" variant="outline" aria-label="Earlier" onClick={() => step(-1)}>
            <ChevronLeft />
          </Button>
          {view === "month" ? <MonthPicker month={anchor.slice(0, 7)} onPick={(m) => setAnchor(`${m}-01`)} /> : <span className="min-w-36 text-center text-sm font-semibold">{heading}</span>}
          <Button size="icon-sm" variant="outline" aria-label="Later" onClick={() => step(1)}>
            <ChevronRight />
          </Button>
        </div>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            setAnchor(today);
            setSelected(today);
          }}
        >
          Today
        </Button>
        <div className="ml-auto">
          <ChoiceControl label="View" value={view} onChange={setView} choices={CALENDAR_VIEWS.map((v) => ({ value: v, label: CALENDAR_VIEW_LABEL[v] }))} />
        </div>
      </div>
      {failed.length > 0 ? <p className="text-xs text-muted-foreground">Not shown (could not be read yet): {failed.map((s) => SOURCE_LABEL[s]).join(", ")}.</p> : null}

      {view === "month" ? (
        <div className="grid min-h-0 flex-1 gap-3 xl:grid-cols-[1fr_20rem]">
          <div className="flex min-h-0 flex-col overflow-hidden rounded-2xl border bg-card">
            <div className="grid shrink-0 grid-cols-7 border-b text-center text-[11px] font-medium text-muted-foreground sm:text-xs">
              {weekdays.map((w) => (
                <div key={w} className="py-1">
                  {WEEKDAY_SHORT[w]}
                </div>
              ))}
            </div>
            <div className="grid min-h-0 flex-1" style={{ gridTemplateRows: `repeat(${grid.length}, minmax(0, 1fr))` }}>
              {grid.map((week) => (
                <div key={week[0]} className="grid min-h-0 grid-cols-7 border-b last:border-b-0">
                  {week.map((d) => {
                    const list = days.get(d) ?? [];
                    const inMonth = d.startsWith(anchor.slice(0, 7));
                    return (
                      <button
                        key={d}
                        type="button"
                        onClick={() => pick(d)}
                        aria-pressed={d === selected}
                        aria-label={`${formatDay(d)}: ${list.length} items`}
                        className={cn("flex min-h-0 min-w-0 flex-col gap-0.5 overflow-hidden border-r p-0.5 text-left last:border-r-0 hover:bg-muted/50 sm:p-1", !inMonth && "bg-muted/30 text-muted-foreground", d === selected && "ring-2 ring-primary ring-inset")}
                      >
                        <span className={cn("flex size-5 shrink-0 items-center justify-center self-center rounded-full text-[11px] font-semibold tabular-nums sm:size-6 sm:self-start sm:text-xs", d === today && "bg-primary text-primary-foreground")}>{+d.slice(8, 10)}</span>
                        {/* Phones: a dot for each item. Wider: the first ones by name, as many as fit. */}
                        {list.length > 0 ? (
                          <span className="flex flex-wrap justify-center gap-0.5 sm:hidden" aria-hidden>
                            {list.slice(0, 6).map((i) => (
                              <span key={i.id} className="size-1.5 rounded-full" style={{ backgroundColor: color(i.source) }} />
                            ))}
                          </span>
                        ) : null}
                        <span className="hidden min-h-0 flex-1 flex-col gap-0.5 overflow-hidden sm:flex">
                          {list.slice(0, 4).map((i) => (
                            <span key={i.id} className={cn("shrink-0 truncate rounded px-1 text-[11px] leading-4", i.done && i.source !== "transactions" && i.source !== "food" && "line-through opacity-60")} style={{ backgroundColor: `${color(i.source)}22`, color: `color-mix(in oklab, ${color(i.source)} 60%, var(--foreground))` }}>
                              {i.time ? `${formatTime(i.time).replace(":00", "")} ` : ""}
                              {i.title}
                            </span>
                          ))}
                        </span>
                        {list.length > 4 ? <span className="hidden shrink-0 px-1 text-[10px] text-muted-foreground sm:block">+{list.length - 4} more</span> : null}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
          <div className="hidden min-h-0 xl:block">
            <DayList date={selected} today={today} items={days.get(selected) ?? []} color={color} className="h-full overflow-y-auto" />
          </div>
          <Sheet open={dayOpen} onOpenChange={setDayOpen}>
            <SheetContent side="bottom" className="max-h-[75dvh] overflow-y-auto rounded-t-2xl p-0 xl:hidden">
              <SheetTitle className="sr-only">{formatDay(selected)}</SheetTitle>
              <DayList date={selected} today={today} items={days.get(selected) ?? []} color={color} className="border-0" />
            </SheetContent>
          </Sheet>
        </div>
      ) : view === "week" ? (
        <div className="grid min-h-0 flex-1 gap-2 overflow-y-auto md:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 xl:overflow-hidden">
          {datesBetween(range.from, range.to).map((d) => (
            <DayList key={d} date={d} today={today} items={days.get(d) ?? []} color={color} compact className="xl:overflow-y-auto" />
          ))}
        </div>
      ) : (
        (() => {
          const dates = datesBetween(range.from, range.to).filter((d) => days.has(d));
          if (dates.length === 0) return <Empty>Nothing in the next 30 days.</Empty>;
          return (
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto">
              {dates.map((d) => (
                <DayList key={d} date={d} today={today} items={days.get(d) ?? []} color={color} />
              ))}
            </div>
          );
        })()
      )}
    </div>
  );
}

/** The "Show" dropdown: All, or any mix of the sources. The choice is saved to the account. */
function ShowFilter({ sources, visible, color, onChange }: { sources: CalendarSource[]; visible: CalendarSource[] | null; color: (s: CalendarSource) => string; onChange: (v: CalendarSource[] | null) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  const all = visible === null || visible.length === sources.length;
  const ticked = (s: CalendarSource) => visible === null || visible.includes(s);
  const label = all ? "All" : visible!.length === 0 ? "Nothing" : visible!.length === 1 ? SOURCE_LABEL[visible![0]!] : `${visible!.length} selected`;
  function toggle(s: CalendarSource) {
    const now = visible ?? sources;
    const next = now.includes(s) ? now.filter((x) => x !== s) : [...now, s];
    onChange(next.length === sources.length ? null : sources.filter((x) => next.includes(x)));
  }
  return (
    <div ref={ref} className="relative">
      <Button size="sm" variant="outline" aria-haspopup="true" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Filter /> Show: {label} <ChevronDown className="opacity-60" />
      </Button>
      {open ? (
        <div role="group" aria-label="What the calendar shows" className="absolute top-full left-0 z-40 mt-1 w-60 rounded-xl border bg-popover p-1 shadow-lg">
          <label className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-semibold hover:bg-muted">
            <input type="checkbox" checked={all} onChange={() => onChange(all ? [] : null)} className="size-4 accent-primary" />
            All
          </label>
          <div className="my-1 border-t" />
          {sources.map((s) => (
            <label key={s} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm hover:bg-muted">
              <input type="checkbox" checked={ticked(s)} onChange={() => toggle(s)} className="size-4 accent-primary" />
              <span className="size-2.5 rounded-full" style={{ backgroundColor: color(s) }} />
              {SOURCE_LABEL[s]}
            </label>
          ))}
          <p className="px-2.5 pt-1 pb-1.5 text-[11px] text-muted-foreground">Kept until you change it, on every device.</p>
        </div>
      ) : null}
    </div>
  );
}

/** The month name: tap it to choose any month (a year with ‹ › and its twelve months). */
function MonthPicker({ month, onPick }: { month: string; onPick: (month: string) => void }) {
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(+month.slice(0, 4));
  const ref = useDismiss(open, () => setOpen(false));
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setYear(+month.slice(0, 4));
          setOpen(!open);
        }}
        className="flex h-8 min-w-36 items-center justify-center gap-1 rounded-lg px-2 text-sm font-semibold hover:bg-muted"
      >
        {formatMonth(month)} <ChevronDown className="size-3.5 opacity-60" />
      </button>
      {open ? (
        <div role="dialog" aria-label="Choose a month" className="absolute top-full left-1/2 z-40 mt-1 w-64 -translate-x-1/2 rounded-xl border bg-popover p-2 shadow-lg">
          <div className="mb-2 flex items-center justify-between">
            <Button size="icon-sm" variant="ghost" aria-label="Previous year" onClick={() => setYear(year - 1)}>
              <ChevronLeft />
            </Button>
            <span className="text-sm font-semibold tabular-nums">{year}</span>
            <Button size="icon-sm" variant="ghost" aria-label="Next year" onClick={() => setYear(year + 1)}>
              <ChevronRight />
            </Button>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {MONTH_SHORT.map((m, i) => {
              const value = `${year}-${String(i + 1).padStart(2, "0")}`;
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    onPick(value);
                    setOpen(false);
                  }}
                  className={cn("h-9 rounded-lg text-sm", value === month ? "bg-primary font-semibold text-primary-foreground" : "hover:bg-muted")}
                >
                  {m}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function DayList({ date, today, items, color, compact, className }: { date: string; today: string; items: CalendarItem[]; color: (s: CalendarSource) => string; compact?: boolean; className?: string }) {
  return (
    <section className={cn("rounded-2xl border bg-card p-3", date === today && "border-primary/50", className)}>
      <h2 className="mb-2 text-sm font-semibold">{date === today ? `Today · ${formatDay(date, false)}` : formatDay(date)}</h2>
      {items.length === 0 ? <p className="text-xs text-muted-foreground">Nothing on this day.</p> : null}
      <ul className="space-y-1">
        {items.map((i) => (
          <li key={i.id}>
            <Link href={i.href} className="flex items-start gap-2 rounded-lg px-1.5 py-1 text-sm hover:bg-muted">
              <span className="mt-1.5 size-2 shrink-0 rounded-full" style={{ backgroundColor: color(i.source) }} />
              <span className="min-w-0 flex-1">
                <span className={cn("block truncate", i.done && i.source !== "transactions" && i.source !== "food" && "text-muted-foreground line-through")}>{i.title}</span>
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
              {i.done && i.source !== "transactions" && i.source !== "food" ? <Check className="mt-0.5 size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" /> : null}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
