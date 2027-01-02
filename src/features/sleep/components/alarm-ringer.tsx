"use client";

import { AlarmClock, BellOff } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { formatTime } from "@/features/life/dates";
import type { LifeResult } from "@/features/life/result";
import { CHANGED, phoneRings, ringStopped } from "@/features/native-app/phone";
import { playSound } from "@/features/notify/sound";
import { istTimeOf } from "@/features/quick-pay/datetime";
import type { Ring } from "../alarms";

const READ_MS = 60_000;
const STORE = "my-hub-rings";
/** Sent by the alarm pages after a change, so a nap started a moment ago rings on time. */
export const ALARMS_CHANGED = "my-hub-alarms-changed";

/** What was answered on this device: 0 for stopped, or when it rings again after a snooze. */
function answered(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(STORE) ?? "{}") as Record<string, number>;
  } catch {
    return {};
  }
}
function remember(key: string, until: number) {
  const now = Date.now();
  const recent = Object.entries(answered()).filter(([k]) => now - new Date(k.split("|")[1] ?? 0).getTime() < 2 * 86_400_000);
  try {
    localStorage.setItem(STORE, JSON.stringify({ ...Object.fromEntries(recent), [key]: until }));
  } catch {
    // Private windows may refuse: it is then only remembered while this page is open.
  }
}

/** On every page: an alarm or nap rings with its sound, and vibrates, until Stop is pressed. In the phone app (1.8) the phone does it. */
export function AlarmRinger({ load, stop }: { load: () => Promise<LifeResult<{ rings: Ring[] }>>; stop: (raw: unknown) => Promise<LifeResult> }) {
  const [rings, setRings] = useState<Ring[]>([]);
  const [ringing, setRinging] = useState<Ring | null>(null);

  const read = useCallback(async () => {
    if (phoneRings()) return;
    const r = await load().catch(() => null);
    if (r?.ok) setRings(r.rings);
  }, [load]);
  useEffect(() => {
    const first = setTimeout(() => void read(), 1500);
    const timer = setInterval(() => void read(), READ_MS);
    const now = () => void read();
    window.addEventListener(ALARMS_CHANGED, now);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      window.removeEventListener(ALARMS_CHANGED, now);
    };
  }, [read]);

  useEffect(() => {
    if (ringing) return;
    const look = () => {
      const done = answered();
      const now = Date.now();
      const due = rings.find((r) => (r.key in done ? done[r.key] !== 0 && done[r.key]! <= now : new Date(r.at).getTime() <= now));
      if (due) setRinging(due);
    };
    const timer = setInterval(look, 1000);
    return () => clearInterval(timer);
  }, [rings, ringing]);

  useEffect(() => {
    if (!ringing) return;
    const silence = playSound(ringing.sound, true);
    const shake = () => ringing.vibrate && "vibrate" in navigator && navigator.vibrate([700, 300, 700, 300]);
    shake();
    const timer = setInterval(shake, 2000);
    return () => {
      silence();
      clearInterval(timer);
      if ("vibrate" in navigator) navigator.vibrate(0);
    };
  }, [ringing]);

  if (!ringing) return null;
  const answer = (until: number) => {
    remember(ringing.key, until);
    setRinging(null);
    if (until !== 0) return;
    void stop({ itemId: ringing.itemId })
      .then(() => window.dispatchEvent(new Event(CHANGED)))
      .catch(() => undefined);
    void ringStopped(ringing.itemId).catch(() => undefined);
  };
  return (
    <div role="alertdialog" aria-modal="true" aria-label={ringing.title} className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-6 bg-linear-to-b from-indigo-950 via-violet-900 to-orange-500 p-6 text-center text-white">
      <AlarmClock className="size-16 animate-bounce motion-reduce:animate-none" aria-hidden />
      <div>
        <p className="text-5xl font-light tabular-nums">{formatTime(istTimeOf(new Date(ringing.at)))}</p>
        <p className="mt-2 text-xl font-semibold">{ringing.title}</p>
      </div>
      <Button autoFocus size="lg" className="h-16 w-full max-w-xs rounded-full bg-white text-lg text-indigo-950 hover:bg-white/90" onClick={() => answer(0)}>
        <BellOff /> Stop
      </Button>
      <div className="flex gap-2">
        {[5, 10].map((m) => (
          <Button key={m} variant="outline" className="h-11 rounded-full border-white/50 bg-white/10 text-white hover:bg-white/20 hover:text-white" onClick={() => answer(Date.now() + m * 60_000)}>
            {m} more minutes
          </Button>
        ))}
      </div>
    </div>
  );
}
