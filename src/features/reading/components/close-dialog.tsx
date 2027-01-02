"use client";

import { Bell } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { DatePicker } from "@/components/shared/date-picker";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/features/life/components/fields";
import { SettingCheck } from "@/features/life/components/label-list-editor";
import { formatDay, formatTime, plusDays } from "@/features/life/dates";
import { CHANGED } from "@/features/native-app/phone";
import { istDateOf, istInstant, istTimeOf } from "@/features/quick-pay/datetime";
import { cn } from "@/lib/utils";
import { remindReadingAction } from "../actions";
import { lost } from "./bits";

export type NextTime = { at: string; daily: boolean } | null;
const said = (at: string) => `${formatDay(istDateOf(new Date(at)), false)}, ${formatTime(istTimeOf(new Date(at)))}`;

/** On closing a book: when to read next, with a reminder at that time. */
export function CloseDialog({ bookId, title, summary, next, onStay, onLeave }: { bookId: string; title: string; summary: string; next: NextTime; onStay: () => void; onLeave: () => void }) {
  const [opened] = useState(() => new Date());
  const today = istDateOf(opened);
  const clock = istTimeOf(opened);
  const tomorrow = plusDays(today, 1);
  const [date, setDate] = useState(next ? istDateOf(new Date(next.at)) : tomorrow);
  const [time, setTime] = useState(next ? istTimeOf(new Date(next.at)) : clock);
  const [daily, setDaily] = useState(next?.daily ?? false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const quick = [
    ...(clock < "20:45" ? [{ label: "Tonight, 9:00 PM", date: today, time: "21:00" }] : []),
    { label: "Tomorrow, 7:00 AM", date: tomorrow, time: "07:00" },
    { label: `Tomorrow, ${formatTime(clock)}`, date: tomorrow, time: clock },
    { label: "Tomorrow, 9:00 PM", date: tomorrow, time: "21:00" },
  ];
  return (
    <Dialog open onOpenChange={(o) => !o && onStay()}>
      <DialogContent className="sm:max-w-md">
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!date || !time) return setError("Choose a day and a time.");
            setBusy(true);
            const r = await remindReadingAction({ bookId, at: istInstant(date, time).toISOString(), daily }).catch(lost);
            setBusy(false);
            if (!r.ok) return setError(r.error);
            window.dispatchEvent(new Event(CHANGED));
            toast.success(`You will be reminded: ${said(r.next!.at)}${daily ? ", then every day" : ""}.`);
            onLeave();
          }}
        >
          <DialogHeader>
            <DialogTitle>When will you read next?</DialogTitle>
            <DialogDescription>
              {title}. {summary}
              {next ? ` A reminder is already set: ${said(next.at)}${next.daily ? ", every day" : ""}.` : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap gap-1.5">
            {quick.map((q) => (
              <button key={q.label} type="button" aria-pressed={date === q.date && time === q.time} onClick={() => {
                setDate(q.date);
                setTime(q.time);
              }} className={cn("h-9 rounded-full border px-3 text-sm", date === q.date && time === q.time ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}>
                {q.label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-[3fr_2fr] gap-3">
            <Field label="Day">
              <DatePicker value={date} onChange={setDate} ariaLabel="Day to read next" min={today} />
            </Field>
            <Field label="Time">
              <Input type="time" required value={time} onChange={(e) => setTime(e.target.value)} className="h-9 text-base" />
            </Field>
          </div>
          <SettingCheck checked={daily} onChange={setDaily}>
            Remind me every day at this time
          </SettingCheck>
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onLeave}>
              {next ? "Keep it and close" : "Not now"}
            </Button>
            <Button type="submit" disabled={busy}>
              <Bell /> Set reminder
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
