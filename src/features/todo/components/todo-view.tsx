"use client";

import { CalendarPlus, Clock, Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ChoiceControl } from "@/components/shared/choice-control";
import { DatePicker } from "@/components/shared/date-picker";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DayNav } from "@/features/life/components/day-nav";
import { LabelPicker } from "@/features/life/components/label-picker";
import { Empty, Field, textareaClass } from "@/features/life/components/fields";
import { datesBetween, formatDay, formatTime, plusDays, weekStart } from "@/features/life/dates";
import { defaultLabelId, labelOf } from "@/features/life/labels";
import type { LifeResult } from "@/features/life/result";
import { StartFocusButton } from "@/features/focus/components/start-focus-button";
import { cn } from "@/lib/utils";
import { PRIORITIES, PRIORITY_LABEL, TODO_SORTS, TODO_SORT_LABEL, TODO_VIEWS, TODO_VIEW_LABEL, noteColor, sortTasks, tiltOf, type TodoSettings, type TodoSort, type TodoTask, type TodoView } from "../model";

type Act = (raw: unknown) => Promise<LifeResult<{ tasks: TodoTask[] }>>;
export interface TodoActions {
  list: Act;
  save: Act;
  done: Act;
  remove: Act;
  move: Act;
  reorder: Act;
  /** Puts a task on the Daily Planner. */
  plan?: (raw: unknown) => Promise<LifeResult>;
}

const rangeOf = (view: TodoView, date: string, today: string) => (view === "day" ? { from: date, to: date } : view === "week" ? { from: weekStart(date), to: plusDays(weekStart(date), 6) } : { from: today, to: plusDays(today, 366) });

