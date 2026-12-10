"use client";

import { Archive, ChevronLeft, ChevronRight, Flame, Pencil, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ChoiceControl } from "@/components/shared/choice-control";
import { DatePicker } from "@/components/shared/date-picker";
import { ConfirmDialog } from "@/components/shared/option-dialogs";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { LabelPicker } from "@/features/life/components/label-picker";
import { Empty, Field, Stat, selectClass, textareaClass } from "@/features/life/components/fields";
import { LabelDot } from "@/features/life/components/label-list-editor";
import { WEEKDAY_SHORT, formatDay, plusDays, weekdayOf } from "@/features/life/dates";
import { defaultLabelId, labelOf } from "@/features/life/labels";
import type { LifeResult } from "@/features/life/result";
import { cn } from "@/lib/utils";
import { FREQUENCIES, FREQUENCY_LABEL, GRID_DAYS, currentStreak, gridDates, habitStats, periodKey, scheduledOn, type HabitRow, type HabitsSettings } from "../model";
import type { HabitsData } from "../server/service";

type Act = (raw: unknown) => Promise<LifeResult<{ data: HabitsData }>>;
export interface HabitActions {
  save: Act;
  status: Act;
  remove: Act;
  reorder: Act;
  count: Act;
}

export function HabitsView({ today, settings, initial, actions }: { today: string; settings: HabitsSettings; initial: HabitsData; actions: HabitActions }) {
  const [data, setData] = useState(initial);
  const [days, setDays] = useState<number>(settings.gridDays);
  const [filter, setFilter] = useState<"active" | "done" | "all">("active");
  const [editing, setEditing] = useState<HabitRow | "new" | null>(null);
  const [deleting, setDeleting] = useState<HabitRow | null>(null);
  // The last day shown; ◀ and ▶ move the grid back and forward by its width, never past today.
  const [end, setEnd] = useState(today);
  const dates = useMemo(() => gridDates(end, days), [end, days]);

  async function run(act: Act, raw: unknown, ok?: string): Promise<string | null> {
    const r = await act(raw);
    if (!r.ok) {
      toast.error(r.error);
      return r.error;
    }
    setData(r.data);
    if (ok) toast.success(ok);
    return null;
  }

  const counts = (h: HabitRow) => new Map(Object.entries(data.checks[h.id] ?? {}));
  const shown = data.habits.filter((h) => (filter === "active" ? h.status === "ACTIVE" : filter === "done" ? h.status === "COMPLETED" || (settings.showArchived && h.status === "ARCHIVED") : settings.showArchived || h.status !== "ARCHIVED"));
  const todayDue = data.habits.filter((h) => h.status === "ACTIVE" && scheduledOn(h, today));
  const todayDone = todayDue.filter((h) => (data.checks[h.id]?.[periodKey(h.frequency, today)] ?? 0) >= h.target).length;
  const bestNow = Math.max(0, ...data.habits.filter((h) => h.status === "ACTIVE").map((h) => currentStreak(h, counts(h), today)));

  return (
    <>
      <PageHeader
        title="Habits"
        actions={
          <Button onClick={() => setEditing("new")}>
            <Plus /> New habit
          </Button>
        }
      />
      {settings.showStats ? (
        <div className="mb-4 grid gap-3 sm:grid-cols-3">
          <Stat label="Done today" value={`${todayDone} / ${todayDue.length}`} />
          <Stat label="Longest streak going" value={<span className="flex items-center gap-1"><Flame className="size-5 text-orange-500" /> {bestNow}</span>} />
          <Stat label="Active habits" value={data.habits.filter((h) => h.status === "ACTIVE").length} />
        </div>
      ) : null}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <ChoiceControl label="Show habits" value={filter} onChange={setFilter} choices={[{ value: "active", label: "Active" }, { value: "done", label: "Completed" }, { value: "all", label: "All" }]} />
        <ChoiceControl label="Days shown" value={String(days)} onChange={(v) => setDays(Number(v))} choices={GRID_DAYS.map((d) => ({ value: String(d), label: `${d} days` }))} size="sm" />
        <div className="flex items-center gap-1" role="group" aria-label="Dates shown">
          <Button size="icon-sm" variant="outline" aria-label="Earlier days" onClick={() => setEnd(plusDays(end, -days))}>
            <ChevronLeft />
          </Button>
          <span className="min-w-32 text-center text-xs font-medium tabular-nums">
            {formatDay(dates[0]!, false)} – {formatDay(end, false)}
          </span>
          <Button size="icon-sm" variant="outline" aria-label="Later days" disabled={end >= today} onClick={() => setEnd(plusDays(end, days) > today ? today : plusDays(end, days))}>
            <ChevronRight />
          </Button>
        </div>
      </div>
      {shown.length === 0 ? (
        <Empty>{data.habits.length === 0 ? "No habits yet. Add one: drink water, read 20 pages, a weekly call home…" : "No habits here."}</Empty>
      ) : (
        <div className="overflow-x-auto rounded-2xl border bg-card">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b">
                <th className="sticky left-0 z-10 min-w-44 bg-card px-3 py-2 text-left font-semibold">Habit</th>
                {dates.map((d) => (
                  <th key={d} className={cn("px-0.5 py-1 text-center text-[11px] font-medium text-muted-foreground", d === today && "text-primary")}>
                    <div>{WEEKDAY_SHORT[weekdayOf(d)]!.slice(0, 2)}</div>
                    <div className="tabular-nums">{+d.slice(8, 10)}</div>
                  </th>
                ))}
                {settings.showStats ? (
                  <>
                    <th className="px-2 text-center text-xs font-medium text-muted-foreground" title="Current streak">🔥</th>
                    <th className="px-2 text-center text-xs font-medium text-muted-foreground">Best</th>
                    <th className="px-2 text-center text-xs font-medium text-muted-foreground">Rate</th>
                  </>
                ) : null}
                <th />
              </tr>
            </thead>
            <tbody>
              {shown.map((h) => {
                const c = counts(h);
                const stats = habitStats(h, c, today);
                const cat = labelOf(settings.categories, h.categoryId);
                return (
                  <tr key={h.id} className="border-b last:border-b-0">
                    <th scope="row" className="sticky left-0 z-10 bg-card px-3 py-1.5 text-left font-normal">
                      <p className="flex items-center gap-1.5 font-medium">
                        {cat ? <LabelDot color={cat.color} /> : null}
                        <span className="truncate">{h.name}</span>
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {FREQUENCY_LABEL[h.frequency]}
                        {h.frequency === "CUSTOM" ? ` (${h.weekdays.map((w) => WEEKDAY_SHORT[w]).join(", ")})` : ""}
                        {h.target > 1 ? ` · ${h.target}×` : ""}
                      </p>
                    </th>
                    {dates.map((d) => {
                      const on = scheduledOn(h, d) && h.status === "ACTIVE";
                      const key = periodKey(h.frequency, d);
                      const n = c.get(key) ?? 0;
                      const full = n >= h.target;
                      const periodic = h.frequency === "WEEKLY" || h.frequency === "MONTHLY" || h.frequency === "YEARLY";
                      return (
                        <td key={d} className="px-0.5 py-1 text-center">
                          {on ? (
                            <button
                              type="button"
                              aria-label={`${h.name} on ${formatDay(d)}: ${n} of ${h.target}`}
                              aria-pressed={full}
                              disabled={d > today}
                              onClick={() => void run(actions.count, { habitId: h.id, date: d, count: h.target === 1 ? (full ? 0 : 1) : n >= h.target ? 0 : n + 1 })}
                              className={cn("mx-auto flex size-7 items-center justify-center rounded-md border text-[11px] font-semibold tabular-nums transition-colors disabled:cursor-not-allowed disabled:opacity-30", full ? "border-transparent text-white" : n > 0 ? "border-dashed" : "hover:bg-muted", d === today && !full && "border-primary")}
                              style={full ? { backgroundColor: settings.doneColor, opacity: periodic && n > 0 ? 0.9 : 1 } : n > 0 ? { borderColor: settings.doneColor } : undefined}
                            >
                              {full ? "✓" : n > 0 ? n : ""}
                            </button>
                          ) : (
                            <span aria-hidden className="mx-auto block size-1.5 rounded-full bg-muted-foreground/20" />
                          )}
                        </td>
                      );
                    })}
                    {settings.showStats ? (
                      <>
                        <td className="px-2 text-center font-semibold tabular-nums">{currentStreak(h, c, today)}</td>
                        <td className="px-2 text-center tabular-nums text-muted-foreground">{stats.best}</td>
                        <td className="px-2 text-center tabular-nums text-muted-foreground">{stats.rate}%</td>
                      </>
                    ) : null}
                    <td className="px-1 whitespace-nowrap">
                      <Button size="icon-sm" variant="ghost" aria-label={`Edit ${h.name}`} onClick={() => setEditing(h)}>
                        <Pencil />
                      </Button>
                      <Button size="icon-sm" variant="ghost" aria-label={h.status === "ACTIVE" ? `Mark ${h.name} completed` : `Make ${h.name} active again`} title={h.status === "ACTIVE" ? "Completed / archive" : "Make active"} onClick={() => void run(actions.status, { habitId: h.id, status: h.status === "ACTIVE" ? "COMPLETED" : "ACTIVE" })}>
                        <Archive />
                      </Button>
                      <Button size="icon-sm" variant="ghost" aria-label={`Delete ${h.name}`} onClick={() => setDeleting(h)}>
                        <Trash2 />
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {editing ? (
        <HabitDialog key={editing === "new" ? "new" : editing.id} habit={editing === "new" ? null : editing} today={today} settings={settings} onClose={() => setEditing(null)} onSave={async (habit) => {
          const err = await run(actions.save, { habitId: editing === "new" ? null : editing.id, habit }, "Habit saved.");
          if (!err) setEditing(null);
          return err;
        }} />
      ) : null}
      <ConfirmDialog open={deleting !== null} onOpenChange={(o) => !o && setDeleting(null)} title={`Delete ${deleting?.name ?? "habit"}?`} description="The habit, its ticks and its reminder are removed." confirmLabel="Delete" onConfirm={() => run(actions.remove, { habitId: deleting!.id }, "Habit deleted.")} />
    </>
  );
}

function HabitDialog({ habit, today, settings, onClose, onSave }: { habit: HabitRow | null; today: string; settings: HabitsSettings; onClose: () => void; onSave: (h: unknown) => Promise<string | null> }) {
  const [name, setName] = useState(habit?.name ?? "");
  const [categoryId, setCategoryId] = useState(habit ? (habit.categoryId ?? "") : defaultLabelId(settings.categories));
  const [description, setDescription] = useState(habit?.description ?? "");
  const [startDate, setStartDate] = useState(habit?.startDate ?? today);
  const [endDate, setEndDate] = useState(habit?.endDate ?? "");
  const [frequency, setFrequency] = useState(habit?.frequency ?? "DAILY");
  const [weekdays, setWeekdays] = useState<number[]>(habit?.weekdays ?? [1, 2, 3, 4, 5]);
  const [target, setTarget] = useState(String(habit?.target ?? 1));
  const [reminderTime, setReminderTime] = useState(habit?.reminderTime ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            const err = await onSave({ name, categoryId: categoryId || null, description: description || null, startDate, endDate: endDate || null, frequency, weekdays, target: Number(target) || 1, reminderTime: reminderTime || null });
            setBusy(false);
            setError(err);
          }}
        >
          <DialogHeader>
            <DialogTitle>{habit ? "Edit habit" : "New habit"}</DialogTitle>
            <DialogDescription>How often, and how many times each time.</DialogDescription>
          </DialogHeader>
          <Field label="Habit">
            <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Read 20 pages" className="text-base sm:text-sm" />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="How often">
              <select value={frequency} onChange={(e) => setFrequency(e.target.value as typeof frequency)} className={selectClass}>
                {FREQUENCIES.map((f) => (
                  <option key={f} value={f}>
                    {FREQUENCY_LABEL[f]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Times each time">
              <Input inputMode="numeric" value={target} onChange={(e) => setTarget(e.target.value)} className="text-base sm:text-sm" />
            </Field>
          </div>
          {frequency === "CUSTOM" ? (
            <div className="flex flex-wrap gap-1" role="group" aria-label="Weekdays">
              {WEEKDAY_SHORT.map((w, i) => (
                <button key={w} type="button" aria-pressed={weekdays.includes(i)} onClick={() => setWeekdays(weekdays.includes(i) ? weekdays.filter((x) => x !== i) : [...weekdays, i])} className={cn("h-8 rounded-lg border px-2.5 text-sm font-medium", weekdays.includes(i) ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}>
                  {w}
                </button>
              ))}
            </div>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Starts">
              <DatePicker value={startDate} onChange={setStartDate} ariaLabel="Start date" />
            </Field>
            <Field label="Ends (optional)">
              <DatePicker value={endDate} onChange={setEndDate} ariaLabel="End date" clearable />
            </Field>
            <Field label="Category">
              <LabelPicker label="Category" list={settings.categories} value={categoryId} onChange={setCategoryId} />
            </Field>
            <Field label="Daily reminder (optional)">
              <Input type="time" value={reminderTime} onChange={(e) => setReminderTime(e.target.value)} className="text-base sm:text-sm" />
            </Field>
          </div>
          <Field label="Description">
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} className={textareaClass} />
          </Field>
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button type="submit" disabled={busy}>
              {habit ? "Save changes" : "Add habit"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
