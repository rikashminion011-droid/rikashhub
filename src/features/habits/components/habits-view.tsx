"use client";

import { SearchSelect } from "@/components/shared/search-select";
import { Check, ChevronDown, ChevronLeft, ChevronRight, EllipsisVertical, Flame, NotebookPen, Plus, Trophy } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { DatePicker } from "@/components/shared/date-picker";
import { ConfirmDialog } from "@/components/shared/option-dialogs";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { LabelPicker } from "@/features/life/components/label-picker";
import { Empty, Field, selectClass } from "@/features/life/components/fields";
import { LabelDot } from "@/features/life/components/label-list-editor";
import { WEEKDAY_SHORT, formatDay, weekdayOf } from "@/features/life/dates";
import { defaultLabelId, labelOf } from "@/features/life/labels";
import type { LifeResult } from "@/features/life/result";
import { cn } from "@/lib/utils";
import {
  CHALLENGE_VIEWS,
  CHALLENGE_VIEW_LABEL,
  DAY_PICKS,
  TRACK_TYPES,
  TRACK_TYPE_LABEL,
  challengeDates,
  challengeProgress,
  dayNumberOf,
  doneOn,
  legacyChallenge,
  scoreBand,
  streakScore,
  taskDays,
  type ChallengeRow,
  type ChallengeView,
  type TrackType,
} from "../challenge";
import { FREQUENCIES, FREQUENCY_LABEL, periodKey, scheduledOn, type Frequency, type HabitRow, type HabitsSettings } from "../model";
import type { HabitsData } from "../server/service";

type Act = (raw: unknown) => Promise<LifeResult<{ data: HabitsData }>>;
export interface HabitActions {
  save: Act;
  status: Act;
  remove: Act;
  reorder: Act;
  count: Act;
  saveChallenge: Act;
  challengeStatus: Act;
  removeChallenge: Act;
}

type Deleting = { kind: "task"; task: HabitRow } | { kind: "challenge"; challenge: ChallengeRow };

/**
 * Challenges: a box for each challenge (its name, the streak score with a face for how it is going, the days done and the streak).
 * Pressing a box opens that challenge below the boxes: its tasks, Day 1, Day 2… across (the date and weekday under each; left-out
 * weekdays have no column), and a streak score out of 100 for each task. On a phone there is no grid: one day at a time, ticked or
 * written task by task. Pressing the box again closes it.
 */