export function TodoView({ today, settings, initial, initialRange, actions }: { today: string; settings: TodoSettings; initial: TodoTask[]; initialRange: { from: string; to: string }; actions: TodoActions }) {
  const [view, setView] = useState<TodoView>(settings.defaultView);
  const [sort, setSort] = useState<TodoSort>(settings.sort);
  const [date, setDate] = useState(initialRange.from === initialRange.to ? initialRange.from : today);
  const [tasks, setTasks] = useState(initial);
  const [editing, setEditing] = useState<TodoTask | "new" | null>(null);
  const [quick, setQuick] = useState("");
  const range = useMemo(() => rangeOf(view, date, today), [view, date, today]);
  const loaded = useRef(JSON.stringify(initialRange));

  useEffect(() => {
    const key = JSON.stringify(range);
    if (key === loaded.current) return;
    loaded.current = key;
    void actions.list(range).then((r) => (r.ok ? setTasks(r.tasks) : toast.error(r.error)));
  }, [range, actions]);

  async function run(act: Act, raw: object, ok?: string): Promise<string | null> {
    const result = await act({ ...raw, range });
    if (!result.ok) {
      toast.error(result.error);
      return result.error;
    }
    setTasks(result.tasks);
    if (ok) toast.success(ok);
    return null;
  }

  const visible = tasks.filter((t) => settings.showCompleted || !t.done);
  const earlier = tasks.filter((t) => !t.done && t.date < range.from);
  const inRange = (d: string) => visible.filter((t) => t.date === d);

  return (
    <>
      <PageHeader
        title="To-Do List"
        actions={
          <Button onClick={() => setEditing("new")}>
            <Plus /> New task
          </Button>
        }
      />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <ChoiceControl<TodoView> label="View" value={view} onChange={setView} choices={TODO_VIEWS.map((v) => ({ value: v, label: TODO_VIEW_LABEL[v] }))} />
        {view !== "open" ? <DayNav date={date} onChange={setDate} today={today} step={view === "week" ? 7 : 1} /> : null}
        <ChoiceControl<TodoSort> label="Sort" value={sort} onChange={setSort} choices={TODO_SORTS.map((s) => ({ value: s, label: TODO_SORT_LABEL[s] }))} size="sm" />
      </div>

      {view === "day" ? (
        <form
          className="mb-4 flex max-w-xl gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!quick.trim()) return;
            const err = await run(actions.save, { taskId: null, task: { title: quick, categoryId: null, date, description: null, priority: settings.defaultPriority, dueTime: null, notes: null } });
            if (!err) setQuick("");
          }}
        >
          <Input aria-label="Quick add a task" placeholder={`Add a task for ${date === today ? "today" : formatDay(date, false)} and press Enter`} value={quick} onChange={(e) => setQuick(e.target.value)} className="text-base sm:text-sm" />
        </form>
      ) : null}

      {earlier.length > 0 && view !== "open" ? (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm dark:bg-amber-950/30">
          <span>
            {earlier.length} unfinished task{earlier.length === 1 ? "" : "s"} from earlier days.
          </span>
          <Button size="sm" variant="outline" onClick={() => void run(actions.move, { ids: earlier.map((t) => t.id), date: view === "day" ? date : today }, "Moved.")}>
            Move to {view === "day" && date !== today ? formatDay(date, false) : "today"}
          </Button>
        </div>
      ) : null}

      {view === "week" ? (
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
          {datesBetween(range.from, range.to).map((d) => (
            <section key={d} className={cn("rounded-2xl border bg-muted/30 p-2", d === today && "ring-2 ring-primary/40")}>
              <h2 className="mb-2 px-1 text-sm font-semibold">{formatDay(d, false)}</h2>
              <div className="space-y-3">
                {sortTasks(inRange(d), sort).map((t) => (
                  <Note key={t.id} task={t} settings={settings} compact onDone={(done) => void run(actions.done, { taskId: t.id, done })} onEdit={() => setEditing(t)} />
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        (() => {
          const list = view === "open" ? sortTasks(visible.filter((t) => !t.done), sort) : sortTasks(inRange(date), sort);
          if (list.length === 0) return <Empty>{view === "open" ? "Nothing left to do." : "No tasks for this day. Add one above."}</Empty>;
          return (
            <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {list.map((t) => (
                <li key={t.id}>
                  <Note task={t} settings={settings} showDate={view === "open"} today={today} onDone={(done) => void run(actions.done, { taskId: t.id, done }, done ? "Done." : undefined)} onEdit={() => setEditing(t)} onDelete={() => void run(actions.remove, { taskId: t.id }, "Task deleted.")} onPlan={actions.plan && !t.plannedId ? async () => {
                    const r = await actions.plan!({ taskId: t.id });
                    if (!r.ok) return void toast.error(r.error);
                    toast.success("Added to the Daily Planner.");
                    void actions.list(range).then((x) => x.ok && setTasks(x.tasks));
                  } : undefined} />
                </li>
              ))}
            </ul>
          );
        })()
      )}

      <TodoDialog key={editing === "new" ? "new" : (editing?.id ?? "none")} open={editing !== null} task={editing === "new" ? null : editing} date={date} settings={settings} onOpenChange={(o) => !o && setEditing(null)} onSave={async (task) => {
        const err = await run(actions.save, { taskId: editing === "new" ? null : editing!.id, task }, "Task saved.");
        if (!err) setEditing(null);
        return err;
      }} onDelete={editing && editing !== "new" ? async () => {
        const err = await run(actions.remove, { taskId: editing.id }, "Task deleted.");
        if (!err) setEditing(null);
      } : undefined} />
    </>
  );
}

/** A sticky note: coloured paper with a strip of tape, a slight tilt, and a lift on hover. */
function Note({ task, settings, compact, showDate, today, onDone, onEdit, onDelete, onPlan }: { task: TodoTask; settings: TodoSettings; compact?: boolean; showDate?: boolean; today?: string; onDone: (done: boolean) => void; onEdit: () => void; onDelete?: () => void; onPlan?: () => void }) {
  const cat = labelOf(settings.categories, task.categoryId);
  const tilt = settings.tilt ? tiltOf(task.id) : 0;
  const late = !task.done && today && task.date < today;
  return (
    <article
      style={{ backgroundColor: noteColor(task, settings), "--tilt": `${tilt}deg` } as React.CSSProperties}
      className={cn("group relative rounded-sm text-slate-800 shadow-[0_12px_18px_-8px_rgba(0,0,0,0.35),0_2px_4px_rgba(0,0,0,0.08)] [transform:perspective(800px)_rotate(var(--tilt))] transition-transform duration-200 hover:z-10 hover:[transform:perspective(800px)_rotate(0deg)_translateY(-4px)_scale(1.02)]", compact ? "p-2.5 pt-4" : "min-h-40 p-4 pt-6", task.done && "opacity-60")}
    >
      <span aria-hidden className="absolute -top-2 left-1/2 h-4 w-14 -translate-x-1/2 rotate-[-2deg] rounded-[2px] bg-white/60 shadow-sm" />
      <div className="flex items-start gap-2">
        <input type="checkbox" aria-label={`${task.title} done`} checked={task.done} onChange={(e) => onDone(e.target.checked)} className="mt-1 size-4 shrink-0 cursor-pointer accent-slate-700" />
        <button type="button" onClick={onEdit} className="min-w-0 flex-1 text-left outline-none focus-visible:underline">
          <p className={cn("font-semibold break-words", compact ? "text-sm" : "text-base", task.done && "line-through")} style={{ fontFamily: "'Segoe Print', 'Comic Sans MS', 'Bradley Hand', cursive" }}>
            {task.title}
          </p>
        </button>
      </div>
      {!compact && task.description ? <p className="mt-2 line-clamp-4 text-sm whitespace-pre-line text-slate-700">{task.description}</p> : null}
      <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600">
        {task.priority === "HIGH" ? <span className="rounded bg-red-600/90 px-1.5 font-semibold text-white">High</span> : task.priority === "LOW" ? <span>Low</span> : null}
        {task.dueTime ? <span className="flex items-center gap-0.5"><Clock className="size-3" /> {formatTime(task.dueTime)}</span> : null}
        {showDate ? <span className={cn(late && "font-semibold text-red-700")}>{formatDay(task.date, false)}</span> : null}
        {cat && settings.colorBy === "priority" ? <span>{cat.name}</span> : null}
        {task.plannedId ? <span className="flex items-center gap-0.5"><CalendarPlus className="size-3" /> planned</span> : null}
      </p>
      {compact && !task.done ? <StartFocusButton target={{ title: task.title, sourceType: "todo", sourceId: task.id }} className="absolute top-1 right-1 text-slate-700 opacity-0 group-hover:opacity-100 hover:bg-black/10 focus-visible:opacity-100 pointer-coarse:opacity-100" /> : null}
      {!compact ? (
        <div className="absolute right-1.5 bottom-1.5 flex gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100">
          {!task.done ? <StartFocusButton target={{ title: task.title, sourceType: "todo", sourceId: task.id }} className="text-slate-700 hover:bg-black/10" /> : null}
          {onPlan ? (
            <Button size="icon-sm" variant="ghost" className="text-slate-700 hover:bg-black/10" aria-label={`Put ${task.title} on the planner`} title="Put on the Daily Planner" onClick={onPlan}>
              <CalendarPlus />
            </Button>
          ) : null}
          <Button size="icon-sm" variant="ghost" className="text-slate-700 hover:bg-black/10" aria-label={`Edit ${task.title}`} onClick={onEdit}>
            <Pencil />
          </Button>
          {onDelete ? (
            <Button size="icon-sm" variant="ghost" className="text-slate-700 hover:bg-black/10" aria-label={`Delete ${task.title}`} onClick={onDelete}>
              <Trash2 />
            </Button>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

function TodoDialog({ open, task, date: defaultDate, settings, onOpenChange, onSave, onDelete }: { open: boolean; task: TodoTask | null; date: string; settings: TodoSettings; onOpenChange: (o: boolean) => void; onSave: (task: unknown) => Promise<string | null>; onDelete?: () => void }) {
  const [title, setTitle] = useState(task?.title ?? "");
  const [categoryId, setCategoryId] = useState(task ? (task.categoryId ?? "") : defaultLabelId(settings.categories));
  const [date, setDate] = useState(task?.date ?? defaultDate);
  const [priority, setPriority] = useState(task?.priority ?? settings.defaultPriority);
  const [dueTime, setDueTime] = useState(task?.dueTime ?? "");
  const [description, setDescription] = useState(task?.description ?? "");
  const [notes, setNotes] = useState(task?.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            const err = await onSave({ title, categoryId: categoryId || null, date, priority, dueTime: dueTime || null, description: description || null, notes: notes || null });
            setBusy(false);
            setError(err);
          }}
        >
          <DialogHeader>
            <DialogTitle>{task ? "Edit task" : "New task"}</DialogTitle>
            <DialogDescription>Tasks show as sticky notes on their date.</DialogDescription>
          </DialogHeader>
          <Field label="Task">
            <Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} className="text-base sm:text-sm" />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Date">
              <DatePicker value={date} onChange={setDate} ariaLabel="Date" />
            </Field>
            <Field label="Time (optional)">
              <Input type="time" value={dueTime} onChange={(e) => setDueTime(e.target.value)} className="text-base sm:text-sm" />
            </Field>
            <Field label="Category">
              <LabelPicker label="Category" list={settings.categories} value={categoryId} onChange={setCategoryId} />
            </Field>
            <Field label="Priority">
              <ChoiceControl label="Priority" value={priority} onChange={setPriority} choices={PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABEL[p] }))} />
            </Field>
          </div>
          <Field label="Description">
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} className={textareaClass} />
          </Field>
          <Field label="Notes">
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} className={textareaClass} />
          </Field>
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter className="sm:justify-between">
            {onDelete ? (
              <Button type="button" variant="ghost" onClick={onDelete}>
                <Trash2 /> Delete
              </Button>
            ) : (
              <span />
            )}
            <Button type="submit" disabled={busy}>
              {task ? "Save changes" : "Add task"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
