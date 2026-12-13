"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { formatDuration, formatTime } from "@/features/life/dates";
import { istTimeOf } from "@/features/quick-pay/datetime";
import type { SleepTrackData } from "../server/tracking";
import { INTERACTION_LABEL, nightState, nightsFrom, suggestedKinds, type SleepTrackSettings } from "../tracking";
import type { SleepTrackActions } from "./sleep-tracking";
import { SleepScene, SwipeAction } from "./sleep-swipe";
import type { SleepAction } from "../tracking";
import { ActionButton } from "./sleep-tracking";

/**
 * The Sleep Tracker's own action buttons (Going to Bed, Fell Asleep, Woke Up… whatever is set in Settings), on the Quick
 * Entry screen, so a night can be recorded without opening the Sleep Tracker. Pressed the same way as there (single tap,
 * double tap or hold), and the next likely action is highlighted.
 */
export function SleepShortcuts({ settings, initial, record }: { settings: SleepTrackSettings; initial: SleepTrackData; record: SleepTrackActions["event"] }) {
  const [data, setData] = useState(initial);
  const nights = useMemo(() => nightsFrom(data.events, settings), [data.events, settings]);
  const state = nightState(nights);
  const suggested = suggestedKinds(state);
  const last = [...nights].reverse().find((n) => !n.open) ?? null;
  const going = nights.at(-1)?.open ? nights.at(-1)! : null;
  const enabled = settings.actions.filter((a) => a.enabled);
  const [scene, setScene] = useState<{ action: SleepAction; time: string } | null>(null);
  async function fire(a: SleepAction): Promise<boolean> {
    const r = await record({ actionId: a.id, at: null, note: null });
    if (!r.ok) {
      toast.error(r.error);
      return false;
    }
    setData(r.data);
    return true;
  }

  return (
    <section className="space-y-2 rounded-xl border bg-card p-3" aria-label="Sleep Tracker shortcuts">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <h2 className="text-sm font-semibold">Sleep</h2>
        <span className="text-[11px] text-muted-foreground">{INTERACTION_LABEL[settings.interaction]} to record</span>
        <Link href="/sleep" className="ml-auto text-xs font-medium text-primary underline-offset-4 hover:underline">
          Sleep Tracker
        </Link>
      </div>
      {/* Slide to record (Settings › Sleep): the night's steps stacked, each slid from left to right. Otherwise buttons, tapped. */}
      {settings.interaction === "drag" ? (
      <div className="space-y-2">
        {enabled.map((a) => (
          <SwipeAction
            key={a.id}
            action={a}
            prominent={suggested.includes(a.kind)}
            onFire={async () => {
              const ok = await fire(a);
              if (ok) setScene({ action: a, time: formatTime(istTimeOf(new Date())) });
              return ok;
            }}
          />
        ))}
      </div>
      ) : (
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {enabled.map((a) => (
          <ActionButton
            key={a.id}
            action={a}
            interaction={settings.interaction}
            prominent={suggested.includes(a.kind)}
            onFire={async () => {
              if (await fire(a)) toast.success(`${a.name} · ${formatTime(istTimeOf(new Date()))}`);
            }}
          />
        ))}
      </div>
      )}
      <p className="text-xs text-muted-foreground" aria-live="polite">
        {going ? `Night going on since ${formatTime(istTimeOf(new Date(going.events[0]!.at)))}.` : last ? `Last night you slept ${formatDuration(last.asleepMinutes)}.` : "No night recorded yet."}
      </p>
      {scene ? <SleepScene action={scene.action} time={scene.time} onDone={() => setScene(null)} /> : null}
    </section>
  );
}