export function HabitsView({ today, settings, initial, actions, top }: { today: string; settings: HabitsSettings; initial: HabitsData; actions: HabitActions; /** Shown above the challenges (Scroll time). */ top?: ReactNode }) {
  const [data, setData] = useState(initial);
  const [category, setCategory] = useState("");
  const [editingChallenge, setEditingChallenge] = useState<ChallengeRow | "new" | null>(null);
  const [editingTask, setEditingTask] = useState<{ task: HabitRow | null; challengeId: string | null } | null>(null);
  const [deleting, setDeleting] = useState<Deleting | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const detail = useRef<HTMLDivElement>(null);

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

  const legacy = legacyChallenge(data.habits.filter((h) => !h.challengeId), today);
  const challenges = [...data.challenges.filter((c) => settings.showArchived || c.status !== "ARCHIVED"), ...(legacy ? [legacy] : [])].sort((a, b) => Number(a.status !== "ACTIVE") - Number(b.status !== "ACTIVE"));
  const opened = challenges.find((c) => c.id === openId) ?? null;
  // The opened challenge is brought into view (on a phone it is below every box).
  useEffect(() => {
    if (openId) detail.current?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "nearest" });
  }, [openId]);

  return (
    <>
      <PageHeader
        title="Challenges"
        actions={
          <>
            <SearchSelect value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category" className="h-9 max-w-40 rounded-lg border border-input bg-background px-2 text-sm">
              <option value="">All categories</option>
              {settings.categories.filter((c) => c.enabled).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </SearchSelect>
            <Button onClick={() => setEditingChallenge("new")}>
              <Plus /> <span className="hidden sm:inline">Add Challenge</span>
            </Button>
          </>
        }
      />
      {top}
      {challenges.length === 0 ? (
        <Empty>No challenges yet. Add one: a 21 days challenge, 30 days of walking, 100 days of reading…</Empty>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" role="list" aria-label="Your challenges">
            {challenges.map((c, i) => (
              <ChallengeBox key={c.id} index={i} challenge={c} today={today} settings={settings} data={data} category={category} open={c.id === openId} onToggle={() => setOpenId(c.id === openId ? null : c.id)} />
            ))}
          </div>
          {opened ? (
            <div ref={detail} key={opened.id} className="challenge-open scroll-mt-4">
            {[opened].map((c) => (
            <ChallengeCard
              key={c.id}
              challenge={c}
              today={today}
              settings={settings}
              data={data}
              category={category}
              onCount={(task, date, count, note) => void run(actions.count, { habitId: task.id, date, count, note })}
              onNewTask={() => setEditingTask({ task: null, challengeId: c.id === "legacy" ? null : c.id })}
              onEditTask={(task) => setEditingTask({ task, challengeId: task.challengeId })}
              onTaskStatus={(task) => void run(actions.status, { habitId: task.id, status: task.status === "ACTIVE" ? "COMPLETED" : "ACTIVE" }, task.status === "ACTIVE" ? "Marked completed." : "Active again.")}
              onDeleteTask={(task) => setDeleting({ kind: "task", task })}
              onEdit={() => setEditingChallenge(c)}
              onStatus={() => void run(actions.challengeStatus, { challengeId: c.id, status: c.status === "ACTIVE" ? "COMPLETED" : "ACTIVE" }, c.status === "ACTIVE" ? "Challenge completed." : "Active again.")}
              onDelete={() => setDeleting({ kind: "challenge", challenge: c })}
              onClose={() => setOpenId(null)}
            />
            ))}
            </div>
          ) : (
            <p className="text-center text-xs text-muted-foreground">Press a challenge to see its days.</p>
          )}
        </div>
      )}
      {editingChallenge ? (
        <ChallengeDialog
          key={editingChallenge === "new" ? "new" : editingChallenge.id}
          challenge={editingChallenge === "new" ? null : editingChallenge}
          today={today}
          onClose={() => setEditingChallenge(null)}
          onSave={async (challenge) => {
            const err = await run(actions.saveChallenge, { challengeId: editingChallenge === "new" ? null : editingChallenge.id, challenge }, "Challenge saved.");
            if (!err) setEditingChallenge(null);
            return err;
          }}
        />
      ) : null}
      {editingTask ? (
        <TaskDialog
          key={editingTask.task?.id ?? "new"}
          task={editingTask.task}
          challenge={data.challenges.find((c) => c.id === editingTask.challengeId) ?? null}
          today={today}
          settings={settings}
          onClose={() => setEditingTask(null)}
          onSave={async (habit) => {
            const err = await run(actions.save, { habitId: editingTask.task?.id ?? null, habit: { ...habit, challengeId: editingTask.challengeId } }, "Task saved.");
            if (!err) setEditingTask(null);
            return err;
          }}
        />
      ) : null}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={deleting?.kind === "challenge" ? `Delete ${deleting.challenge.name}?` : `Delete ${deleting?.task.name ?? "task"}?`}
        description={deleting?.kind === "challenge" ? "The challenge, its tasks and their ticks are removed." : "The task, its ticks and its reminder are removed."}
        confirmLabel="Delete"
        onConfirm={() => (deleting!.kind === "challenge" ? run(actions.removeChallenge, { challengeId: deleting!.challenge.id }, "Challenge deleted.") : run(actions.remove, { habitId: deleting!.task.id }, "Task deleted."))}
      />
    </>
  );
}

