"use client";

import { Bell, CalendarX2, ChevronLeft, ChevronRight, EllipsisVertical, Pencil, Plus, Repeat as RepeatIcon, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/option-dialogs";
import { PageHeader } from "@/components/shared/page-header";
import { SearchSelect } from "@/components/shared/search-select";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { monthGrid, rangeOf } from "@/features/calendar/model";
import { WEEKDAY_SHORT, datesBetween, formatDay, formatMonth, formatTime, plusDays } from "@/features/life/dates";
import type { LifeResult } from "@/features/life/result";
import { shiftMonth } from "@/lib/date-range";
import { cn } from "@/lib/utils";
import { IMPORTANCES, IMPORTANCE_COLOR, IMPORTANCE_LABEL, KIND_LABEL, REPEAT_LABEL, SCHEDULE_VIEWS, SCHEDULE_VIEW_LABEL, eventsOn, remindLabel, timeText, type ScheduleEvent, type ScheduleView as View } from "../model";
import { ScheduleDialog } from "./schedule-dialog";

type Act = (raw: unknown) => Promise<LifeResult<{ events: ScheduleEvent[] }>>;
export interface ScheduleActions {
  save: Act;
  remove: Act;
  skipDay: Act;
}

type Editing = { event: ScheduleEvent | null; date: string; time: string | null };

/**
 * My Schedule: a monthly calendar (weekly or daily with the dropdown) with every entry drawn on its days. Pressing a day lists its
 * entries beside the calendar (below it on a phone), where they are added, changed, skipped for one day or deleted.
 */
export function ScheduleView({ today, start, weekStartsMonday, initial, actions }: { today: string; start: string; weekStartsMonday: boolean; initial: ScheduleEvent[]; actions: ScheduleActions }) {
  const [events, setEvents] = useState(initial);
  const [view, setView] = useState<View>("month");
  /** The day chosen; the month, week or day shown is the one holding it. */
  const [selected, setSelected] = useState(start);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [deleting, setDeleting] = useState<ScheduleEvent | null>(null);

  async function run(act: Act, raw: unknown, ok: string): Promise<string | null> {
    const r = await act(raw).catch(() => ({ ok: false as const, error: "Could not reach the server. Check your connection and try again." }));
    if (!r.ok) return r.error;
    setEvents(r.events);
    toast.success(ok);
    return null;
  }

  const month = selected.slice(0, 7);
  const week = rangeOf("week", selected, weekStartsMonday);
  const step = (dir: -1 | 1) => setSelected(view === "month" ? `${shiftMonth(month, dir)}-01` : plusDays(selected, dir * (view === "week" ? 7 : 1)));
  const heading = view === "month" ? formatMonth(month) : view === "week" ? `${formatDay(week.from, false)} – ${formatDay(week.to)}` : formatDay(selected);
  const add = (date: string, time: string | null = null) => setEditing({ event: null, date, time });

  const panel = (
    <DayPanel
      date={selected}
      today={today}
      events={eventsOn(events, selected)}
      onAdd={() => add(selected)}
      onEdit={(event) => setEditing({ event, date: selected, time: null })}
      onDelete={setDeleting}
      onSkip={(event) => void run(actions.skipDay, { eventId: event.id, date: selected }, `Left out on ${formatDay(selected, false)}.`).then((error) => error && toast.error(error))}
    />
  );

  return (
    <>
      <PageHeader
        title="My Schedule"
        actions={
          <Button onClick={() => add(selected)}>
            <Plus /> Add
          </Button>
        }
      />
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button size="icon-sm" variant="outline" aria-label="Earlier" onClick={() => step(-1)}>
            <ChevronLeft />
          </Button>
          <h2 className="min-w-32 text-center text-sm font-semibold" aria-live="polite">{heading}</h2>
          <Button size="icon-sm" variant="outline" aria-label="Later" onClick={() => step(1)}>
            <ChevronRight />
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setSelected(today)}>
            Today
          </Button>
          <SearchSelect value={view} onChange={(e) => setView(e.target.value as View)} aria-label="Calendar view" className="ml-auto h-9 w-32 rounded-lg border border-input bg-background px-2 text-sm">
            {SCHEDULE_VIEWS.map((v) => (
              <option key={v} value={v}>
                {SCHEDULE_VIEW_LABEL[v]}
              </option>
            ))}
          </SearchSelect>
        </div>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Colours">
          {IMPORTANCES.map((i) => (
            <li key={i} className="flex items-center gap-1.5">
              <span className="size-2 rounded-full" style={{ backgroundColor: IMPORTANCE_COLOR[i] }} aria-hidden /> {IMPORTANCE_LABEL[i]}
            </li>
          ))}
        </ul>

        <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,1fr)_22rem]">
          {view === "month" ? (
            <MonthGrid month={month} today={today} selected={selected} events={events} monday={weekStartsMonday} onPick={setSelected} onAdd={add} />
          ) : view === "week" ? (
            <WeekColumns dates={datesBetween(week.from, week.to)} today={today} selected={selected} events={events} onPick={setSelected} />
          ) : (
            <DayHours events={eventsOn(events, selected)} onAdd={(time) => add(selected, time)} onOpen={(event) => setEditing({ event, date: selected, time: null })} />
          )}
          <div className="xl:sticky xl:top-20">{panel}</div>
        </div>
      </div>

      {editing ? (
        <ScheduleDialog
          event={editing.event}
          date={editing.date}
          time={editing.time}
          onClose={() => setEditing(null)}
          onSave={async (event) => {
            const error = await run(actions.save, { eventId: editing.event?.id ?? null, event }, editing.event ? "Changes saved." : "Added to your schedule.");
            if (!error) {
              // A new entry (or a moved one) is shown on its day.
              if (!editing.event || editing.event.date !== event.date) setSelected(event.date);
              setEditing(null);
            }
            return error;
          }}
        />
      ) : null}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete ${deleting?.title ?? "this entry"}?`}
        description={deleting && deleting.repeat !== "NONE" ? "It is removed from every day it repeats on, with its reminder. To leave out one day only, use Skip this day." : "It is removed from your schedule, with its reminder."}
        confirmLabel="Delete"
        onConfirm={() => run(actions.remove, { eventId: deleting!.id }, "Deleted.")}
      />
    </>
  );
}

function Chip({ event }: { event: ScheduleEvent }) {
  const color = IMPORTANCE_COLOR[event.importance];
  return (
    <span className="block truncate rounded border-l-2 px-1 text-[11px] leading-[1.15rem] text-foreground" style={{ borderColor: color, backgroundColor: `${color}22` }}>
      {event.startTime ? <span className="text-muted-foreground">{formatTime(event.startTime).replace(":00", "")} </span> : null}
      {event.title}
    </span>
  );
}

function MonthGrid({ month, today, selected, events, monday, onPick, onAdd }: { month: string; today: string; selected: string; events: ScheduleEvent[]; monday: boolean; onPick: (d: string) => void; onAdd: (d: string) => void }) {
  const weekdays = monday ? [1, 2, 3, 4, 5, 6, 0] : [0, 1, 2, 3, 4, 5, 6];
  return (
    <div className="overflow-hidden rounded-2xl border bg-card">
      <div className="grid grid-cols-7 border-b text-center text-xs font-medium text-muted-foreground">
        {weekdays.map((w) => (
          <div key={w} className="py-1.5">{WEEKDAY_SHORT[w]}</div>
        ))}
      </div>
      {/* Every entry of a day is drawn: a busy week grows taller. */}
      <div className="grid grid-cols-7">
        {monthGrid(month, monday).flat().map((d) => {
          const list = eventsOn(events, d);
          return (
            <button
              key={d}
              type="button"
              onClick={() => onPick(d)}
              onDoubleClick={() => onAdd(d)}
              aria-pressed={d === selected}
              aria-label={`${formatDay(d)}: ${list.length === 0 ? "nothing" : list.map((e) => `${e.title}, ${timeText(e)}`).join("; ")}`}
              className={cn("flex min-h-14 min-w-0 flex-col gap-0.5 border-r border-b p-1 text-left outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:min-h-24 [&:nth-child(7n)]:border-r-0", !d.startsWith(month) && "bg-muted/30 text-muted-foreground", d === selected && "ring-2 ring-primary ring-inset")}
            >
              <span className={cn("flex size-6 shrink-0 items-center justify-center self-center rounded-full text-xs font-semibold tabular-nums sm:self-start", d === today && "bg-primary text-primary-foreground")}>{+d.slice(8, 10)}</span>
              {/* Phones: a dot for each entry; the names are in the list below. */}
              <span className="flex flex-wrap justify-center gap-0.5 sm:hidden" aria-hidden>
                {list.map((e) => (
                  <span key={e.id} className="size-1.5 rounded-full" style={{ backgroundColor: IMPORTANCE_COLOR[e.importance] }} />
                ))}
              </span>
              <span className="hidden flex-col gap-0.5 sm:flex">
                {list.map((e) => (
                  <Chip key={e.id} event={e} />
                ))}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function WeekColumns({ dates, today, selected, events, onPick }: { dates: string[]; today: string; selected: string; events: ScheduleEvent[]; onPick: (d: string) => void }) {
  return (
    <div className="grid gap-2 md:grid-cols-7">
      {dates.map((d) => {
        const list = eventsOn(events, d);
        return (
          <button key={d} type="button" onClick={() => onPick(d)} aria-pressed={d === selected} className={cn("flex min-w-0 flex-col gap-1 rounded-xl border bg-card p-2 text-left outline-none hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/50 md:min-h-72", d === selected && "border-primary ring-2 ring-primary/30")}>
            <span className={cn("text-xs font-semibold", d === today && "text-primary")}>{formatDay(d, false)}</span>
            {list.length === 0 ? <span className="text-xs text-muted-foreground">Nothing</span> : list.map((e) => <Chip key={e.id} event={e} />)}
          </button>
        );
      })}
    </div>
  );
}

/** One day by the hour. Pressing an hour adds an entry at that time. */
function DayHours({ events, onAdd, onOpen }: { events: ScheduleEvent[]; onAdd: (time: string | null) => void; onOpen: (e: ScheduleEvent) => void }) {
  const timed = events.filter((e) => e.startTime);
  const hourOf = (e: ScheduleEvent) => +e.startTime!.slice(0, 2);
  const first = Math.min(6, ...timed.map(hourOf));
  const last = Math.max(22, ...timed.map(hourOf));
  const row = (label: string, list: ScheduleEvent[], time: string | null) => (
    <li key={label} className="flex min-h-11 items-stretch">
      <button type="button" onClick={() => onAdd(time)} aria-label={`Add at ${label}`} className="w-20 shrink-0 border-r px-2 py-1.5 text-right text-xs text-muted-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
        {label}
      </button>
      <div className="min-w-0 flex-1 space-y-1 p-1">
        {list.map((e) => (
          <button key={e.id} type="button" onClick={() => onOpen(e)} className="block w-full rounded-lg border-l-4 px-2 py-1 text-left text-sm outline-none hover:brightness-95 focus-visible:ring-2 focus-visible:ring-ring" style={{ borderColor: IMPORTANCE_COLOR[e.importance], backgroundColor: `${IMPORTANCE_COLOR[e.importance]}1a` }}>
            <span className="block truncate font-medium">{e.title}</span>
            <span className="block text-xs text-muted-foreground">{timeText(e)}</span>
          </button>
        ))}
      </div>
    </li>
  );
  return (
    <ul className="divide-y overflow-hidden rounded-2xl border bg-card" aria-label="The day by the hour">
      {row("All day", events.filter((e) => !e.startTime), null)}
      {Array.from({ length: last - first + 1 }, (_, i) => first + i).map((h) => {
        const time = `${String(h).padStart(2, "0")}:00`;
        return row(formatTime(time), timed.filter((e) => hourOf(e) === h), time);
      })}
    </ul>
  );
}

function DayPanel({ date, today, events, onAdd, onEdit, onDelete, onSkip }: { date: string; today: string; events: ScheduleEvent[]; onAdd: () => void; onEdit: (e: ScheduleEvent) => void; onDelete: (e: ScheduleEvent) => void; onSkip: (e: ScheduleEvent) => void }) {
  return (
    <section className="rounded-2xl border bg-card" aria-label={`Schedule of ${formatDay(date)}`}>
      <header className="flex items-center justify-between gap-2 border-b px-3 py-2">
        <div>
          <h2 className="text-sm font-semibold">{date === today ? `Today · ${formatDay(date, false)}` : formatDay(date)}</h2>
          <p className="text-xs text-muted-foreground">{events.length === 0 ? "Nothing planned" : `${events.length} planned`}</p>
        </div>
        <Button size="sm" variant="outline" onClick={onAdd}>
          <Plus /> Add
        </Button>
      </header>
      {events.length === 0 ? <p className="p-6 text-center text-sm text-muted-foreground">Nothing on this day. Press Add to plan something.</p> : null}
      <ul className="divide-y">
        {events.map((e) => (
          <li key={e.id} className="flex items-start gap-2.5 px-3 py-2.5">
            <span className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ backgroundColor: IMPORTANCE_COLOR[e.importance] }} aria-hidden />
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-medium break-words">{e.title}</p>
              <p className="text-xs text-muted-foreground">
                {timeText(e)} · {KIND_LABEL[e.kind]} · {IMPORTANCE_LABEL[e.importance]}
              </p>
              {e.repeat !== "NONE" ? (
                <p className="flex items-center gap-1 text-xs text-muted-foreground">
                  <RepeatIcon className="size-3 shrink-0" aria-hidden />
                  {e.repeat === "CUSTOM" ? e.repeatWeekdays.map((w) => WEEKDAY_SHORT[w]).join(", ") : REPEAT_LABEL[e.repeat]}
                  {e.exceptWeekdays.length ? `, not ${e.exceptWeekdays.map((w) => WEEKDAY_SHORT[w]).join(", ")}` : ""}
                  {e.repeatUntil ? `, until ${formatDay(e.repeatUntil)}` : ""}
                </p>
              ) : null}
              {e.remindMinutes !== null ? (
                <p className="flex items-center gap-1 text-xs text-muted-foreground">
                  <Bell className="size-3 shrink-0" aria-hidden /> {remindLabel(e.remindMinutes)}
                </p>
              ) : null}
              {e.notes ? <p className="mt-1 text-sm break-words whitespace-pre-wrap">{e.notes}</p> : null}
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button size="icon-sm" variant="ghost" aria-label={`More for ${e.title}`} />}>
                <EllipsisVertical />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                <DropdownMenuItem onClick={() => onEdit(e)}>
                  <Pencil /> Edit
                </DropdownMenuItem>
                {e.repeat !== "NONE" ? (
                  <DropdownMenuItem onClick={() => onSkip(e)}>
                    <CalendarX2 /> Skip this day
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuItem variant="destructive" onClick={() => onDelete(e)}>
                  <Trash2 /> Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </li>
        ))}
      </ul>
    </section>
  );
}
