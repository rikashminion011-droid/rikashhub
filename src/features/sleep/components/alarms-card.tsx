"use client";

import { AlarmClock, BellOff, Hourglass, Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { DatePicker } from "@/components/shared/date-picker";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { deleteItemAction, saveItemAction } from "@/features/hub/actions";
import type { HubData, HubRow } from "@/features/hub/model";
import { Field } from "@/features/life/components/fields";
import { SettingCheck } from "@/features/life/components/label-list-editor";
import { WEEKDAY_SHORT, formatDay, formatTime, plusDays } from "@/features/life/dates";
import type { LifeResult } from "@/features/life/result";
import { CHANGED } from "@/features/native-app/phone";
import { SoundPicker } from "@/features/notify/components/sound-picker";
import { istDateOf, istInstant, istTimeOf } from "@/features/quick-pay/datetime";
import { cn } from "@/lib/utils";
import { alarmDays, ringText, rings, wakeResult, type AlarmRow } from "../alarms";
import type { AlarmData } from "../server/alarms";
import { startNapAction, stopRingAction } from "../tracking-actions";
import { ALARMS_CHANGED } from "./alarm-ringer";

const clock = (iso: string) => formatTime(istTimeOf(new Date(iso)));
const napText = (m: number) => (m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60}` : `${m / 60} h`);

const alarmsOf = (items: HubRow[]) => items.filter((i): i is AlarmRow => i.kind === "alarm").sort((a, b) => a.data.time.localeCompare(b.data.time));

/** The alarms of the signed-in person, with what changes them. The phone's alarms and the page follow every change at once. */
export function useAlarms(initial: AlarmData) {
  const [data, setData] = useState(initial);
  const [now, setNow] = useState<Date | null>(null);
  const [busy, setBusy] = useState(false);
  const napping = !!data.nap;
  useEffect(() => {
    const tick = () => setNow(new Date());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, napping ? 1000 : 20_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [napping]);
  // Set from the bedtime box: it sends the new list along.
  useEffect(() => {
    const changed = (e: Event) => {
      const items = e instanceof CustomEvent ? (e.detail as HubRow[] | null) : null;
      if (items) setData((d) => ({ ...d, alarms: alarmsOf(items) }));
    };
    window.addEventListener(ALARMS_CHANGED, changed);
    return () => window.removeEventListener(ALARMS_CHANGED, changed);
  }, []);
  const told = () => {
    window.dispatchEvent(new Event(ALARMS_CHANGED));
    window.dispatchEvent(new Event(CHANGED));
  };
  async function run(act: Promise<LifeResult<{ alarms: AlarmData }>>, done: string) {
    setBusy(true);
    const r = await act.catch(() => ({ ok: false as const, error: "Not saved. Check your connection and try again." }));
    setBusy(false);
    if (!r.ok) return void toast.error(r.error);
    setData(r.alarms);
    setNow(new Date());
    toast.success(done);
    told();
  }
  return {
    data,
    setAlarms: (items: HubRow[]) => {
      setData({ ...data, alarms: alarmsOf(items) });
      told();
    },
    now,
    busy,
    next: now ? (rings(data.alarms, [], now, 8).find((r) => new Date(r.at) > now) ?? null) : null,
    nap: (minutes: number) => run(startNapAction({ minutes }), `Nap started. It rings in ${napText(minutes)}.`),
    stopNap: () => run(stopRingAction({ itemId: data.nap!.id }), "Nap ended."),
  };
}
type Alarms = ReturnType<typeof useAlarms>;

/** The nap's lengths, or the nap going on with its countdown. */
function Nap({ alarms, minutes, dark }: { alarms: Alarms; minutes: readonly number[]; dark?: boolean }) {
  const { data, now, busy } = alarms;
  const [own, setOwn] = useState("");
  const chip = cn("h-10 rounded-full border px-3.5 text-sm font-medium disabled:opacity-60", dark ? "border-white/25 bg-white/10 hover:bg-white/20" : "hover:bg-muted");
  if (data.nap) {
    const left = now ? Math.max(0, Math.round((new Date(data.nap.data.endsAt).getTime() - now.getTime()) / 1000)) : 0;
    return (
      <div className="flex flex-wrap items-center gap-3">
        <Hourglass className="size-5 shrink-0" aria-hidden />
        <p className="mr-auto text-sm" role="timer">
          <span className="block text-2xl font-semibold tabular-nums">{now ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` : "…"}</span>
          Napping until {clock(data.nap.data.endsAt)}
        </p>
        <button type="button" disabled={busy} onClick={() => void alarms.stopNap()} className={chip}>
          <BellOff className="mr-1 inline size-4" aria-hidden /> End the nap
        </button>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <p className="text-sm font-semibold">Quick Nap</p>
      <div className="flex flex-wrap items-center gap-1.5">
        {minutes.map((m) => (
          <button key={m} type="button" disabled={busy} onClick={() => void alarms.nap(m)} className={chip}>
            {napText(m)}
          </button>
        ))}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const m = Math.round(Number(own));
            if (m >= 1 && m <= 300) void alarms.nap(m).then(() => setOwn(""));
            else toast.error("Write the minutes, from 1 to 300.");
          }}
        >
          <Input aria-label="Nap of your own length, in minutes" inputMode="numeric" placeholder="Minutes" value={own} onChange={(e) => setOwn(e.target.value)} className={cn("h-10 w-24 rounded-full text-base sm:text-sm", dark && "border-white/25 bg-white/10 text-white placeholder:text-white/60")} />
        </form>
      </div>
      <p className={cn("text-xs", dark ? "text-white/70" : "text-muted-foreground")}>It rings and vibrates until you stop it. For a whole night, use {dark ? "the buttons above" : "the first sleep button"}.</p>
    </div>
  );
}

