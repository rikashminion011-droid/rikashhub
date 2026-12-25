"use client";

import { Coffee, Loader2, Play, Timer, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatDuration } from "@/features/life/dates";
import { chime } from "@/lib/chime";
import { formatINR } from "@/lib/finance";
import { cn } from "@/lib/utils";
import type { saveFocusAction } from "../actions";
import { countdown, inputOf, nextPhase, readRound, startRound, type FocusRound, type FocusTarget } from "../model";
import { START_EVENT, dropUnsaved, keepUnsaved, roundText, setRound, subscribeRound, unsavedRounds } from "../store";

function announce(title: string, body: string) {
  chime();
  if (document.visibilityState === "visible" || typeof Notification === "undefined" || Notification.permission !== "granted") return;
  try {
    const n = new Notification(title, { body, tag: "hub-focus" });
    n.onclick = () => window.focus();
  } catch {
    // Some browsers only allow notifications from a service worker; the timer still shows.
  }
}

/**
 * The focus timer, on every page: it starts when a Start focus button is pressed, counts down the round, saves it, then
 * counts down the break. The round is kept in the browser, so changing page or reloading does not stop it.
 */
export function FocusWidget({ userId, focus, save }: { userId: string; focus: { minutes: number; rest: number }; save: typeof saveFocusAction }) {
  const text = useSyncExternalStore(subscribeRound, roundText, () => null);
  const round = useMemo(() => {
    const r = readRound(text);
    return r && r.userId === userId ? r : null;
  }, [text, userId]);
  const [now, setNow] = useState(0);
  const [saving, setSaving] = useState(false);

  /** Saves the finished rounds waiting in this browser. One that cannot be saved now is tried again later. */
  const flush = useCallback(async () => {
    const mine = unsavedRounds().filter((r) => r.userId === userId);
    if (mine.length === 0) return;
    setSaving(true);
    for (const r of mine) {
      try {
        const done = await save(inputOf(r));
        if (!done.ok) break;
        dropUnsaved(r.id);
        toast.success(`${r.minutes} minutes of focus saved. ${formatDuration(done.today)} today.${done.rewardPaise > 0 ? ` ${formatINR(done.rewardPaise)} added to your savings goal.` : ""}`);
      } catch {
        break;
      }
    }
    setSaving(false);
  }, [save, userId]);

  useEffect(() => {
    const again = () => void flush();
    const first = setTimeout(again, 2_000);
    const t = setInterval(again, 60_000);
    window.addEventListener("online", again);
    return () => {
      clearTimeout(first);
      clearInterval(t);
      window.removeEventListener("online", again);
    };
  }, [flush]);

  const begin = useCallback(
    (target: FocusTarget) => {
      const at = Date.now();
      setNow(at);
      setRound(startRound(target, userId, focus, crypto.randomUUID(), at));
    },
    [focus, userId],
  );

  useEffect(() => {
    const start = (e: Event) => {
      const target = (e as CustomEvent<FocusTarget>).detail;
      const current = readRound(roundText());
      if (current && current.userId === userId && current.phase === "focus" && current.endsAt > Date.now()) return void toast.error(`You are already focusing on "${current.title}". Stop it first.`);
      begin(target);
    };
    window.addEventListener(START_EVENT, start);
    return () => window.removeEventListener(START_EVENT, start);
  }, [begin, userId]);

  useEffect(() => {
    if (!round || round.phase === "over") return;
    const tick = () => {
      const at = Date.now();
      setNow(at);
      // Read again: another tab may have moved it on already.
      const live = readRound(roundText());
      if (!live || live.id !== round.id || live.phase !== round.phase || at < live.endsAt) return;
      if (live.phase === "focus") {
        keepUnsaved(live);
        announce("Focus round finished", `${live.title}. Take a ${live.restMinutes}-minute break.`);
      } else announce("Break over", `Ready for another round on ${live.title}?`);
      setRound(nextPhase(live, at));
      if (live.phase === "focus") void flush();
    };
    const t = setInterval(tick, 500);
    const first = setTimeout(tick, 0);
    return () => {
      clearInterval(t);
      clearTimeout(first);
    };
  }, [round, flush]);

  if (!round) return null;
  const left = round.endsAt - (now || round.endsAt);
  return (
    <div role="region" aria-label="Focus timer" className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--footer-h,0px)+0.75rem)] z-40 flex justify-center px-3">
      <div className={cn("pointer-events-auto flex max-w-[calc(100vw-6rem)] items-center gap-3 rounded-2xl border bg-card px-3 py-2 text-card-foreground shadow-xl sm:max-w-md", round.phase === "rest" && "border-emerald-500/50")}>
        {round.phase === "rest" ? <Coffee className="size-5 shrink-0 text-emerald-600" aria-hidden /> : <Timer className="size-5 shrink-0 text-primary" aria-hidden />}
        <div className="min-w-0">
          <p className="truncate text-xs text-muted-foreground">{round.phase === "focus" ? round.title : round.phase === "rest" ? "Take a break" : `Another round on ${round.title}?`}</p>
          {round.phase === "over" ? null : (
            <p role="timer" className="text-lg leading-tight font-semibold tabular-nums">
              {now ? countdown(left) : "…"}
            </p>
          )}
        </div>
        {saving ? <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Saving" /> : null}
        {round.phase === "focus" ? (
          <Button size="sm" variant="outline" onClick={() => setRound(null)} title="Stop. This round will not be counted">
            Stop
          </Button>
        ) : (
          <Button size="sm" onClick={() => begin(targetOf(round))}>
            <Play /> {round.phase === "rest" ? "Skip" : "Start"}
          </Button>
        )}
        {round.phase === "focus" ? null : (
          <Button size="icon-sm" variant="ghost" aria-label="Close the focus timer" onClick={() => setRound(null)}>
            <X />
          </Button>
        )}
      </div>
    </div>
  );
}

const targetOf = (r: FocusRound): FocusTarget => ({ title: r.title, sourceType: r.sourceType, sourceId: r.sourceId });
