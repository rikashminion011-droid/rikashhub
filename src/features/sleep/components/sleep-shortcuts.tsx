"use client";

import { ChevronDown, History, MoonStar, Pencil, Plus, Settings2, Star, Target, Trash2, Undo2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/option-dialogs";
import { formatDay, formatDuration, formatTime } from "@/features/life/dates";
import type { LifeResult } from "@/features/life/result";
import { istDateOf, istTimeOf } from "@/features/quick-pay/datetime";
import { cn } from "@/lib/utils";
import type { AlarmData } from "../server/alarms";
import type { SleepTrackData } from "../server/tracking";
import { INTERACTION_LABEL, nightsFrom, roleOf, sleepNow, type Night, type SleepAction, type SleepEventRow, type SleepTrackSettings } from "../tracking";
import { AlarmStrip } from "./alarms-card";
import { BedtimeAlarm } from "./bedtime-alarm";
import { SleepMorningSheet } from "./sleep-morning-sheet";
import { SleepSky } from "./sleep-sky";
import { ROLE_ICON, SleepSlider } from "./sleep-slider";
import { SCENE_LOOK, buzz, elapsed, sceneNow, wordsFor, type Scene } from "./sleep-theme";
import { ActionButton, EventDialog, type SleepTrackActions } from "./sleep-tracking";

export interface SleepScreenActions extends Omit<SleepTrackActions, "event"> {
  event: (raw: unknown) => Promise<LifeResult<{ data: SleepTrackData; eventId: string }>>;
  reload: () => Promise<LifeResult<{ data: SleepTrackData }>>;
}

const LOST = "Not saved. Check your connection and try again.";
/** The checkmark is seen before the screen moves on to the next step. */
const SETTLE_MS = 950;
/** Undo stays beside the last action this long. */
const UNDO_MS = 60_000;
/** A press that failed keeps its name this long, so trying again cannot record it twice. */
const RETRY_MS = 120_000;
const RECENT = 12;

const clock = (iso: string) => formatTime(istTimeOf(new Date(iso)));
/** A random id. `crypto.randomUUID` is missing when the page is opened over plain http from another device. */
const newId = () =>
  typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (Number(c) ^ (crypto.getRandomValues(new Uint8Array(1))[0]! & (15 >> (Number(c) / 4)))).toString(16));

/** The id for a press: the one a failed try of the same action used a moment ago, or a new one. */
function pressId(unsent: Map<string, { id: string; at: number }>, actionId: string): string {
  const kept = unsent.get(actionId);
  if (kept && Date.now() - kept.at < RETRY_MS) return kept.id;
  const id = newId();
  unsent.set(actionId, { id, at: Date.now() });
  return id;
}