/** The tasks of a challenge shown with the chosen category, and the score and progress they add up to. */
function summaryOf(c: ChallengeRow, data: HabitsData, settings: HabitsSettings, category: string, today: string) {
  const dates = challengeDates(c);
  const tasks = data.habits.filter((h) => (h.challengeId ?? "legacy") === c.id && (!category || h.categoryId === category) && (settings.showArchived || h.status !== "ARCHIVED"));
  const active = tasks.filter((t) => t.status === "ACTIVE");
  const done = (h: HabitRow, d: string) => doneOn(h, new Map(Object.entries(data.checks[h.id] ?? {})), d);
  const scores = active.map((h) => streakScore(taskDays(h, dates), (d) => done(h, d), today));
  const overall = scores.length ? Math.round(scores.reduce((s, x) => s + x, 0) / scores.length) : 70;
  return { dates, tasks, overall, progress: challengeProgress(dates, active, (i, d) => done(active[i]!, d), today) };
}

/** One challenge as a box: name, score with its face, how far in it is, the days done and the streak. Pressing it opens the days. */
function ChallengeBox({ challenge: c, index, today, settings, data, category, open, onToggle }: { challenge: ChallengeRow; index: number; today: string; settings: HabitsSettings; data: HabitsData; category: string; open: boolean; onToggle: () => void }) {
  const { dates, tasks, overall, progress } = summaryOf(c, data, settings, category, today);
  const band = scoreBand(overall);
  const todayNo = dayNumberOf(dates, today);
  const finished = dates.length > 0 && dates[dates.length - 1]! < today;
  const total = c.id === "legacy" ? progress.due : dates.length;
  const percent = total ? Math.round((progress.done / total) * 100) : 0;
  return (
    <div role="listitem" className="challenge-in" style={{ animationDelay: `${Math.min(index, 8) * 60}ms` }}>
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className={cn(
          "group flex h-full w-full flex-col gap-3 rounded-2xl border bg-card p-4 text-left shadow-xs outline-none transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.99] motion-reduce:transition-none motion-reduce:hover:translate-y-0",
          open && "border-primary ring-2 ring-primary/30",
          c.status !== "ACTIVE" && "opacity-75",
        )}
      >
        <div className="flex items-start gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl text-2xl transition-transform duration-300 group-hover:scale-110 motion-reduce:transition-none" style={{ backgroundColor: band.bg }} aria-hidden>
            {c.status === "COMPLETED" ? "🏆" : band.emoji}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{c.name}</p>
            <p className="text-xs text-muted-foreground">
              {c.id === "legacy" ? "Tasks made before Challenges" : c.status === "COMPLETED" ? "Completed" : todayNo ? `Day ${todayNo} of ${dates.length}` : finished ? `Finished · ${dates.length} days` : `Starts ${formatDay(c.startDate)}`}
              {` · ${tasks.length} task${tasks.length === 1 ? "" : "s"}`}
            </p>
          </div>
          <ChevronDown className={cn("mt-1 size-4 shrink-0 text-muted-foreground transition-transform duration-300 motion-reduce:transition-none", open && "rotate-180")} aria-hidden />
        </div>
        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span>
              <span className="font-semibold tabular-nums">{progress.done}</span>
              <span className="text-muted-foreground">{c.id === "legacy" ? ` of ${total} days done` : ` / ${total} days completed`}</span>
            </span>
            <span className="text-xs font-semibold tabular-nums" style={{ color: `color-mix(in oklab, ${band.color} 60%, var(--foreground))` }}>
              {overall}/100 · {band.label}
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={`${c.name}: days completed`} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
            <div className="challenge-bar h-full rounded-full" style={{ width: `${percent}%`, backgroundColor: settings.doneColor }} />
          </div>
        </div>
        <p className="flex items-center gap-1.5 text-sm">
          <Flame className={cn("size-4", progress.streak > 0 ? "text-orange-500" : "text-muted-foreground")} aria-hidden />
          <span className="font-semibold tabular-nums">{progress.streak}</span>
          <span className="text-muted-foreground">day{progress.streak === 1 ? "" : "s"} streak</span>
        </p>
      </button>
    </div>
  );
}