/** In Quick Entry's Sleep screen: the next alarm in one line, and a Quick Nap. */
export function AlarmStrip({ initial, minutes }: { initial: AlarmData; minutes: readonly number[] }) {
  const alarms = useAlarms(initial);
  return (
    <div className="space-y-3 rounded-2xl border border-white/10 bg-black/25 p-4 text-white">
      <div className="flex flex-wrap items-center gap-2">
        <AlarmClock className="size-4 shrink-0" aria-hidden />
        <p className="mr-auto text-sm font-medium">{alarms.now ? (alarms.next ? ringText(alarms.next, alarms.now) : "No alarm set") : "Alarm"}</p>
        <Link href="/alarms" className="flex h-9 items-center rounded-full border border-white/20 px-3 text-xs font-medium hover:bg-white/10">
          {alarms.data.alarms.length > 0 ? "Change" : "Set an alarm"}
        </Link>
      </div>
      <Nap alarms={alarms} minutes={minutes} dark />
    </div>
  );
}

/** On the Sleep Tracker page: the next alarm, and the way to the Alarm page. */
export function NextAlarm({ initial }: { initial: AlarmData }) {
  const { data, now, next } = useAlarms(initial);
  return (
    <Link href="/alarms" className="flex items-center gap-3 rounded-2xl border bg-card p-4 hover:bg-muted/50">
      <AlarmClock className="size-5 shrink-0 text-primary" aria-hidden />
      <span className="mr-auto text-sm font-medium">{now ? (next ? ringText(next, now) : "No alarm set") : "Alarm"}</span>
      <span className="text-sm font-medium text-primary">{data.alarms.length ? "All alarms" : "Set an alarm"}</span>
    </Link>
  );
}

