"use client";

import { X } from "lucide-react";
import { useState } from "react";
import { DatePicker, TimePicker } from "@/components/shared/date-picker";
import { SearchSelect } from "@/components/shared/search-select";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field, selectClass, textareaClass } from "@/features/life/components/fields";
import { WEEKDAY_SHORT, formatDay } from "@/features/life/dates";
import { cn } from "@/lib/utils";
import { IMPORTANCES, IMPORTANCE_COLOR, IMPORTANCE_LABEL, KINDS, KIND_LABEL, REMIND_CHOICES, REPEATS, REPEAT_LABEL, remindLabel, scheduleInputSchema, type Kind, type Repeat, type ScheduleEvent, type ScheduleInput } from "../model";

const toggled = <T,>(list: T[], x: T) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);

function Weekdays({ label, value, onChange, out = false }: { label: string; value: number[]; onChange: (v: number[]) => void; /** The chosen ones are left out. */ out?: boolean }) {
  return (
    <div className="flex flex-wrap gap-1" role="group" aria-label={label}>
      {WEEKDAY_SHORT.map((w, i) => (
        <button key={w} type="button" aria-pressed={value.includes(i)} onClick={() => onChange(toggled(value, i))} className={cn("h-8 rounded-lg border px-2.5 text-sm font-medium", value.includes(i) ? (out ? "border-destructive bg-destructive/10 text-destructive line-through" : "border-primary bg-primary text-primary-foreground") : "hover:bg-muted")}>
          {w}
        </button>
      ))}
    </div>
  );
}

