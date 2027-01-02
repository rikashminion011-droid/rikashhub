"use client";

import { SearchSelect } from "@/components/shared/search-select";
import { AlertTriangle, Bell, CalendarPlus, Check, ListTodo, MapPin, Plus, SkipForward, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ChoiceControl } from "@/components/shared/choice-control";
import { DatePicker } from "@/components/shared/date-picker";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DayNav } from "@/features/life/components/day-nav";
import { Field, selectClass, textareaClass } from "@/features/life/components/fields";
import { StartFocusButton } from "@/features/focus/components/start-focus-button";
import { LabelPicker } from "@/features/life/components/label-picker";
import { formatTime, minutesOf, timeOfMinutes } from "@/features/life/dates";
import { defaultLabelId, labelOf } from "@/features/life/labels";
import type { LifeResult } from "@/features/life/result";
import { istTimeOf } from "@/features/quick-pay/datetime";
import { PRIORITIES, PRIORITY_LABEL } from "@/features/todo/model";
import { cn } from "@/lib/utils";
import { clashes, dayProgress, lanes, type Activity, type ActivityStatus, type PlannerSettings } from "../model";
import type { PlannerDay } from "../server/day";

type Act = (raw: unknown) => Promise<LifeResult<{ day: PlannerDay }>>;
export interface PlannerActions {
  day: Act;
  save: Act;
  status: Act;
  remove: Act;
  move: Act;
  plan: Act;
  taskDone: (raw: unknown) => Promise<LifeResult>;
}

const REMIND_CHOICES = [null, 0, 5, 10, 15, 30, 60, 120] as const;
const remindLabel = (m: number | null) => (m === null ? "Automatic" : m === 0 ? "At the start" : m < 60 ? `${m} min before` : `${m / 60} hr before`);

