"use client";

import { AlarmClock } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { saveItemAction } from "@/features/hub/actions";
import { Field } from "@/features/life/components/fields";
import { formatTime, plusDays } from "@/features/life/dates";
import { CHANGED } from "@/features/native-app/phone";
import { istDateOf, istInstant } from "@/features/quick-pay/datetime";
import { nightRing, ringText, type AlarmRow, type Ring } from "../alarms";
import { alarmsAction } from "../tracking-actions";
import { ALARMS_CHANGED } from "./alarm-ringer";

/** Shown once when you go to bed: when the alarm rings, or, with none for the morning, a place to set one. */
export function BedtimeAlarm({ onClose }: { onClose: () => void }) {
  const [found, setFound] = useState<{ ring: Ring | null; now: Date } | null>(null);
  const [time, setTime] = useState("06:00");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let gone = false;
    void alarmsAction()
      .catch(() => null)
      .then((r) => {
        if (gone) return;
        // Going to bed never waits for this: when the alarms cannot be read, nothing is asked.
        if (!r?.ok) return onClose();
        const now = new Date();
        const last = r.alarms.alarms.findLast((a: AlarmRow) => a.data.time < "12:00");
        if (last) setTime(last.data.time);
        setFound({ ring: nightRing(r.alarms.alarms, now), now });
      });
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read once, when it opens
  }, []);
  if (!found) return null;

  async function set() {
    const now = new Date();
    const today = istDateOf(now);
    setBusy(true);
    const r = await saveItemAction({ show: ["alarm"], kind: "alarm", data: { name: "", time, weekdays: [], date: istInstant(today, time) > now ? today : plusDays(today, 1), sound: "sunrise", vibrate: true, on: true } }).catch(() => ({ ok: false as const, error: "Not saved. Check your connection and try again." }));
    setBusy(false);
    if (!r.ok) return void toast.error(r.error);
    window.dispatchEvent(new CustomEvent(ALARMS_CHANGED, { detail: r.items }));
    window.dispatchEvent(new Event(CHANGED));
    toast.success(`Alarm set for ${formatTime(time)}. Good night.`);
    onClose();
  }
  const { ring, now } = found;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 pr-7">
            <AlarmClock className="size-5 text-primary" aria-hidden /> {ring ? ringText(ring, now) : "No alarm for the morning"}
          </DialogTitle>
          <DialogDescription>{ring ? "It will ring until you stop it. Good night." : "Do you want to set one before you sleep?"}</DialogDescription>
        </DialogHeader>
        {ring ? (
          <DialogFooter>
            <Button variant="outline" render={<Link href="/alarms" />} nativeButton={false}>
              Change
            </Button>
            <Button autoFocus onClick={onClose}>
              OK
            </Button>
          </DialogFooter>
        ) : (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void set();
            }}
          >
            <Field label="Wake me at">
              <Input type="time" required value={time} onChange={(e) => setTime(e.target.value)} className="h-12 text-xl" />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Ignore
              </Button>
              <Button type="submit" disabled={busy}>
                Set alarm
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