/** Add or change an entry: what, how important, when, notes, reminder, and how it repeats with its exception days. */
export function ScheduleDialog({ event, date: day, time, onClose, onSave }: { event: ScheduleEvent | null; date: string; time: string | null; onClose: () => void; onSave: (e: ScheduleInput) => Promise<string | null> }) {
  const [title, setTitle] = useState(event?.title ?? "");
  const [kind, setKind] = useState<Kind>(event?.kind ?? "APPOINTMENT");
  const [importance, setImportance] = useState(event?.importance ?? "STANDARD");
  const [date, setDate] = useState(event?.date ?? day);
  const [allDay, setAllDay] = useState(event ? event.startTime === null : false);
  const [startTime, setStartTime] = useState(event?.startTime ?? time ?? "");
  const [endTime, setEndTime] = useState(event?.endTime ?? "");
  const [notes, setNotes] = useState(event?.notes ?? "");
  const [remind, setRemind] = useState(event ? (event.remindMinutes === null ? "" : String(event.remindMinutes)) : "30");
  const [repeat, setRepeat] = useState<Repeat>(event?.repeat ?? "NONE");
  const [repeatWeekdays, setRepeatWeekdays] = useState(event?.repeatWeekdays ?? []);
  const [repeatUntil, setRepeatUntil] = useState(event?.repeatUntil ?? "");
  const [exceptWeekdays, setExceptWeekdays] = useState(event?.exceptWeekdays ?? []);
  const [exceptDates, setExceptDates] = useState(event?.exceptDates ?? []);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (busy) return;
    if (!allDay && !startTime) return setError("Choose a start time, or tick All day.");
    const checked = scheduleInputSchema.safeParse({ title, kind, importance, date, startTime: allDay ? null : startTime, endTime: allDay || !endTime ? null : endTime, notes: notes || null, repeat, repeatWeekdays, repeatUntil: repeatUntil || null, exceptWeekdays, exceptDates, remindMinutes: remind === "" ? null : Number(remind) });
    if (!checked.success) return setError(checked.error.issues[0]?.message ?? "Check the entry.");
    setError(null);
    setBusy(true);
    const problem = await onSave(checked.data);
    setBusy(false);
    if (problem) setError(problem);
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <form
          noValidate
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>{event ? "Edit schedule" : "Add to schedule"}</DialogTitle>
            <DialogDescription>{event && event.repeat !== "NONE" ? "Changes apply to every day it repeats on." : "An appointment, a plan or anything else with a date."}</DialogDescription>
          </DialogHeader>
          <Field label="Title">
            <Input autoFocus value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Doctor appointment" className="text-base sm:text-sm" />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Type">
              <SearchSelect value={kind} onChange={(e) => setKind(e.target.value as Kind)} className={selectClass}>
                {KINDS.map((k) => (
                  <option key={k} value={k}>{KIND_LABEL[k]}</option>
                ))}
              </SearchSelect>
            </Field>
            <Field label="Date">
              <DatePicker value={date} onChange={(d) => d && setDate(d)} ariaLabel="Date" />
            </Field>
          </div>
          <div className="space-y-1">
            <p className="text-xs font-medium text-muted-foreground">Importance</p>
            <div role="radiogroup" aria-label="Importance" className="grid grid-cols-4 gap-1.5">
              {IMPORTANCES.map((i) => (
                <button key={i} type="button" role="radio" aria-checked={importance === i} onClick={() => setImportance(i)} className={cn("h-9 truncate rounded-lg border px-1 text-xs font-medium sm:text-sm", importance === i ? "border-transparent text-white" : "hover:bg-muted")} style={importance === i ? { backgroundColor: IMPORTANCE_COLOR[i] } : undefined}>
                  {IMPORTANCE_LABEL[i]}
                </button>
              ))}
            </div>
          </div>
          <label className="flex w-fit cursor-pointer items-center gap-2 text-sm">
            <Checkbox checked={allDay} onCheckedChange={(v) => setAllDay(v === true)} /> All day
          </label>
          {!allDay ? (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">Start time</p>
                <TimePicker ariaLabel="Start time" value={startTime} onChange={setStartTime} />
              </div>
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">End time (optional)</p>
                <TimePicker ariaLabel="End time" value={endTime} onChange={setEndTime} />
              </div>
            </div>
          ) : null}
          <Field label="Notes">
            <textarea value={notes} maxLength={4000} onChange={(e) => setNotes(e.target.value)} className={textareaClass} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Reminder">
              <SearchSelect value={remind} onChange={(e) => setRemind(e.target.value)} className={selectClass}>
                <option value="">No reminder</option>
                {REMIND_CHOICES.map((m) => (
                  <option key={m} value={String(m)}>{remindLabel(m)}</option>
                ))}
              </SearchSelect>
            </Field>
            <Field label="Repeat">
              <SearchSelect value={repeat} onChange={(e) => setRepeat(e.target.value as Repeat)} className={selectClass}>
                {REPEATS.map((r) => (
                  <option key={r} value={r}>{REPEAT_LABEL[r]}</option>
                ))}
              </SearchSelect>
            </Field>
          </div>
          {allDay && remind !== "" ? <p className="text-xs text-muted-foreground">An all-day entry counts from 9:00 AM for its reminder.</p> : null}
          {repeat === "CUSTOM" ? <Weekdays label="Repeat on" value={repeatWeekdays} onChange={setRepeatWeekdays} /> : null}
          {repeat !== "NONE" ? (
            <div className="space-y-3 rounded-xl border p-3">
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">Repeat until (optional)</p>
                <DatePicker value={repeatUntil} min={date} onChange={setRepeatUntil} ariaLabel="Repeat until" placeholder="No end" clearable />
              </div>
              <div className="space-y-1.5">
                <p className="text-sm font-medium">Exception days</p>
                <p className="text-xs text-muted-foreground">Weekdays it is left out on:</p>
                <Weekdays out label="Weekdays left out" value={exceptWeekdays} onChange={setExceptWeekdays} />
              </div>
              <div className="space-y-1.5">
                <p className="text-xs text-muted-foreground">Custom dates it is left out on:</p>
                <DatePicker value="" min={date} onChange={(d) => d && setExceptDates((x) => (x.includes(d) ? x : [...x, d].sort()))} ariaLabel="Add a date to leave out" placeholder="Add a date" />
                {exceptDates.length > 0 ? (
                  <ul className="flex flex-wrap gap-1.5">
                    {exceptDates.map((d) => (
                      <li key={d} className="flex items-center gap-1 rounded-full bg-muted py-0.5 pr-1 pl-2.5 text-xs">
                        {formatDay(d)}
                        <button type="button" aria-label={`Remove ${formatDay(d)}`} onClick={() => setExceptDates((x) => x.filter((y) => y !== d))} className="rounded-full p-1 hover:bg-background">
                          <X className="size-3" />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </div>
          ) : null}
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button type="submit" disabled={busy}>
              {busy ? "Saving…" : event ? "Save changes" : "Add"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