/** Whether the element can be seen: not on a hidden Quick Entry page, scrolled away, or in a background tab. */
function useSeen<T extends Element>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(true);
  useEffect(() => {
    let inView = true;
    const update = () => setSeen(inView && !document.hidden);
    const watcher = new IntersectionObserver(([entry]) => {
      inView = entry!.isIntersecting;
      update();
    });
    if (ref.current) watcher.observe(ref.current);
    document.addEventListener("visibilitychange", update);
    return () => {
      watcher.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  return { ref, seen };
}

/** The night to sum up: the last one that has ended, or the one just woken up from. */
const nightToShow = (nights: readonly Night[]) => nights.findLast((n) => !n.open || n.events.findLast((e) => e.kind !== "note")?.kind === "wake") ?? null;

/**
 * The Sleep screen in Quick Entry: a sky that follows the night, what is going on and for how long, and the one to three
 * actions that make sense next. The rest are under All Sleep Actions. Pressed the way Settings > Sleep Tracker says (slide,
 * tap, double tap or hold).
 */
export function SleepShortcuts({ settings, initial, alarms, nowIso, actions }: { settings: SleepTrackSettings; initial: SleepTrackData; alarms: AlarmData; /** The server's time, so the first drawing matches. */ nowIso: string; actions: SleepScreenActions }) {
  const [data, setData] = useState(initial);
  const [now, setNow] = useState(() => new Date(nowIso));
  const { ref: stage, seen } = useSeen<HTMLElement>();
  const [showAll, setShowAll] = useState(false);
  const [showRecent, setShowRecent] = useState(false);
  const [saving, setSaving] = useState(false);
  const [undo, setUndo] = useState<{ id: string; until: number } | null>(null);
  const [morning, setMorning] = useState<string | null>(null);
  const [bedtime, setBedtime] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<SleepEventRow | null>(null);
  const [deleting, setDeleting] = useState<SleepEventRow | null>(null);

  // The timer runs only while it can be seen.
  useEffect(() => {
    if (!seen) return;
    const tick = () => setNow(new Date());
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [seen]);

  // Coming back after a while: something may have been recorded from the Sleep Tracker page or the phone's widget.
  const readAt = useRef(0);
  const locked = useRef(false);
  const reload = actions.reload;
  useEffect(() => {
    if (!seen) return;
    if (readAt.current === 0) readAt.current = Date.now();
    if (Date.now() - readAt.current < 60_000 || locked.current) return;
    readAt.current = Date.now();
    void reload()
      .then((r) => r.ok && !locked.current && setData(r.data))
      .catch(() => undefined);
  }, [seen, reload]);

  const minute = Math.floor(now.getTime() / 60_000);
  const { state, night } = useMemo(() => {
    const at = new Date(minute * 60_000 + 59_999);
    return { state: sleepNow(data.events, settings, at), night: nightToShow(nightsFrom(data.events, settings, at)) };
  }, [data.events, settings, minute]);
  const today = istDateOf(now);
  const scene = sceneNow(state, now);
  const words = wordsFor(state, Number(istTimeOf(now).slice(0, 2)));

  // The scene being left stays drawn while it fades out.
  const [shown, setShown] = useState<{ scene: Scene; leaving: Scene | null }>({ scene, leaving: null });
  if (shown.scene !== scene) setShown({ scene, leaving: shown.scene });
  useEffect(() => {
    if (!shown.leaving) return;
    const t = setTimeout(() => setShown((s) => ({ ...s, leaving: null })), 1700);
    return () => clearTimeout(t);
  }, [shown]);

  const accept = useCallback((next: SleepTrackData) => {
    readAt.current = Date.now();
    setData(next);
    setNow(new Date());
  }, []);

  /** Runs a change and shows the result. Returns an error message, or null when it worked. */
  async function run(act: (raw: unknown) => Promise<LifeResult<{ data: SleepTrackData }>>, raw: unknown, done?: string): Promise<string | null> {
    const r = await act(raw).catch(() => ({ ok: false as const, error: LOST }));
    if (!r.ok) {
      toast.error(r.error);
      return r.error;
    }
    accept(r.data);
    if (done) toast.success(done);
    return null;
  }

  const unsent = useRef(new Map<string, { id: string; at: number }>());
  async function record(action: SleepAction): Promise<boolean> {
    // One at a time: a second slide, tap or finger while one is being saved does nothing.
    if (locked.current) return false;
    locked.current = true;
    setSaving(true);
    const requestId = pressId(unsent.current, action.id);
    const release = () => {
      locked.current = false;
      setSaving(false);
    };
    const r = await actions.event({ actionId: action.id, at: null, note: null, requestId }).catch(() => ({ ok: false as const, error: LOST }));
    if (!r.ok) {
      release();
      buzz(settings.haptics, [30, 60, 30]);
      toast.error(r.error);
      return false;
    }
    unsent.current.delete(action.id);
    buzz(settings.haptics, [14, 50, 24]);
    setTimeout(() => {
      accept(r.data);
      setShowAll(false);
      setUndo({ id: r.eventId, until: Date.now() + UNDO_MS });
      release();
      const date = istDateOf(new Date());
      if (roleOf(action) === "bed") setBedtime(true);
      if (action.kind === "wake" && settings.checkin && !r.data.checkins.some((c) => c.date === date)) setMorning(date);
    }, SETTLE_MS);
    return true;
  }

  const enabled = settings.actions.filter((a) => a.enabled);
  const others = enabled.filter((a) => !state.next.some((n) => n.id === a.id));
  const control = (a: SleepAction, primary: boolean) =>
    settings.interaction === "drag" ? (
      <SleepSlider action={a} primary={primary} disabled={saving} haptics={settings.haptics} onFire={() => record(a)} />
    ) : (
      <div className="[&>button]:w-full">
        <ActionButton action={a} interaction={settings.interaction} prominent onFire={() => record(a)} />
      </div>
    );

  const actionOf = new Map(settings.actions.map((a) => [a.id, a]));
  const recent = data.events.filter((e) => actionOf.has(e.actionId)).slice(-RECENT).reverse();
  const canUndo = undo !== null && state.last?.eventId === undo.id && now.getTime() < undo.until;
  const canRate = settings.checkin && night?.date === today && state.role !== "bed" && !data.checkins.some((c) => c.date === today);

  return (
    <section
      ref={stage}
      aria-label="Sleep"
      data-motion={settings.motion}
      data-paused={!seen}
      className="ss-stage @container relative isolate overflow-hidden rounded-3xl text-white shadow-xl"
      style={{ backgroundColor: "#0b0d28", ["--ss-light" as string]: SCENE_LOOK[scene].light }}
    >
      <SleepSky scene={shown.scene} leaving={shown.leaving} />

      <div className="relative flex min-h-[max(33rem,calc(100dvh-13.5rem))] flex-col p-4 @2xl:min-h-0 @2xl:p-6">
        <div className="flex items-center gap-2">
          <p className="flex min-w-0 items-center gap-2 rounded-full border border-white/15 bg-black/20 px-3 py-1.5 text-xs font-medium">
            <span aria-hidden className="ss-status-dot size-2 shrink-0 rounded-full" style={{ backgroundColor: "var(--ss-light)" }} />
            <span className="truncate" aria-live="polite">{words.status}</span>
          </p>
          <Link href="/sleep" className="ml-auto flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-black/20 px-3 text-xs font-medium hover:bg-black/35">
            <MoonStar className="size-3.5" aria-hidden /> Sleep Tracker
          </Link>
          <Link href="/quick-pay/settings?page=sleep" aria-label="Sleep settings" title="Sleep settings" className="flex size-9 items-center justify-center rounded-full border border-white/15 bg-black/20 hover:bg-black/35">
            <Settings2 className="size-4" />
          </Link>
        </div>

        {/* Left empty: the moon, sun or breathing circles show here */}
        <div aria-hidden className="h-44 shrink-0" />

        <div key={state.role ?? "none"} className="ss-rise text-center" style={{ textShadow: "0 1px 8px rgb(0 0 0 / 40%)" }}>
          <h2 className="text-2xl font-semibold tracking-tight @2xl:text-3xl">{words.greeting}</h2>
          <p className="mt-0.5 text-sm text-white/80">{words.line}</p>
          {state.since ? (
            <p className="mt-2" role="timer">
              <span className="block text-xs text-white/75">{state.sinceLabel}</span>
              <span className="block text-4xl font-light tracking-tight tabular-nums">{elapsed(state.since, now)}</span>
            </p>
          ) : null}
        </div>

        <p className="mt-2 flex min-h-8 flex-wrap items-center justify-center gap-x-2 text-center text-xs text-white/80">
          {state.last ? (
            <span>
              Last: <span className="font-medium text-white">{state.last.name}</span> · {istDateOf(new Date(state.last.at)) === today ? "" : `${formatDay(istDateOf(new Date(state.last.at)), false)}, `}
              {clock(state.last.at)}
            </span>
          ) : (
            <span>Nothing recorded in the last few days.</span>
          )}
          {canUndo ? (
            <button type="button" disabled={saving} onClick={() => void run(actions.remove, { eventId: undo.id }, "Taken back.")} className="flex h-8 items-center gap-1 rounded-full bg-white/15 px-3 font-semibold hover:bg-white/25 disabled:opacity-60">
              <Undo2 className="size-3.5" aria-hidden /> Undo
            </button>
          ) : null}
        </p>

        {/* At the bottom of the first screen on a phone, within reach of the thumb */}
        <div className="mx-auto mt-auto w-full max-w-xl space-y-2.5 pt-3">
          {state.next.map((a, i) => (
            <div key={`${state.last?.eventId ?? ""}-${a.id}`} className="ss-rise" style={{ animationDelay: `${0.08 + i * 0.07}s` }}>
              {control(a, a.id === state.primaryId)}
            </div>
          ))}
          {others.length > 0 ? (
            <Fold open={showAll} onToggle={() => setShowAll(!showAll)} label="All Sleep Actions" hint={showAll ? null : `${others.length} more`}>
              <div className="space-y-2.5 pt-1">
                {others.map((a) => (
                  <div key={a.id}>{control(a, false)}</div>
                ))}
              </div>
            </Fold>
          ) : null}
          <p className="text-center text-[11px] text-white/65">{INTERACTION_LABEL[settings.interaction]} to record</p>
        </div>
      </div>

      <div className="relative px-4 pb-3 @2xl:px-6">
        <AlarmStrip initial={alarms} minutes={settings.nap.minutes} />
      </div>

      <div className="relative grid gap-3 p-4 pt-0 @2xl:grid-cols-2 @2xl:p-6 @2xl:pt-0">
        <div className="self-start rounded-2xl border border-white/10 bg-black/25 p-4">
          {night ? (
            <div className="flex items-center gap-4">
              <GoalRing key={night.asleepMinutes} minutes={night.asleepMinutes} goal={settings.targetHours * 60} />
              <div className="min-w-0 space-y-0.5 text-sm">
                <p className="text-xs text-white/70">{night.date === today ? "Last night" : formatDay(night.date, false)}</p>
                <p className="text-xl font-semibold tabular-nums">{formatDuration(night.asleepMinutes)}</p>
                <p className="flex items-center gap-1 text-xs text-white/75">
                  <Target className="size-3.5 shrink-0" aria-hidden /> Goal {formatDuration(settings.targetHours * 60)}
                </p>
                <p className="text-xs text-white/75 tabular-nums">
                  {clock(night.events[0]!.at)} to {clock(night.wakeAt ?? night.upAt ?? night.events.at(-1)!.at)}
                  {night.awakenings ? ` · woke ${night.awakenings}×` : ""}
                </p>
              </div>
            </div>
          ) : (
            <p className="text-sm text-white/75">Your last night and how close it came to your {formatDuration(settings.targetHours * 60)} goal will show here.</p>
          )}
          {canRate ? (
            <button type="button" onClick={() => setMorning(today)} className="mt-3 flex h-10 w-full items-center justify-center gap-1.5 rounded-full border border-white/20 text-sm font-medium hover:bg-white/10">
              <Star className="size-4" aria-hidden /> How did you sleep?
            </button>
          ) : null}
        </div>

        <div className="self-start rounded-2xl border border-white/10 bg-black/25 p-1.5">
          <Fold open={showRecent} onToggle={() => setShowRecent(!showRecent)} icon={<History className="size-4" aria-hidden />} label="Recent activity" hint={recent.length ? String(recent.length) : null}>
            <ol className="px-2 pb-2">
              {recent.length === 0 ? <li className="py-2 text-sm text-white/70">Nothing in the last few days.</li> : null}
              {recent.map((e, i) => {
                const a = actionOf.get(e.actionId)!;
                const Icon = ROLE_ICON[roleOf(a)];
                const day = istDateOf(new Date(e.at));
                const newDay = i === 0 || istDateOf(new Date(recent[i - 1]!.at)) !== day;
                return (
                  <li key={e.id}>
                    {newDay ? <p className="pt-2 pb-1 text-[11px] font-medium text-white/60">{day === today ? "Today" : formatDay(day, false)}</p> : null}
                    <div className="flex items-center gap-2.5">
                      <span className={cn("relative flex w-7 shrink-0 justify-center self-stretch", i < recent.length - 1 && "after:absolute after:top-9 after:-bottom-1 after:w-px after:bg-white/20")}>
                        <span className="mt-2 flex size-7 items-center justify-center rounded-full" style={{ backgroundColor: a.color }}>
                          <Icon className="size-3.5" aria-hidden />
                        </span>
                      </span>
                      <span className="min-w-0 flex-1 py-1.5 text-sm">
                        <span className="block truncate font-medium">{a.name}</span>
                        <span className="block truncate text-xs text-white/70 tabular-nums">
                          {clock(e.at)}
                          {e.note ? ` · ${e.note}` : ""}
                        </span>
                      </span>
                      <button type="button" aria-label={`Change ${a.name} at ${clock(e.at)}`} onClick={() => setEditing(e)} className="flex size-10 shrink-0 items-center justify-center rounded-full text-white/80 hover:bg-white/10">
                        <Pencil className="size-4" />
                      </button>
                      <button type="button" aria-label={`Delete ${a.name} at ${clock(e.at)}`} onClick={() => setDeleting(e)} className="-ml-2 flex size-10 shrink-0 items-center justify-center rounded-full text-white/80 hover:bg-white/10">
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ol>
          </Fold>
          <button type="button" onClick={() => setAdding(true)} className="flex h-11 w-full items-center gap-2 rounded-xl px-3 text-sm font-medium hover:bg-white/10">
            <Plus className="size-4" aria-hidden /> Add a missed action
          </button>
        </div>
      </div>

      {bedtime ? <BedtimeAlarm onClose={() => setBedtime(false)} /> : null}
      {morning ? <SleepMorningSheet date={morning} onClose={() => setMorning(null)} onSave={async (c) => (await run(actions.checkin, c, "Thanks. Saved.")) === null} /> : null}
      {adding ? (
        <EventDialog
          title="Add a missed action"
          actions={enabled}
          today={today}
          onClose={() => setAdding(false)}
          onSave={async (actionId, at, note) => {
            const error = await run(actions.event, { actionId, at, note }, "Added.");
            if (!error) setAdding(false);
            return error;
          }}
        />
      ) : null}
      {editing ? (
        <EventDialog
          title={`Change ${actionOf.get(editing.actionId)?.name ?? "the time"}`}
          event={editing}
          today={today}
          onClose={() => setEditing(null)}
          onSave={async (_action, at, note) => {
            const error = await run(actions.update, { eventId: editing.id, at, note }, "Changed.");
            if (!error) setEditing(null);
            return error;
          }}
        />
      ) : null}
      {deleting ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setDeleting(null)}
          title={`Delete ${actionOf.get(deleting.actionId)?.name ?? "this action"}?`}
          description={`Recorded at ${clock(deleting.at)}. The night is worked out again without it.`}
          confirmLabel="Delete"
          onConfirm={() => run(actions.remove, { eventId: deleting.id })}
        />
      ) : null}
    </section>
  );
}

/** A row that opens what is under it. */
function Fold({ open, onToggle, icon, label, hint, children }: { open: boolean; onToggle: () => void; icon?: ReactNode; label: string; hint: string | null; children: ReactNode }) {
  return (
    <div>
      <button type="button" aria-expanded={open} onClick={onToggle} className="flex h-11 w-full items-center gap-2 rounded-xl px-3 text-sm font-medium hover:bg-white/10">
        {icon}
        {label}
        {hint ? <span className="text-xs font-normal text-white/65">{hint}</span> : null}
        <ChevronDown aria-hidden className={cn("ml-auto size-4 transition-transform duration-300", open && "rotate-180")} />
      </button>
      {open ? <div className="ss-rise">{children}</div> : null}
    </div>
  );
}

const RADIUS = 34;
const ROUND = 2 * Math.PI * RADIUS;

/** How much of the sleep goal a night reached. */
function GoalRing({ minutes, goal }: { minutes: number; goal: number }) {
  const share = Math.min(1, goal > 0 ? minutes / goal : 0);
  const percent = goal > 0 ? Math.round((minutes / goal) * 100) : 0;
  return (
    <div className="relative size-20 shrink-0" role="img" aria-label={`${percent}% of the sleep goal`}>
      <svg viewBox="0 0 80 80" className="size-full -rotate-90" fill="none" strokeWidth="7" strokeLinecap="round">
        <circle cx="40" cy="40" r={RADIUS} stroke="#fff" strokeOpacity="0.14" />
        <circle cx="40" cy="40" r={RADIUS} className="ss-ring" stroke="var(--ss-light)" strokeDasharray={ROUND} strokeDashoffset={ROUND * (1 - share)} style={{ ["--ss-round" as string]: ROUND }} />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-base font-semibold tabular-nums">{percent}%</span>
    </div>
  );
}
