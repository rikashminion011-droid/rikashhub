"use client";

import { AlarmClock, BellRing, Check } from "lucide-react";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatDay, formatTime } from "@/features/life/dates";
import type { Label } from "@/features/life/labels";
import type { LifeResult } from "@/features/life/result";
import { ScrollCheckin } from "@/features/less-scroll/components/scroll-checkin";
import { CHECKIN_SOURCE, MORE_MINUTES, type CheckinAnswer } from "@/features/less-scroll/model";
import { istTimeOf } from "@/features/quick-pay/datetime";
import { alertId } from "@/features/native-app/model";
import { NO_SOUND, type Delivery } from "@/features/notify/model";
import { playSound } from "@/features/notify/sound";
import { CHANGED, REMINDER_ANSWERED, REMINDER_RANG, clearPhoneReminder, notifyPhone, phoneRings } from "@/features/native-app/phone";
import { NEWS_SOURCES, isOwnReminder, snoozeLabel, type ReminderRow, type RemindersSettings } from "../model";
import { ReminderPopup } from "./reminder-popup";

type Act = (raw: unknown) => Promise<LifeResult<{ reminders: ReminderRow[] }>>;
type DueReminder = ReminderRow & { delivery: Delivery };
const POLL_MS = 30_000;
const DECLINED = "Declined. It stays on your Reminders list.";

/**
 * Runs on every page while the app is open: every 30 seconds it asks for reminders that are due, then shows them one at a
 * time in a pop-up (Completed, Decline, Snooze), with a browser notification and a chime when Settings allow. While My Hub is
 * closed only the phone app can show them; an answer given there closes the pop-up here, and the other way round. A scroll check-in has its own answers. If the reminders table cannot be read (not set up yet), it stops asking.
 */