/** The Alarm page: every alarm, the nap, and how you woke up against the alarm. */
export function AlarmsCard({ initial, minutes, today }: { initial: AlarmData; minutes: readonly number[]; today: string }) {
  const alarms = useAlarms(initial);
  const [editing, setEditing] = useState<AlarmRow | "new" | null>(null);
  const { data, now, next } = alarms;
  async function save(id: string | null, a: HubData<"alarm">, done: string): Promise<string | null> {
    const r = await saveItemAction({ show: ["alarm"], kind: "alarm", id, data: a }).catch(() => ({ ok: false as const, error: "Not saved. Check your connection and try again." }));
    if (!r.ok) return r.error;
    alarms.setAlarms(r.items);
    toast.success(done);
    return null;
  }
  /** One for a single day that has passed rings at its next time again. */
  const ahead = (a: HubData<"alarm">): HubData<"alarm"> => (a.weekdays.length || (a.date && istInstant(a.date, a.time) > new Date()) ? a : { ...a, date: istInstant(today, a.time) > new Date() ? today : plusDays(today, 1) });
  return (
    <section id="alarms" aria-label="Alarms" className="grid scroll-mt-20 gap-4 lg:grid-cols-2">
      <div className="space-y-3 rounded-2xl border bg-card p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-semibold">Alarms</h2>
          <span className="mr-auto text-xs text-muted-foreground">{now && next ? ringText(next, now) : ""}</span>
          <Button size="sm" onClick={() => setEditing("new")}>
            <Plus /> Add alarm
          </Button>
        </div>
        {data.alarms.length ? (
          <ul className="divide-y rounded-xl border">
            {data.alarms.map((a) => (
              <li key={a.id} className={cn("flex items-center gap-2 px-3 py-2", !a.data.on && "opacity-60")}>
                <Checkbox aria-label={`${a.data.name} at ${formatTime(a.data.time)} is on`} checked={a.data.on} onCheckedChange={async (v) => {
                  const error = await save(a.id, v === true ? { ...ahead(a.data), on: true } : { ...a.data, on: false }, v === true ? "Alarm on." : "Alarm off.");
                  if (error) toast.error(error);
                }} />
                <div className="min-w-0 flex-1">
                  <p className="text-xl font-semibold tabular-nums">{formatTime(a.data.time)}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {a.data.name ? `${a.data.name} · ` : ""}
                    {alarmDays(a.data)}
                  </p>
                </div>
                <Button size="icon-sm" variant="ghost" aria-label={`Change the alarm of ${formatTime(a.data.time)}`} onClick={() => setEditing(a)}>
                  <Pencil />
                </Button>
                <Button size="icon-sm" variant="ghost" aria-label={`Delete the alarm of ${formatTime(a.data.time)}`} onClick={async () => {
                  const r = await deleteItemAction({ show: ["alarm"], id: a.id });
                  if (!r.ok) return void toast.error(r.error);
                  alarms.setAlarms(r.items);
                  toast.success("Alarm deleted.");
                }}>
                  <Trash2 />
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No alarms yet. Add as many as you like, each with its own days and sound.</p>
        )}
        <p className="text-xs text-muted-foreground">The phone app rings them while it is closed. On a computer they ring while My Hub is open.</p>
      </div>
      <div className="space-y-4">
        <div className="rounded-2xl border bg-card p-4">
          <Nap alarms={alarms} minutes={minutes} />
        </div>
        <div className="space-y-2 rounded-2xl border bg-card p-4">
          <h2 className="font-semibold">Alarm and wake-up</h2>
          {data.wakes.length ? (
            <ul className="divide-y text-sm">
              {data.wakes.slice(0, 7).map((w) => {
                const r = wakeResult(w.data.ringAt, w.data.wokeAt);
                return (
                  <li key={w.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 py-1.5">
                    <span className="w-24 text-muted-foreground">{formatDay(istDateOf(new Date(w.data.wokeAt)), false)}</span>
                    <span className="mr-auto tabular-nums">
                      {clock(w.data.ringAt)} → {clock(w.data.wokeAt)}
                    </span>
                    <span className={cn("rounded-md px-2 py-0.5 text-xs font-medium", r.state === "late" ? "bg-amber-500/15 text-amber-700 dark:text-amber-300" : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300")}>{r.text}</span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">When you press the wake-up button after an alarm, this shows whether you were on time or how late.</p>
          )}
        </div>
      </div>
      {editing ? <AlarmDialog alarm={editing === "new" ? null : editing} sounds={data.sounds} today={today} onClose={() => setEditing(null)} onSave={(a) => save(editing === "new" ? null : editing.id, ahead(a), `Alarm set for ${formatTime(a.time)}.`)} /> : null}
    </section>
  );
}

function AlarmDialog({ alarm, sounds, today, onClose, onSave }: { alarm: AlarmRow | null; sounds: AlarmData["sounds"]; today: string; onClose: () => void; onSave: (a: HubData<"alarm">) => Promise<string | null> }) {
  const [a, setA] = useState<HubData<"alarm">>(alarm?.data ?? { name: "", time: "06:00", weekdays: [], date: null, sound: "sunrise", vibrate: true, on: true });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            const err = await onSave({ ...a, date: a.weekdays.length ? null : a.date, on: true });
            setBusy(false);
            if (err) setError(err);
            else onClose();
          }}
        >
          <DialogHeader>
            <DialogTitle>{alarm ? "Change the alarm" : "New alarm"}</DialogTitle>
            <DialogDescription>It rings and vibrates until you press Stop.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Time">
              <Input type="time" required value={a.time} onChange={(e) => setA({ ...a, time: e.target.value })} className="h-11 text-lg" />
            </Field>
            <Field label="Name">
              <Input value={a.name} placeholder="Alarm" maxLength={60} onChange={(e) => setA({ ...a, name: e.target.value })} className="h-11 text-base sm:text-sm" />
            </Field>
          </div>
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground">Days. Choose none to ring once.</p>
            <div className="grid grid-cols-7 gap-1">
              {[1, 2, 3, 4, 5, 6, 0].map((d) => {
                const on = a.weekdays.includes(d);
                return (
                  <button key={d} type="button" aria-pressed={on} onClick={() => setA({ ...a, weekdays: on ? a.weekdays.filter((x) => x !== d) : [...a.weekdays, d] })} className={cn("h-10 rounded-lg border text-xs font-medium", on ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}>
                    {WEEKDAY_SHORT[d]}
                  </button>
                );
              })}
            </div>
          </div>
          {a.weekdays.length === 0 ? (
            <Field label="Date (left empty: the next time it is that hour)">
              <DatePicker value={a.date ?? ""} onChange={(date) => setA({ ...a, date: date || null })} ariaLabel="Date of the alarm" min={today} />
            </Field>
          ) : null}
          <div className="space-y-1">
            <p className="text-xs font-medium text-muted-foreground">Sound</p>
            <SoundPicker value={a.sound} onChange={(sound) => setA({ ...a, sound })} own={sounds} />
          </div>
          <SettingCheck checked={a.vibrate} onChange={(vibrate) => setA({ ...a, vibrate })}>
            Vibrate
          </SettingCheck>
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button type="submit" disabled={busy}>
              {alarm ? "Save changes" : "Add alarm"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
