"use client";

import { AlarmClock, BellRing, Check } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatTime } from "@/features/life/dates";
import type { LifeResult } from "@/features/life/result";
import { istTimeOf } from "@/features/quick-pay/datetime";
import { snoozeLabel, type ReminderRow, type RemindersSettings } from "../model";

type Act = (raw: unknown) => Promise<LifeResult<{ reminders: ReminderRow[] }>>;
const POLL_MS = 30_000;

/** A short two-tone chime, made in the browser (no sound file). */
function chime() {
  try {
    const ctx = new AudioContext();
    [880, 660].forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.18);
      g.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + i * 0.18 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.18 + 0.3);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + i * 0.18);
      o.stop(ctx.currentTime + i * 0.18 + 0.32);
    });
    setTimeout(() => void ctx.close(), 1000);
  } catch {
    // No sound available: the pop-up still shows.
  }
}

/**
 * Runs on every page while the app is open: every 30 seconds it asks for reminders that are due, then shows them one at a
 * time in a pop-up (Done, Snooze, Dismiss), with a browser notification and a chime when Settings allow. Reminders cannot
 * reach you while the app is closed. If the reminders table cannot be read (not set up yet), it stops asking.
 */
export function ReminderWatcher({ due: fetchDue, complete, snooze, dismiss }: { due: () => Promise<LifeResult<{ due: ReminderRow[]; prefs: RemindersSettings }>>; complete: Act; snooze: Act; dismiss: Act }) {
  const [queue, setQueue] = useState<ReminderRow[]>([]);
  const [prefs, setPrefs] = useState<RemindersSettings | null>(null);
  const failures = useRef(0);

  const poll = useCallback(async () => {
    if (document.visibilityState === "hidden" && typeof Notification !== "undefined" && Notification.permission !== "granted") return;
    if (failures.current >= 3) return;
    let result: Awaited<ReturnType<typeof fetchDue>>;
    try {
      result = await fetchDue();
    } catch {
      failures.current++;
      return;
    }
    if (!result.ok) {
      failures.current++;
      return;
    }
    failures.current = 0;
    setPrefs(result.prefs);
    if (result.due.length === 0) return;
    setQueue((q) => [...q, ...result.due.filter((r) => !q.some((x) => x.id === r.id))]);
    if (result.prefs.sound) chime();
    if (result.prefs.browserNotifications && typeof Notification !== "undefined" && Notification.permission === "granted") {
      for (const r of result.due) {
        try {
          const n = new Notification(r.title, { body: r.description ?? `Reminder for ${formatTime(istTimeOf(new Date(r.dueAt)))}`, tag: `reminder-${r.id}` });
          n.onclick = () => window.focus();
        } catch {
          // Some browsers only allow notifications from a service worker; the in-app pop-up still shows.
        }
      }
    }
  }, [fetchDue]);

  useEffect(() => {
    const first = setTimeout(() => void poll(), 3_000);
    const t = setInterval(() => void poll(), POLL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [poll]);

  const current = queue[0];
  const next = () => setQueue((q) => q.slice(1));
  async function act(a: Act, raw: unknown, ok: string) {
    const r = await a(raw);
    if (!r.ok) return toast.error(r.error);
    toast.success(ok);
    next();
  }

  return (
    <Dialog open={!!current} onOpenChange={(o) => !o && current && void act(dismiss, { reminderId: current.id }, current.sourceType === "schedule" ? "Dismissed." : "Dismissed. It stays on your Reminders list.")}>
      <DialogContent className="sm:max-w-md">
        {current ? (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <BellRing className="size-5 text-primary" /> {current.title}
              </DialogTitle>
              <DialogDescription>
                {formatTime(istTimeOf(new Date(current.dueAt)))}
                {current.description ? ` · ${current.description}` : ""}
                {queue.length > 1 ? ` · ${queue.length - 1} more waiting` : ""}
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-wrap gap-1.5">
              {(prefs?.snoozeMinutes ?? [5, 10, 30]).map((m) => (
                <Button key={m} size="sm" variant="outline" onClick={() => void act(snooze, { reminderId: current.id, minutes: m }, `Snoozed for ${snoozeLabel(m)}.`)}>
                  <AlarmClock /> {snoozeLabel(m)}
                </Button>
              ))}
            </div>
            <DialogFooter>
              <Button variant="ghost" onClick={() => void act(dismiss, { reminderId: current.id }, "Dismissed.")}>
                Dismiss
              </Button>
              <Button onClick={() => void act(complete, { reminderId: current.id, done: true }, "Done.")}>
                <Check /> Done
              </Button>
            </DialogFooter>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
