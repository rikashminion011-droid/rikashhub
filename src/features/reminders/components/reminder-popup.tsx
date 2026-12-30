"use client";

import { AlarmClock, ArrowLeft, BellRing, Check, X } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatTime } from "@/features/life/dates";
import { istTimeOf } from "@/features/quick-pay/datetime";
import { snoozeLabel, type ReminderRow } from "../model";

/** A reminder's pop-up: Completed, Decline or Snooze, and Snooze then asks for how long. The phone app has the same one (ReminderActivity.java). */
export function ReminderPopup({ reminder, waiting, snoozeMinutes, busy, onComplete, onDecline, onSnooze }: { reminder: ReminderRow; waiting: number; snoozeMinutes: readonly number[]; busy: boolean; onComplete: () => void; onDecline: () => void; onSnooze: (minutes: number) => void }) {
  const [choosing, setChoosing] = useState(false);
  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <BellRing className="size-5 shrink-0 text-primary" /> <span className="min-w-0 break-words">{reminder.title}</span>
        </DialogTitle>
        <DialogDescription>
          {choosing ? "Remind me again after" : formatTime(istTimeOf(new Date(reminder.dueAt)))}
          {!choosing && reminder.description ? ` · ${reminder.description}` : ""}
          {!choosing && waiting > 0 ? ` · ${waiting} more waiting` : ""}
        </DialogDescription>
      </DialogHeader>
      {choosing ? (
        <>
          <div className="grid grid-cols-2 gap-2">
            {snoozeMinutes.map((m) => (
              <Button key={m} variant="outline" className="h-11" disabled={busy} onClick={() => onSnooze(m)}>
                <AlarmClock /> {snoozeLabel(m)}
              </Button>
            ))}
          </div>
          <DialogFooter>
            <Button variant="ghost" disabled={busy} onClick={() => setChoosing(false)}>
              <ArrowLeft /> Back
            </Button>
          </DialogFooter>
        </>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <Button className="col-span-2 h-11" disabled={busy} onClick={onComplete}>
            <Check /> Completed
          </Button>
          <Button variant="outline" className="h-11" disabled={busy} onClick={onDecline}>
            <X /> Decline
          </Button>
          <Button variant="outline" className="h-11" disabled={busy} onClick={() => setChoosing(true)}>
            <AlarmClock /> Snooze
          </Button>
        </div>
      )}
    </>
  );
}