/** The score out of 100 in its colour band, with a face that reacts; it pops when it changes. */
function ScoreBadge({ score, big = false }: { score: number; big?: boolean }) {
  const band = scoreBand(score);
  return (
    <span key={score} title={`Streak score ${score} of 100 · ${band.label}`} className={cn("score-pop inline-flex shrink-0 items-center gap-1 rounded-full font-semibold tabular-nums", big ? "px-3 py-1 text-base" : "px-2 py-0.5 text-xs")} style={{ color: band.color, backgroundColor: band.bg }}>
      <span className="score-wobble" aria-hidden>
        {band.emoji}
      </span>
      {score}
      {big ? <span className="text-xs font-medium">/100 · {band.label}</span> : null}
    </span>
  );
}

function RowMenu({ label, active, onStatus, onEdit, onDelete }: { label: string; active: boolean; onStatus: () => void; onEdit: () => void; onDelete: () => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button size="icon-sm" variant="ghost" aria-label={`More for ${label}`} />}>
        <EllipsisVertical />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuItem onClick={onStatus}>{active ? "Completed" : "Make active again"}</DropdownMenuItem>
        <DropdownMenuItem onClick={onEdit}>Edit</DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onClick={onDelete}>
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ChallengeCard({
  challenge: c,
  today,
  settings,
  data,
  category,
  onCount,
  onNewTask,
  onEditTask,
  onTaskStatus,
  onDeleteTask,
  onEdit,
  onStatus,
  onDelete,
  onClose,
}: {
  /** Closes the opened challenge (back to the boxes only). */
  onClose: () => void;
  challenge: ChallengeRow;
  today: string;
  settings: HabitsSettings;
  data: HabitsData;
  category: string;
  onCount: (task: HabitRow, date: string, count: number, note: string | null) => void;
  onNewTask: () => void;
  onEditTask: (t: HabitRow) => void;
  onTaskStatus: (t: HabitRow) => void;
  onDeleteTask: (t: HabitRow) => void;
  onEdit: () => void;
  onStatus: () => void;
  onDelete: () => void;
}) {
  const dates = challengeDates(c);
  const todayNo = dayNumberOf(dates, today);
  const lastPast = dates.filter((d) => d <= today).length;
  const size = c.view === "MONTHLY" ? 30 : 7;
  const startIdx = Math.max(0, (todayNo || Math.max(1, lastPast)) - 1);
  const [page, setPage] = useState(Math.floor(startIdx / size));
  const [dayIdx, setDayIdx] = useState(startIdx);
  const [noting, setNoting] = useState<{ task: HabitRow; date: string } | null>(null);
  const shownDates = dates.slice(page * size, page * size + size);
  const pages = Math.max(1, Math.ceil(dates.length / size));
  const tasks = data.habits.filter((h) => (h.challengeId ?? "legacy") === c.id && (!category || h.categoryId === category) && (settings.showArchived || h.status !== "ARCHIVED"));
  const counts = (h: HabitRow) => new Map(Object.entries(data.checks[h.id] ?? {}));
  const note = (h: HabitRow, d: string) => data.notes[h.id]?.[periodKey(h.frequency, d)] ?? "";
  const scoreOf = (h: HabitRow) => {
    const cnt = counts(h);
    return streakScore(taskDays(h, dates), (d) => doneOn(h, cnt, d), today);
  };
  const scores = tasks.filter((t) => t.status === "ACTIVE").map(scoreOf);
  const overall = scores.length ? Math.round(scores.reduce((s, x) => s + x, 0) / scores.length) : 70;
  const isLegacy = c.id === "legacy";
  const notes = c.trackType === "NOTE";
  const finished = dates.length > 0 && dates[dates.length - 1]! < today;

  function Cell({ task, date, compact }: { task: HabitRow; date: string; compact?: boolean }) {
    const on = scheduledOn(task, date) && task.status === "ACTIVE";
    const n = counts(task).get(periodKey(task.frequency, date)) ?? 0;
    const done = n >= task.target;
    if (!on) return <span className="text-muted-foreground/40">·</span>;
    if (notes) {
      const text = note(task, date);
      return (
        <button type="button" disabled={date > today} onClick={() => setNoting({ task, date })} aria-label={`${task.name}, ${formatDay(date)}: ${text || "write a note"}`} title={text || "Write a note"} className={cn("inline-flex items-center justify-center rounded-md border text-xs disabled:opacity-30", compact ? "h-8 w-8" : "h-10 min-w-0 flex-1 px-2", text ? "border-transparent text-white" : "hover:bg-muted")} style={text ? { backgroundColor: settings.doneColor } : undefined}>
          {compact ? <NotebookPen className="size-3.5" /> : text ? <span className="truncate">{text}</span> : <span className="text-muted-foreground">Write a note…</span>}
        </button>
      );
    }
    return (
      <button type="button" disabled={date > today} aria-pressed={done} aria-label={`${task.name}, ${formatDay(date)}`} onClick={() => onCount(task, date, done ? 0 : task.target, null)} className={cn("inline-flex items-center justify-center rounded-md border transition-colors disabled:opacity-30", compact ? "size-8" : "size-10", done ? "border-transparent text-white" : "hover:bg-muted")} style={done ? { backgroundColor: settings.doneColor } : undefined}>
        {done ? <Check className="size-4" /> : null}
      </button>
    );
  }

  return (
    <section className={cn("rounded-2xl border bg-card", c.status !== "ACTIVE" && "opacity-75")} aria-label={c.name}>
      <header className="flex flex-wrap items-center gap-2 border-b p-3">
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-1.5 truncate text-base font-semibold">
            {c.status === "COMPLETED" ? <Trophy className="size-4 text-amber-500" /> : null}
            {c.name}
          </h2>
          <p className="text-xs text-muted-foreground">
            {isLegacy ? "Tasks made before Challenges" : todayNo ? `Day ${todayNo} of ${dates.length}` : finished ? `Finished · ${dates.length} days` : `Starts ${formatDay(c.startDate)}`}
            {c.excludedWeekdays.length ? ` · no ${c.excludedWeekdays.map((w) => WEEKDAY_SHORT[w]).join(", ")}` : ""}
            {notes ? " · notes" : ""}
          </p>
        </div>
        <ScoreBadge score={overall} big />
        <Button size="sm" variant="outline" onClick={onNewTask}>
          <Plus /> New Task
        </Button>
        {isLegacy ? null : <RowMenu label={c.name} active={c.status === "ACTIVE"} onStatus={onStatus} onEdit={onEdit} onDelete={onDelete} />}
        <Button size="icon-sm" variant="ghost" aria-label={`Close ${c.name}`} onClick={onClose}>
          <ChevronDown className="rotate-180" />
        </Button>
      </header>

      {tasks.length === 0 ? (
        <p className="p-6 text-center text-sm text-muted-foreground">No tasks yet. Add one with New Task.</p>
      ) : (
        <>
          {/* Wide screens: the grid, a week or a month of days at a time. */}
          <div className="hidden md:block">
            <div className="flex items-center justify-end gap-1 px-3 pt-2">
              <Button size="icon-sm" variant="ghost" aria-label="Earlier days" disabled={page === 0} onClick={() => setPage(page - 1)}>
                <ChevronLeft />
              </Button>
              <span className="text-xs text-muted-foreground tabular-nums">
                Days {page * size + 1}–{Math.min(dates.length, page * size + size)} of {dates.length}
              </span>
              <Button size="icon-sm" variant="ghost" aria-label="Later days" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>
                <ChevronRight />
              </Button>
            </div>
            <div className="overflow-x-auto p-2">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr>
                    <th className="min-w-40 px-2 py-1 text-left font-semibold">Task</th>
                    {shownDates.map((d) => (
                      <th key={d} className={cn("px-0.5 py-1 text-center text-[11px] font-medium text-muted-foreground", d === today && "text-primary")}>
                        <div className="font-semibold text-foreground">Day {dayNumberOf(dates, d)}</div>
                        <div className="tabular-nums">{+d.slice(8, 10)}/{+d.slice(5, 7)}</div>
                        <div>{WEEKDAY_SHORT[weekdayOf(d)]}</div>
                      </th>
                    ))}
                    <th className="px-2 text-center text-xs font-medium text-muted-foreground">Streak</th>
                    <th className="sticky right-0 z-20 w-8 bg-card" />
                  </tr>
                </thead>
                <tbody>
                  {tasks.map((t) => {
                    const cat = labelOf(settings.categories, t.categoryId);
                    return (
                      <tr key={t.id} className="border-t">
                        <th scope="row" className="px-2 py-1.5 text-left font-normal">
                          <p className={cn("flex items-center gap-1.5 font-medium", t.status !== "ACTIVE" && "text-muted-foreground line-through")}>
                            {cat ? <LabelDot color={cat.color} /> : null}
                            <span className="truncate">{t.name}</span>
                          </p>
                          <p className="text-[11px] text-muted-foreground">{FREQUENCY_LABEL[t.frequency]}</p>
                        </th>
                        {shownDates.map((d) => (
                          <td key={d} className="px-0.5 py-1 text-center">
                            <Cell task={t} date={d} compact />
                          </td>
                        ))}
                        <td className="px-2 text-center">
                          <ScoreBadge score={scoreOf(t)} />
                        </td>
                        <td className="sticky right-0 z-[1] bg-card">
                          <RowMenu label={t.name} active={t.status === "ACTIVE"} onStatus={() => onTaskStatus(t)} onEdit={() => onEditTask(t)} onDelete={() => onDeleteTask(t)} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Phones: one day at a time, no grid and nothing to scroll sideways. */}
          <div className="space-y-2 p-3 md:hidden">
            {dates.length > 0 ? (
              <div className="flex items-center justify-between gap-2">
                <Button size="icon" variant="outline" aria-label="Day before" disabled={dayIdx === 0} onClick={() => setDayIdx(dayIdx - 1)}>
                  <ChevronLeft />
                </Button>
                <div className="text-center">
                  <p className="text-sm font-semibold">Day {dayIdx + 1}</p>
                  <p className="text-xs text-muted-foreground">{formatDay(dates[dayIdx]!)}</p>
                </div>
                <Button size="icon" variant="outline" aria-label="Next day" disabled={dayIdx >= dates.length - 1 || dates[dayIdx + 1]! > today} onClick={() => setDayIdx(dayIdx + 1)}>
                  <ChevronRight />
                </Button>
              </div>
            ) : null}
            <ul className="divide-y">
              {tasks.map((t) => {
                const d = dates[dayIdx];
                const cat = labelOf(settings.categories, t.categoryId);
                return (
                  <li key={t.id} className="flex items-center gap-2 py-2">
                    <div className="min-w-0 flex-1">
                      <p className={cn("flex items-center gap-1.5 text-sm font-medium", t.status !== "ACTIVE" && "text-muted-foreground line-through")}>
                        {cat ? <LabelDot color={cat.color} /> : null}
                        <span className="truncate">{t.name}</span>
                      </p>
                      {notes && d ? (
                        <div className="mt-1 flex">
                          <Cell task={t} date={d} />
                        </div>
                      ) : null}
                    </div>
                    {!notes && d ? <Cell task={t} date={d} /> : null}
                    <ScoreBadge score={scoreOf(t)} />
                    <RowMenu label={t.name} active={t.status === "ACTIVE"} onStatus={() => onTaskStatus(t)} onEdit={() => onEditTask(t)} onDelete={() => onDeleteTask(t)} />
                  </li>
                );
              })}
            </ul>
          </div>
        </>
      )}
      {noting ? (
        <NoteDialog
          title={`${noting.task.name} · Day ${dayNumberOf(dates, noting.date)}`}
          sub={formatDay(noting.date)}
          initial={note(noting.task, noting.date)}
          onClose={() => setNoting(null)}
          onSave={(text) => {
            onCount(noting.task, noting.date, text ? noting.task.target : 0, text || null);
            setNoting(null);
          }}
        />
      ) : null}
    </section>
  );
}

function NoteDialog({ title, sub, initial, onClose, onSave }: { title: string; sub: string; initial: string; onClose: () => void; onSave: (text: string) => void }) {
  const [text, setText] = useState(initial);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            onSave(text.trim());
          }}
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{sub}. Clear it to take the day off.</DialogDescription>
          </DialogHeader>
          <Input autoFocus value={text} maxLength={500} onChange={(e) => setText(e.target.value)} placeholder="e.g. 5 km in 32 min" className="text-base sm:text-sm" />
          <DialogFooter>
            <Button type="submit">Save</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ChallengeDialog({ challenge, today, onClose, onSave }: { challenge: ChallengeRow | null; today: string; onClose: () => void; onSave: (c: unknown) => Promise<string | null> }) {
  const [days, setDays] = useState(String(challenge?.days ?? 21));
  const auto = (n: string) => `${n || "N"} days challenge`;
  const [name, setName] = useState(challenge?.name ?? auto("21"));
  const [named, setNamed] = useState(challenge !== null && challenge.name !== auto(String(challenge.days)));
  const [startDate, setStartDate] = useState(challenge?.startDate ?? today);
  const [excluded, setExcluded] = useState<number[]>(challenge?.excludedWeekdays ?? []);
  const [view, setView] = useState<ChallengeView>(challenge?.view ?? "WEEKLY");
  const [trackType, setTrackType] = useState<TrackType>(challenge?.trackType ?? "CHECK");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pickDays = (n: string) => {
    setDays(n);
    if (!named) setName(auto(n));
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(await onSave({ name, days: Number(days) || 0, startDate, excludedWeekdays: excluded, view, trackType }));
            setBusy(false);
          }}
        >
          <DialogHeader>
            <DialogTitle>{challenge ? "Edit challenge" : "Add Challenge"}</DialogTitle>
            <DialogDescription>How many days, which weekdays to leave out, and how each day is tracked.</DialogDescription>
          </DialogHeader>
          <Field label="Number of days">
            <div className="space-y-2">
              <div className="flex flex-wrap gap-1.5">
                {DAY_PICKS.map((n) => (
                  <button key={n} type="button" aria-pressed={days === String(n)} onClick={() => pickDays(String(n))} className={cn("h-8 min-w-11 rounded-lg border px-2 text-sm font-medium", days === String(n) ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}>
                    {n}
                  </button>
                ))}
              </div>
              <Input inputMode="numeric" value={days} onChange={(e) => pickDays(e.target.value.replace(/\D/g, "").slice(0, 4))} className="w-28 text-base sm:text-sm" aria-label="Number of days" />
            </div>
          </Field>
          <Field label="Name">
            <Input
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setNamed(true);
              }}
              className="text-base sm:text-sm"
            />
          </Field>
          <Field label="Starts">
            <DatePicker value={startDate} onChange={(d) => d && setStartDate(d)} ariaLabel="Start date" />
          </Field>
          <div className="space-y-1.5">
            <p className="text-sm font-medium">Leave out (optional)</p>
            <div className="flex flex-wrap gap-1" role="group" aria-label="Weekdays left out">
              {WEEKDAY_SHORT.map((w, i) => (
                <button key={w} type="button" aria-pressed={excluded.includes(i)} onClick={() => setExcluded(excluded.includes(i) ? excluded.filter((x) => x !== i) : [...excluded, i])} className={cn("h-8 rounded-lg border px-2.5 text-sm font-medium", excluded.includes(i) ? "border-destructive bg-destructive/10 text-destructive line-through" : "hover:bg-muted")}>
                  {w}
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Show days">
              <SearchSelect value={view} onChange={(e) => setView(e.target.value as ChallengeView)} className={selectClass}>
                {CHALLENGE_VIEWS.map((v) => (
                  <option key={v} value={v}>
                    {CHALLENGE_VIEW_LABEL[v]}
                  </option>
                ))}
              </SearchSelect>
            </Field>
            <Field label="Track each day with">
              <SearchSelect value={trackType} onChange={(e) => setTrackType(e.target.value as TrackType)} className={selectClass}>
                {TRACK_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {TRACK_TYPE_LABEL[t]}
                  </option>
                ))}
              </SearchSelect>
            </Field>
          </div>
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button type="submit" disabled={busy}>
              {challenge ? "Save changes" : "Add Challenge"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** New Task: its name, how often, start and end dates and category (what an older habit had beyond that is kept). */
function TaskDialog({ task, challenge, today, settings, onClose, onSave }: { task: HabitRow | null; challenge: ChallengeRow | null; today: string; settings: HabitsSettings; onClose: () => void; onSave: (h: Record<string, unknown>) => Promise<string | null> }) {
  const lastDay = challenge ? challengeDates(challenge).at(-1) ?? "" : "";
  const [name, setName] = useState(task?.name ?? "");
  const [categoryId, setCategoryId] = useState(task ? (task.categoryId ?? "") : defaultLabelId(settings.categories));
  const [startDate, setStartDate] = useState(task?.startDate ?? (challenge && challenge.startDate > today ? challenge.startDate : (challenge?.startDate ?? today)));
  const [endDate, setEndDate] = useState(task?.endDate ?? lastDay);
  const [frequency, setFrequency] = useState<Frequency>(task?.frequency ?? "DAILY");
  const [weekdays, setWeekdays] = useState<number[]>(task?.weekdays ?? [1, 2, 3, 4, 5]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(await onSave({ name, categoryId: categoryId || null, description: task?.description ?? null, startDate, endDate: endDate || null, frequency, weekdays, target: task?.target ?? 1, reminderTime: task?.reminderTime ?? null }));
            setBusy(false);
          }}
        >
          <DialogHeader>
            <DialogTitle>{task ? "Edit task" : "New Task"}</DialogTitle>
            <DialogDescription>{challenge ? `In ${challenge.name}.` : "In My habits."}</DialogDescription>
          </DialogHeader>
          <Field label="Name">
            <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Walk 5 km" className="text-base sm:text-sm" />
          </Field>
          <Field label="How often">
            <SearchSelect value={frequency} onChange={(e) => setFrequency(e.target.value as Frequency)} className={selectClass}>
              {FREQUENCIES.map((f) => (
                <option key={f} value={f}>
                  {FREQUENCY_LABEL[f]}
                </option>
              ))}
            </SearchSelect>
          </Field>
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
            <Field label="Start date">
              <DatePicker value={startDate} onChange={(d) => d && setStartDate(d)} ariaLabel="Start date" />
            </Field>
            <Field label="End date">
              <DatePicker value={endDate} onChange={setEndDate} ariaLabel="End date" clearable />
            </Field>
          </div>
          <Field label="Category">
            <LabelPicker label="Category" list={settings.categories} value={categoryId} onChange={setCategoryId} />
          </Field>
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button type="submit" disabled={busy}>
              {task ? "Save changes" : "Add task"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