export function PlannerView({ today, nowTime, settings, initialDate, initial, actions }: { today: string; nowTime: string; settings: PlannerSettings; initialDate: string; initial: PlannerDay; actions: PlannerActions }) {
  const [date, setDate] = useState(initialDate);
  const [day, setDay] = useState(initial);
  const [editing, setEditing] = useState<Activity | { startTime: string | null } | null>(null);
  const [now, setNow] = useState(nowTime);
  const loaded = useRef(initialDate);

  useEffect(() => {
    if (loaded.current === date) return;
    loaded.current = date;
    void actions.day({ date }).then((r) => (r.ok ? setDay(r.day) : toast.error(r.error)));
  }, [date, actions]);
  useEffect(() => {
    const t = setInterval(() => setNow(istTimeOf(new Date())), 60_000);
    return () => clearInterval(t);
  }, []);

  async function run(act: Act, raw: object, ok?: string): Promise<string | null> {
    const r = await act({ ...raw, day: date });
    if (!r.ok) {
      toast.error(r.error);
      return r.error;
    }
    setDay(r.day);
    if (ok) toast.success(ok);
    return null;
  }

  const start = minutesOf(settings.dayStart);
  const end = minutesOf(settings.dayEnd);
  const slot = settings.slotMinutes;
  const pxPerMin = slot === 30 ? 1.4 : 1;
  const slots: number[] = [];
  for (let m = Math.floor(start / slot) * slot; m < end; m += slot) slots.push(m);
  const timed = day.activities.filter((a) => a.startTime);
  const unscheduled = day.activities.filter((a) => !a.startTime);
  const clash = clashes(day.activities);
  const lane = lanes(timed);
  const progress = dayProgress(day.activities);
  const top = (t: string) => (minutesOf(t) - slots[0]!) * pxPerMin;

  const drop = (e: React.DragEvent, startTime: string | null) => {
    e.preventDefault();
    const id = e.dataTransfer.getData("text/activity");
    if (id) void run(actions.move, { activityId: id, date, startTime });
  };

  return (
    <>
      <PageHeader
        title="Daily Planner"
        actions={
          <Button onClick={() => setEditing({ startTime: null })}>
            <Plus /> New activity
          </Button>
        }
      />
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <DayNav date={date} onChange={setDate} today={today} />
        {progress.total > 0 ? (
          <div className="flex items-center gap-2 text-sm">
            <div className="h-2 w-28 overflow-hidden rounded-full bg-muted">
              <div className="h-full bg-primary" style={{ width: `${progress.percent}%` }} />
            </div>
            <span className="tabular-nums text-muted-foreground">
              {progress.done}/{progress.total} done
            </span>
          </div>
        ) : null}
        {clash.size > 0 ? (
          <span className="flex items-center gap-1 text-sm text-amber-700 dark:text-amber-400">
            <AlertTriangle className="size-4" /> {clash.size} activities overlap
          </span>
        ) : null}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
        {/* Timeline */}
        <div className="relative overflow-hidden rounded-2xl border bg-card">
          <div className="relative" style={{ height: slots.length * slot * pxPerMin }}>
            {slots.map((m) => (
              <div
                key={m}
                role="button"
                tabIndex={0}
                aria-label={`Add an activity at ${formatTime(timeOfMinutes(m))}`}
                onClick={() => setEditing({ startTime: timeOfMinutes(m) })}
                onKeyDown={(e) => e.key === "Enter" && setEditing({ startTime: timeOfMinutes(m) })}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => drop(e, timeOfMinutes(m))}
                className="absolute inset-x-0 flex cursor-pointer border-t border-dashed border-border/70 hover:bg-primary/5"
                style={{ top: (m - slots[0]!) * pxPerMin, height: slot * pxPerMin }}
              >
                <span className="w-16 shrink-0 px-2 pt-0.5 text-[11px] text-muted-foreground tabular-nums">{m % 60 === 0 ? formatTime(timeOfMinutes(m)) : ""}</span>
              </div>
            ))}
            {date === today && minutesOf(now) >= slots[0]! && minutesOf(now) <= end ? (
              <div aria-hidden className="pointer-events-none absolute right-0 left-14 z-20 h-0.5 bg-red-500" style={{ top: top(now) }}>
                <span className="absolute -top-1 -left-1 size-2.5 rounded-full bg-red-500" />
              </div>
            ) : null}
            {timed.map((a) => {
              const cat = labelOf(settings.categories, a.categoryId);
              const l = lane.get(a.id) ?? { lane: 0, of: 1 };
              const h = Math.max(22, (minutesOf(a.endTime!) - minutesOf(a.startTime!)) * pxPerMin - 2);
              return (
                <div
                  key={a.id}
                  draggable
                  onDragStart={(e) => e.dataTransfer.setData("text/activity", a.id)}
                  onClick={() => setEditing(a)}
                  className={cn("absolute z-10 cursor-grab overflow-hidden rounded-lg border-l-4 px-2 py-1 text-xs shadow-sm active:cursor-grabbing", a.status === "DONE" && "opacity-60", a.status === "SKIPPED" && "opacity-40 line-through", clash.has(a.id) && "ring-2 ring-amber-500")}
                  style={{ top: top(a.startTime!) + 1, height: h, left: `calc(4rem + (100% - 4.5rem) * ${l.lane / l.of})`, width: `calc((100% - 4.5rem) / ${l.of} - 4px)`, borderLeftColor: cat?.color ?? "#7c3aed", backgroundColor: `${cat?.color ?? "#7c3aed"}22` }}
                >
                  <div className="flex items-start gap-1">
                    <button type="button" aria-label={a.status === "DONE" ? `Mark ${a.title} as planned` : `Mark ${a.title} done`} onClick={(e) => { e.stopPropagation(); void run(actions.status, { activityId: a.id, status: a.status === "DONE" ? "PLANNED" : "DONE" }); }} className={cn("mt-0.5 flex size-3.5 shrink-0 items-center justify-center rounded border border-current", a.status === "DONE" && "bg-primary text-primary-foreground")}>
                      {a.status === "DONE" ? <Check className="size-3" /> : null}
                    </button>
                    <p className="min-w-0 flex-1 truncate font-semibold">{a.title}</p>
                    {a.status === "PLANNED" ? <StartFocusButton target={{ title: a.title, sourceType: "planner", sourceId: a.id }} className="-mt-0.5 -mr-1 size-5" /> : null}
                  </div>
                  {h > 34 ? (
                    <p className="truncate text-muted-foreground">
                      {formatTime(a.startTime!)} – {formatTime(a.endTime!)}
                      {a.location ? ` · ${a.location}` : ""}
                      {a.remindBefore !== null ? " · 🔔" : ""}
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>

        {/* Beside the timeline */}
        <aside className="space-y-4">
          <section onDragOver={(e) => e.preventDefault()} onDrop={(e) => drop(e, null)} className="rounded-2xl border bg-card p-3">
            <h2 className="mb-2 text-sm font-semibold">Unscheduled</h2>
            {unscheduled.length === 0 ? <p className="text-xs text-muted-foreground">Drag an activity here to take it off the timeline.</p> : null}
            <ul className="space-y-1.5">
              {unscheduled.map((a) => (
                <li key={a.id} draggable onDragStart={(e) => e.dataTransfer.setData("text/activity", a.id)} className="flex cursor-grab items-center gap-2 rounded-lg border px-2 py-1.5 text-sm">
                  <input type="checkbox" aria-label={`${a.title} done`} checked={a.status === "DONE"} onChange={(e) => void run(actions.status, { activityId: a.id, status: e.target.checked ? "DONE" : "PLANNED" })} className="size-4 accent-[var(--primary)]" />
                  <button type="button" onClick={() => setEditing(a)} className={cn("min-w-0 flex-1 truncate text-left", a.status === "DONE" && "line-through text-muted-foreground")}>
                    {a.title}
                  </button>
                  {a.status === "PLANNED" ? <StartFocusButton target={{ title: a.title, sourceType: "planner", sourceId: a.id }} /> : null}
                </li>
              ))}
            </ul>
          </section>
          {settings.showTodos ? (
            <section className="rounded-2xl border bg-card p-3">
              <h2 className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
                <ListTodo className="size-4" /> To-Do for this day
              </h2>
              {day.tasks.length === 0 ? <p className="text-xs text-muted-foreground">No tasks on this day.</p> : null}
              <ul className="space-y-1.5">
                {day.tasks.map((t) => {
                  const planned = day.activities.some((a) => a.todoTaskId === t.id);
                  return (
                    <li key={t.id} className="flex items-center gap-2 text-sm">
                      <input type="checkbox" aria-label={`${t.title} done`} checked={t.done} onChange={async (e) => {
                        const r = await actions.taskDone({ taskId: t.id, done: e.target.checked, range: { from: date, to: date } });
                        if (!r.ok) return void toast.error(r.error);
                        void actions.day({ date }).then((x) => x.ok && setDay(x.day));
                      }} className="size-4" />
                      <span className={cn("min-w-0 flex-1 truncate", t.done && "line-through text-muted-foreground")}>{t.title}</span>
                      {!t.done ? <StartFocusButton target={{ title: t.title, sourceType: "todo", sourceId: t.id }} /> : null}
                      {!planned ? (
                        <Button size="icon-sm" variant="ghost" aria-label={`Put ${t.title} on the timeline`} title="Put on the planner" onClick={() => void run(actions.plan, { taskId: t.id }, "Added to the planner.")}>
                          <CalendarPlus />
                        </Button>
                      ) : (
                        <span className="text-[11px] text-muted-foreground">planned</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
          {settings.showReminders ? (
            <section className="rounded-2xl border bg-card p-3">
              <h2 className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
                <Bell className="size-4" /> Reminders
              </h2>
              {day.reminders.length === 0 ? <p className="text-xs text-muted-foreground">No reminders on this day.</p> : null}
              <ul className="space-y-1 text-sm">
                {day.reminders.map((r) => (
                  <li key={r.id} className={cn("flex gap-2", r.status === "COMPLETED" && "text-muted-foreground line-through")}>
                    <span className="w-16 shrink-0 tabular-nums text-muted-foreground">{formatTime(istTimeOf(new Date(r.snoozedUntil ?? r.dueAt)))}</span>
                    <span className="min-w-0 truncate">{r.title}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </aside>
      </div>

      {editing ? (
        <ActivityDialog
          key={"id" in editing ? editing.id : `new-${editing.startTime}`}
          activity={"id" in editing ? editing : null}
          startTime={"id" in editing ? null : editing.startTime}
          date={date}
          settings={settings}
          onClose={() => setEditing(null)}
          onSave={async (activity) => {
            const err = await run(actions.save, { activityId: "id" in editing ? editing.id : null, activity }, "Saved.");
            if (!err) setEditing(null);
            return err;
          }}
          onStatus={"id" in editing ? async (status) => {
            const err = await run(actions.status, { activityId: editing.id, status });
            if (!err) setEditing(null);
          } : undefined}
          onDelete={"id" in editing ? async () => {
            const err = await run(actions.remove, { activityId: editing.id }, "Activity deleted.");
            if (!err) setEditing(null);
          } : undefined}
        />
      ) : null}
    </>
  );
}

function ActivityDialog({ activity, startTime, date: defaultDate, settings, onClose, onSave, onStatus, onDelete }: { activity: Activity | null; startTime: string | null; date: string; settings: PlannerSettings; onClose: () => void; onSave: (a: unknown) => Promise<string | null>; onStatus?: (s: ActivityStatus) => void; onDelete?: () => void }) {
  const [title, setTitle] = useState(activity?.title ?? "");
  const [categoryId, setCategoryId] = useState(activity ? (activity.categoryId ?? "") : defaultLabelId(settings.categories));
  const [date, setDate] = useState(activity?.date ?? defaultDate);
  const [scheduled, setScheduled] = useState(activity ? activity.startTime !== null : startTime !== null);
  const [from, setFrom] = useState(activity?.startTime ?? startTime ?? "09:00");
  const [to, setTo] = useState(activity?.endTime ?? timeOfMinutes(Math.min(minutesOf(startTime ?? "09:00") + 60, 1439)));
  const [priority, setPriority] = useState(activity?.priority ?? "MEDIUM");
  const [location, setLocation] = useState(activity?.location ?? "");
  const [description, setDescription] = useState(activity?.description ?? "");
  const [notes, setNotes] = useState(activity?.notes ?? "");
  const [remind, setRemind] = useState<number | null>(activity ? activity.remindBefore : settings.defaultRemind);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            const err = await onSave({ title, categoryId: categoryId || null, date, startTime: scheduled ? from : null, endTime: scheduled ? to : null, priority, location: location || null, description: description || null, notes: notes || null, remindBefore: scheduled ? remind : null });
            setBusy(false);
            setError(err);
          }}
        >
          <DialogHeader>
            <DialogTitle>{activity ? "Edit activity" : "New activity"}</DialogTitle>
            <DialogDescription>{activity?.todoTaskId ? "Made from a To-Do task: ticking one ticks the other." : "Plan it at a time, or leave it unscheduled."}</DialogDescription>
          </DialogHeader>
          <Field label="Activity">
            <Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} className="text-base sm:text-sm" />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Date">
              <DatePicker value={date} onChange={setDate} ariaLabel="Date" />
            </Field>
            <Field label="Category">
              <LabelPicker label="Category" list={settings.categories} value={categoryId} onChange={setCategoryId} />
            </Field>
          </div>
          <ChoiceControl label="When" value={scheduled ? "at" : "any"} onChange={(v) => setScheduled(v === "at")} choices={[{ value: "at", label: "At a time" }, { value: "any", label: "Unscheduled" }]} />
          {scheduled ? (
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Start">
                <Input type="time" value={from} onChange={(e) => setFrom(e.target.value)} className="text-base sm:text-sm" />
              </Field>
              <Field label="End">
                <Input type="time" value={to} onChange={(e) => setTo(e.target.value)} className="text-base sm:text-sm" />
              </Field>
              <Field label="Reminder">
                <SearchSelect value={remind === null ? "" : String(remind)} onChange={(e) => setRemind(e.target.value === "" ? null : Number(e.target.value))} className={selectClass}>
                  {REMIND_CHOICES.map((m) => (
                    <option key={String(m)} value={m === null ? "" : String(m)}>
                      {remindLabel(m)}
                    </option>
                  ))}
                </SearchSelect>
              </Field>
            </div>
          ) : null}
          <p className="text-xs text-muted-foreground">High priority always notifies and pops up. Automatic follows Settings › Notifications for Medium and Low.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Priority">
              <ChoiceControl label="Priority" value={priority} onChange={setPriority} choices={PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABEL[p] }))} />
            </Field>
            <Field label="Location">
              <div className="relative">
                <MapPin className="absolute top-2.5 left-2 size-4 text-muted-foreground" />
                <Input value={location} onChange={(e) => setLocation(e.target.value)} className="pl-7 text-base sm:text-sm" />
              </div>
            </Field>
          </div>
          <Field label="Description">
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} className={textareaClass} />
          </Field>
          <Field label="Notes">
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} className={textareaClass} />
          </Field>
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter className="flex-wrap gap-2 sm:justify-between">
            <div className="flex flex-wrap gap-1">
              {activity?.status === "PLANNED" ? <StartFocusButton label className="h-8" target={{ title: activity.title, sourceType: "planner", sourceId: activity.id }} /> : null}
              {onDelete ? (
                <Button type="button" variant="ghost" onClick={onDelete}>
                  <Trash2 /> Delete
                </Button>
              ) : null}
              {onStatus && activity?.status === "PLANNED" ? (
                <Button type="button" variant="ghost" onClick={() => onStatus("SKIPPED")}>
                  <SkipForward /> Skip
                </Button>
              ) : onStatus ? (
                <Button type="button" variant="ghost" onClick={() => onStatus("PLANNED")}>
                  Back to planned
                </Button>
              ) : null}
            </div>
            <Button type="submit" disabled={busy}>
              {activity ? "Save changes" : "Add activity"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
