"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { formatDuration, formatTime } from "@/features/life/dates";
import { istTimeOf } from "@/features/quick-pay/datetime";
import type { SleepTrackData } from "../server/tracking";
import { INTERACTION_LABEL, nightState, nightsFrom, suggestedKinds, type SleepTrackSettings } from "../tracking";
import type { SleepTrackActions } from "./sleep-tracking";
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

  return (
    <section className="space-y-2 rounded-xl border bg-card p-3" aria-label="Sleep Tracker shortcuts">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <h2 className="text-sm font-semibold">Sleep</h2>
        <span className="text-[11px] text-muted-foreground">{INTERACTION_LABEL[settings.interaction]} to record</span>
        <Link href="/sleep" className="ml-auto text-xs font-medium text-primary underline-offset-4 hover:underline">
          Sleep Tracker
        </Link>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {enabled.map((a) => (
          <ActionButton
            key={a.id}
            action={a}
            interaction={settings.interaction}
            prominent={suggested.includes(a.kind)}
            onFire={async () => {
              const r = await record({ actionId: a.id, at: null, note: null });
              if (!r.ok) return void toast.error(r.error);
              setData(r.data);
              toast.success(`${a.name} · ${formatTime(istTimeOf(new Date()))}`);
            }}
          />
        ))}
      </div>
      <p className="text-xs text-muted-foreground" aria-live="polite">
        {going ? `Night going on since ${formatTime(istTimeOf(new Date(going.events[0]!.at)))}.` : last ? `Last night you slept ${formatDuration(last.asleepMinutes)}.` : "No night recorded yet."}
      </p>
    </section>
  );
}