export function ReminderWatcher({ due: fetchDue, complete, snooze, dismiss, checkin, moveTasks }: { due: () => Promise<LifeResult<{ due: DueReminder[]; prefs: RemindersSettings; swaps: Label[] }>>; complete: Act; snooze: Act; dismiss: Act; checkin: (raw: unknown) => Promise<LifeResult>; moveTasks: Act }) {
  const [queue, setQueue] = useState<ReminderRow[]>([]);
  const [prefs, setPrefs] = useState<RemindersSettings | null>(null);
  const [swaps, setSwaps] = useState<Label[]>([]);
  const [answering, setAnswering] = useState(false);
  const failures = useRef(0);
  /** When each was answered on the phone, so a list asked for before that does not bring it back. */
  const answered = useRef(new Map<string, number>());

  // Quick Entry is kept free of pop-ups: what is due shows as soon as another page is opened.
  const quiet = usePathname() === "/quick-pay";

  const poll = useCallback(async () => {
    if (quiet) return;
    if (document.visibilityState === "hidden" && typeof Notification !== "undefined" && Notification.permission !== "granted") return;
    if (failures.current >= 3) return;
    const asked = Date.now();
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
    setSwaps(result.swaps);
    const due = result.due.filter((r) => (answered.current.get(r.id) ?? 0) < asked);
    if (due.length === 0) return;
    const popUps = due.filter((r) => r.delivery.popup);
    setQueue((q) => [...q, ...popUps.filter((r) => !q.some((x) => x.id === r.id))]);
    for (const r of due) {
      const news = NEWS_SOURCES.includes(r.sourceType ?? "");
      if (!r.delivery.popup) toast(r.title, { description: r.description ?? undefined, duration: 12_000 });
      if (news) void notifyPhone(alertId(`news|${r.id}`), r.title, r.description ?? "").catch(() => undefined);
    }
    // In the phone app the phone has already played it.
    const heard = due.find((r) => r.delivery.sound !== NO_SOUND);
    if (result.prefs.sound && heard && !phoneRings()) playSound(heard.delivery.sound);
    if (result.prefs.browserNotifications && typeof Notification !== "undefined" && Notification.permission === "granted") {
      for (const r of due) {
        try {
          const n = new Notification(r.title, { body: r.description ?? `Reminder for ${formatTime(istTimeOf(new Date(r.dueAt)))}`, tag: `reminder-${r.id}` });
          n.onclick = () => window.focus();
        } catch {
          // Some browsers only allow notifications from a service worker; the in-app pop-up still shows.
        }
      }
    }
  }, [fetchDue, quiet]);

  useEffect(() => {
    const first = setTimeout(() => void poll(), 3_000);
    const t = setInterval(() => void poll(), POLL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [poll]);

  useEffect(() => {
    const onRang = () => void poll();
    const onAnswered = (event: Event) => {
      const ids = (event as CustomEvent<string[]>).detail;
      for (const id of ids) answered.current.set(id, Date.now());
      setQueue((q) => q.filter((r) => !ids.includes(r.id)));
    };
    window.addEventListener(REMINDER_RANG, onRang);
    window.addEventListener(REMINDER_ANSWERED, onAnswered);
    return () => {
      window.removeEventListener(REMINDER_RANG, onRang);
      window.removeEventListener(REMINDER_ANSWERED, onAnswered);
    };
  }, [poll]);

  const current = queue[0];
  async function act(a: Act, raw: unknown, ok: string) {
    const id = current?.id;
    const r = await a(raw);
    if (!r.ok) return toast.error(r.error);
    toast.success(ok);
    setQueue((q) => q.filter((x) => x.id !== id));
    if (id) void clearPhoneReminder(id).catch((error) => console.error("[phone] could not clear the reminder", error));
    // The Reminders page and the phone's alarms follow at once.
    window.dispatchEvent(new Event(CHANGED));
  }

  /** The same, for the buttons of a reminder's pop-up: a second press while it saves does nothing. */
  async function reply(a: Act, raw: unknown, ok: string) {
    if (answering) return;
    setAnswering(true);
    try {
      await act(a, raw, ok);
    } catch {
      toast.error("Not saved: no answer from My Hub. Check the internet and try again.");
    }
    setAnswering(false);
  }

  /** Logs the answer, then ends the pop-up (or brings it back in 10 minutes). */
  async function answer(id: string, a: CheckinAnswer, swap: string | null) {
    setAnswering(true);
    const logged = await checkin({ answer: a, swap });
    if (!logged.ok) toast.error(logged.error);
    else if (a === "MORE") await act(snooze, { reminderId: id, minutes: MORE_MINUTES }, `I will ask again in ${MORE_MINUTES} minutes.`);
    else await act(complete, { reminderId: id, done: true }, a === "SWAP" ? `${swap}: that is a win.` : "Good. Phone down.");
    setAnswering(false);
  }

  return (
    <Dialog open={!!current && !quiet} onOpenChange={(o) => !o && current && void reply(dismiss, { reminderId: current.id }, isOwnReminder(current) ? DECLINED : "Dismissed.")}>
      <DialogContent className="sm:max-w-md">
        {current?.sourceType === CHECKIN_SOURCE ? (
          <ScrollCheckin key={current.id} title={current.title} swaps={swaps} busy={answering} onAnswer={(a, swap) => void answer(current.id, a, swap)} />
        ) : current && isOwnReminder(current) ? (
          <ReminderPopup
            key={`${current.id}|${current.snoozedUntil}`}
            reminder={current}
            waiting={queue.length - 1}
            snoozeMinutes={prefs?.snoozeMinutes ?? [5, 10, 30]}
            busy={answering}
            onComplete={() => void reply(complete, { reminderId: current.id, done: true }, "Completed.")}
            onDecline={() => void reply(dismiss, { reminderId: current.id }, DECLINED)}
            onMove={(date) => void reply(moveTasks, { reminderId: current.id, date }, `Moved to ${formatDay(date, false)}.`)}
            onSnooze={(minutes) => void reply(snooze, { reminderId: current.id, minutes }, `I will remind you again in ${snoozeLabel(minutes)}.`)}
          />
        ) : current ? (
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
