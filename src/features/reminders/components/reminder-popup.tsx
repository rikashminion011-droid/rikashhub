"use client";

import { AlarmClock, ArrowLeft, BellRing, Check, PartyPopper, X } from "lucide-react";
import { useState } from "react";
import { DatePicker } from "@/components/shared/date-picker";
import { Button } from "@/components/ui/button";
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatTime, plusDays } from "@/features/life/dates";
import { istDateOf, istTimeOf } from "@/features/quick-pay/datetime";
import { NEWS_SOURCES, doneLabel, snoozeLabel, type ReminderRow } from "../model";

/** A reminder's pop-up: Completed, Decline or Snooze, and Snooze then asks for how long. The phone app has the same one (ReminderActivity.java). */
export function ReminderPopup({ reminder, waiting, snoozeMinutes, busy, onComplete, onDecline, onSnooze, onMove }: { reminder: ReminderRow; waiting: number; snoozeMinutes: readonly number[]; busy: boolean; onComplete: () => void; onDecline: () => void; onSnooze: (minutes: number) => void; /** For the evening's tasks that are not done. */ onMove: (date: string) => void }) {
  const evening = reminder.sourceType === "todo-evening";
  const news = NEWS_SOURCES.includes(reminder.sourceType ?? "");
  const tomorrow = plusDays(istDateOf(new Date()), 1);
  const [day, setDay] = useState(plusDays(tomorrow, 1));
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
      ) : news ? (
        <Button className="h-11 w-full" disabled={busy} onClick={onComplete}>
          <PartyPopper /> {doneLabel(reminder)}
        </Button>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <Button className="col-span-2 h-11" disabled={busy} onClick={() => (evening ? onMove(tomorrow) : onComplete())}>
            <Check /> {doneLabel(reminder)}
          </Button>
          {evening ? (
            <div className="col-span-2 flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <DatePicker value={day} onChange={setDay} ariaLabel="Another day" min={tomorrow} />
              </div>
              <Button variant="outline" disabled={busy || !day} onClick={() => onMove(day)}>
                Move to this day
              </Button>
            </div>
          ) : null}
          <Button variant="outline" className="h-11" disabled={busy} onClick={onDecline}>
            <X /> {evening ? "Leave them" : "Decline"}
          </Button>
          <Button variant="outline" className="h-11" disabled={busy} onClick={() => setChoosing(true)}>
            <AlarmClock /> Snooze
          </Button>
        </div>
      )}
    </>
  );
}
