"use client";

import { SearchSelect } from "@/components/shared/search-select";
import { Pencil, Plus, Star, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { DatePicker } from "@/components/shared/date-picker";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field, selectClass } from "@/features/life/components/fields";
import { formatDuration, formatTime } from "@/features/life/dates";
import type { LifeResult } from "@/features/life/result";
import { istDateOf, istInstant, istTimeOf } from "@/features/quick-pay/datetime";
import { cn } from "@/lib/utils";
import type { SleepTrackData } from "../server/tracking";
import { BedtimeAlarm } from "./bedtime-alarm";
import { SwipeAction } from "./sleep-swipe";
import { INTERACTION_LABEL, MOODS, nightState, nightsFrom, roleOf, suggestedKinds, type Night, type SleepAction, type SleepTrackSettings } from "../tracking";

type Act = (raw: unknown) => Promise<LifeResult<{ data: SleepTrackData }>>;
export interface SleepTrackActions {
  event: Act;
  update: Act;
  remove: Act;
  checkin: Act;
}

const clock = (iso: string) => formatTime(istTimeOf(new Date(iso)));

export function SleepTracking({ today, settings, initial, actions }: { today: string; settings: SleepTrackSettings; initial: SleepTrackData; actions: SleepTrackActions }) {
  const [data, setData] = useState(initial);
  const [now, setNow] = useState(() => new Date());
  const [bedtime, setBedtime] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<{ id: string; at: string; note: string | null } | null>(null);
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  const nights = useMemo(() => nightsFrom(data.events, settings, now), [data.events, settings, now]);
  const state = nightState(nights);
  const suggested = suggestedKinds(state);
  const last = nights[nights.length - 1] ?? null;
  const recent = nights.filter((n) => !n.open).slice(-7);
  const avg = (f: (n: Night) => number) => (recent.length ? Math.round(recent.reduce((s, n) => s + f(n), 0) / recent.length) : null);
  const checkedIn = data.checkins.some((c) => c.date === today);
  const showCheckin = settings.checkin && last && !last.open && last.date === today && !checkedIn;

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

  async function record(a: SleepAction): Promise<string | null> {
    const error = await run(actions.event, { actionId: a.id, at: null, note: null }, `${a.name} · ${formatTime(istTimeOf(new Date()))}`);
    if (!error && roleOf(a) === "bed") setBedtime(true);
    return error;
  }

  const enabled = settings.actions.filter((a) => a.enabled);
  return (
    <section className="mb-6 space-y-4">
      <div className="rounded-2xl border bg-card p-4">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h2 className="font-semibold">Sleep actions</h2>
          <span className="text-xs text-muted-foreground">{INTERACTION_LABEL[settings.interaction]} to record</span>
          <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setAdding(true)}>
            <Plus /> Add a missed one
          </Button>
        </div>
        {settings.interaction === "drag" ? (
          <div className="grid gap-2 lg:grid-cols-2">
            {enabled.map((a) => (
              <SwipeAction key={a.id} action={a} prominent={suggested.includes(a.kind)} onFire={async () => (await record(a)) === null} />
            ))}
          </div>
        ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {enabled.map((a) => (
            <ActionButton key={a.id} action={a} interaction={settings.interaction} prominent={suggested.includes(a.kind)} onFire={() => record(a)} />
          ))}
        </div>
        )}
      </div>

      {last ? (
        <div className="rounded-2xl border bg-card p-4">
          <div className="mb-2 flex flex-wrap items-baseline gap-2">
            <h2 className="font-semibold">{last.open ? "Tonight" : "Last night"}</h2>
            <span className="text-xs text-muted-foreground">{last.open ? "in progress" : `ending ${last.date === today ? "this morning" : last.date}`}</span>
          </div>
          <Timeline night={last} settings={settings} now={now} />
          <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-5">
            <Metric k="Asleep" v={formatDuration(last.asleepMinutes)} good={last.asleepMinutes >= settings.targetHours * 60} />
            <Metric k="In bed" v={formatDuration(last.inBedMinutes)} />
            <Metric k="Fell asleep after" v={last.latencyMinutes === null ? "—" : formatDuration(last.latencyMinutes)} />
            <Metric k="Woke in the night" v={`${last.awakenings}×${last.awakeMinutes ? ` · ${formatDuration(last.awakeMinutes)}` : ""}`} />
            <Metric k="Efficiency" v={last.efficiency === null ? "—" : `${last.efficiency}%`} />
          </dl>
          <ul className="mt-3 divide-y rounded-xl border text-sm">
            {last.events.map((e) => {
              const a = settings.actions.find((x) => x.id === e.actionId);
              return (
                <li key={e.id} className="flex items-center gap-2 px-3 py-1">
                  <span className="size-2.5 rounded-full" style={{ backgroundColor: a?.color }} />
                  <span className="w-20 tabular-nums text-muted-foreground">{clock(e.at)}</span>
                  <span className="min-w-0 flex-1 truncate">
                    {a?.name}
                    {e.note ? <span className="text-muted-foreground"> · {e.note}</span> : null}
                  </span>
                  <Button size="icon-sm" variant="ghost" aria-label={`Change the time of ${a?.name}`} onClick={() => setEditing(e)}>
                    <Pencil />
                  </Button>
                  <Button size="icon-sm" variant="ghost" aria-label={`Delete ${a?.name}`} onClick={() => void run(actions.remove, { eventId: e.id })}>
                    <Trash2 />
                  </Button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      {recent.length > 1 ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Metric box k={`Avg asleep (${recent.length} nights)`} v={formatDuration(avg((n) => n.asleepMinutes) ?? 0)} />
          <Metric box k="Avg to fall asleep" v={formatDuration(avg((n) => n.latencyMinutes ?? 0) ?? 0)} />
          <Metric box k="Avg wake-ups" v={String(Math.round((recent.reduce((s, n) => s + n.awakenings, 0) / recent.length) * 10) / 10)} />
          <Metric box k="Avg efficiency" v={`${avg((n) => n.efficiency ?? 0)}%`} />
        </div>
      ) : null}

      {showCheckin ? <CheckinCard date={today} onSave={(c) => run(actions.checkin, c, "Thanks. Check-in saved.")} /> : null}

      {bedtime ? <BedtimeAlarm onClose={() => setBedtime(false)} /> : null}
      {adding ? <EventDialog title="Add a missed action" actions={enabled} today={today} onClose={() => setAdding(false)} onSave={async (actionId, at, note) => {
        const err = await run(actions.event, { actionId, at, note }, "Added.");
        if (!err) setAdding(false);
        return err;
      }} /> : null}
      {editing ? <EventDialog title="Change the time" event={editing} today={today} onClose={() => setEditing(null)} onSave={async (_a, at, note) => {
        const err = await run(actions.update, { eventId: editing.id, at, note }, "Changed.");
        if (!err) setEditing(null);
        return err;
      }} /> : null}
    </section>
  );
}

const Metric = ({ k, v, good, box }: { k: string; v: string; good?: boolean; box?: boolean }) => (
  <div className={cn(box && "rounded-xl border bg-card p-3")}>
    <dt className="text-xs text-muted-foreground">{k}</dt>
    <dd className={cn("font-semibold tabular-nums", good && "text-emerald-600 dark:text-emerald-400")}>{v}</dd>
  </div>
);

/** A button that records only on the chosen gesture: a tap, a double tap, or press-and-hold. */
export function ActionButton({ action, interaction, prominent, onFire }: { action: SleepAction; interaction: SleepTrackSettings["interaction"]; prominent: boolean; onFire: () => Promise<unknown> }) {
  const [armed, setArmed] = useState(false);
  const [holding, setHolding] = useState(false);
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fire = async () => {
    setBusy(true);
    await onFire();
    setBusy(false);
  };
  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => clear, []);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => {
        if (interaction === "tap") return void fire();
        if (interaction === "double") {
          if (armed) {
            clear();
            setArmed(false);
            return void fire();
          }
          setArmed(true);
          timer.current = setTimeout(() => setArmed(false), 1500);
        }
      }}
      onPointerDown={() => {
        if (interaction !== "hold") return;
        setHolding(true);
        timer.current = setTimeout(() => {
          setHolding(false);
          void fire();
        }, 800);
      }}
      onPointerUp={() => interaction === "hold" && (clear(), setHolding(false))}
      onPointerLeave={() => interaction === "hold" && (clear(), setHolding(false))}
      className={cn("relative flex h-16 flex-col items-center justify-center overflow-hidden rounded-xl border-2 px-2 text-sm font-semibold transition-transform select-none active:scale-95 disabled:opacity-60", prominent ? "text-white shadow-md" : "bg-background")}
      style={prominent ? { backgroundColor: action.color, borderColor: action.color } : { borderColor: action.color, color: `color-mix(in oklab, ${action.color} 60%, var(--foreground))` }}
    >
      {holding ? <span aria-hidden className="absolute inset-y-0 left-0 bg-white/30" style={{ width: "100%", transformOrigin: "left", animation: "sleep-hold 0.8s linear forwards" }} /> : null}
      <span className="relative">{action.name}</span>
      {armed ? <span className="relative text-[11px] font-normal">Tap again</span> : null}
      <style>{"@keyframes sleep-hold{from{transform:scaleX(0)}to{transform:scaleX(1)}}"}</style>
    </button>
  );
}

/** The night as a bar: asleep spells dark, awake spells amber, in bed but awake pale, with each press marked. */
function Timeline({ night, settings, now }: { night: Night; settings: SleepTrackSettings; now: Date }) {
  const start = new Date(night.events[0]!.at).getTime();
  const endIso = night.open ? now.toISOString() : night.events[night.events.length - 1]!.at;
  const end = Math.max(new Date(endIso).getTime(), start + 60_000);
  const pos = (iso: string) => ((new Date(iso).getTime() - start) / (end - start)) * 100;
  const segments: { from: string; to: string; kind: "asleep" | "awake" }[] = [];
  let since: { at: string; kind: "asleep" | "awake" } | null = null;
  for (const e of night.events) {
    const k = e.kind === "asleep" ? "asleep" : e.kind === "awake" || e.kind === "wake" ? "awake" : e.kind === "up" ? "end" : null;
    if (!k) continue;
    if (since) segments.push({ from: since.at, to: e.at, kind: since.kind });
    since = k === "end" ? null : { at: e.at, kind: k };
  }
  if (since && night.open) segments.push({ from: since.at, to: endIso, kind: since.kind });
  return (
    <div className="pt-6 pb-5">
      <div className="relative h-6 rounded-full bg-indigo-100 dark:bg-indigo-950">
        {segments.map((s, i) => (
          <div key={i} className={cn("absolute inset-y-0", s.kind === "asleep" ? "bg-indigo-800" : "bg-amber-400")} style={{ left: `${pos(s.from)}%`, width: `${Math.max(0.5, pos(s.to) - pos(s.from))}%` }} />
        ))}
        {night.events.map((e) => {
          const a = settings.actions.find((x) => x.id === e.actionId);
          return (
            <div key={e.id} className="absolute top-0 h-full" style={{ left: `${pos(e.at)}%` }}>
              <span className="absolute -top-5 -translate-x-1/2 text-[10px] whitespace-nowrap text-muted-foreground">{clock(e.at)}</span>
              <span className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white" style={{ backgroundColor: a?.color }} title={a?.name} />
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex gap-3 text-[11px] text-muted-foreground">
        <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-indigo-800" /> asleep</span>
        <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-amber-400" /> awake</span>
        <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-indigo-100 dark:bg-indigo-500/15" /> in bed</span>
      </div>
    </div>
  );
}

export function Stars({ label, value, onChange }: { label: string; value: number | null; onChange: (v: number) => void }) {
  return (
    <div className="space-y-1">
      <p className="text-xs text-muted-foreground">{label}</p>
      <div className="flex gap-0.5" role="radiogroup" aria-label={label}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} of 5`} onClick={() => onChange(n)} className="p-0.5">
            <Star className={cn("size-6", value !== null && n <= value ? "fill-amber-400 text-amber-400" : "text-muted-foreground/40")} />
          </button>
        ))}
      </div>
    </div>
  );
}

function CheckinCard({ date, onSave }: { date: string; onSave: (c: unknown) => Promise<string | null> }) {
  const [quality, setQuality] = useState<number | null>(null);
  const [energy, setEnergy] = useState<number | null>(null);
  const [mood, setMood] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  return (
    <div className="rounded-2xl border border-primary/40 bg-primary/5 p-4">
      <h2 className="mb-2 font-semibold">Good morning. How did you sleep?</h2>
      <div className="flex flex-wrap gap-6">
        <Stars label="Sleep quality" value={quality} onChange={setQuality} />
        <Stars label="Energy now" value={energy} onChange={setEnergy} />
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">Mood</p>
          <div className="flex flex-wrap gap-1">
            {MOODS.map((m) => (
              <button key={m} type="button" aria-pressed={mood === m} onClick={() => setMood(mood === m ? null : m)} className={cn("h-8 rounded-full border px-3 text-sm", mood === m ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}>
                {m}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-3 flex gap-2">
        <Input aria-label="Notes" placeholder="Anything to remember (dreams, noise, late coffee…)" value={notes} onChange={(e) => setNotes(e.target.value)} className="text-base sm:text-sm" />
        <Button onClick={() => void onSave({ date, quality, energy, mood, notes: notes || null })}>Save</Button>
      </div>
    </div>
  );
}

export function EventDialog({ title, actions, event, today, onClose, onSave }: { title: string; actions?: SleepAction[]; event?: { at: string; note: string | null }; today: string; onClose: () => void; onSave: (actionId: string, at: string, note: string | null) => Promise<string | null> }) {
  const at = event ? new Date(event.at) : new Date();
  const [actionId, setActionId] = useState(actions?.[0]?.id ?? "");
  const [date, setDate] = useState(istDateOf(at));
  const [time, setTime] = useState(istTimeOf(at));
  const [note, setNote] = useState(event?.note ?? "");
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setError(await onSave(actionId, istInstant(date, time).toISOString(), note || null));
          }}
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>The night is worked out again from the new time.</DialogDescription>
          </DialogHeader>
          {actions ? (
            <Field label="Action">
              <SearchSelect value={actionId} onChange={(e) => setActionId(e.target.value)} className={selectClass}>
                {actions.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </SearchSelect>
            </Field>
          ) : null}
          <div className="grid grid-cols-2 gap-2">
            <Field label="Date">
              <DatePicker value={date} onChange={setDate} ariaLabel="Date" max={today} />
            </Field>
            <Field label="Time">
              <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="text-base sm:text-sm" />
            </Field>
          </div>
          <Field label="Note">
            <Input value={note} onChange={(e) => setNote(e.target.value)} className="text-base sm:text-sm" />
          </Field>
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button type="submit">Save</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
