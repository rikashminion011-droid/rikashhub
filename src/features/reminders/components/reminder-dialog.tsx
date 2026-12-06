"use client";

import { useState } from "react";
import { DatePicker } from "@/components/shared/date-picker";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field, selectClass, textareaClass } from "@/features/life/components/fields";
import { SettingCheck } from "@/features/life/components/label-list-editor";
import { offered } from "@/features/life/labels";
import { istDateOf, istTimeOf } from "@/features/quick-pay/datetime";
import { REPEATS, REPEAT_LABEL, type ReminderInput, type ReminderRow, type RemindersSettings } from "../model";

/** Add or edit a reminder. `preset` fills a new one (from the planner or a habit). */
export function ReminderDialog({ open, onOpenChange, reminder, preset, settings, today, onSave }: { open: boolean; onOpenChange: (o: boolean) => void; reminder: ReminderRow | null; preset?: Partial<ReminderInput>; settings: RemindersSettings; today: string; onSave: (raw: { reminderId: string | null; reminder: ReminderInput }) => Promise<string | null> }) {
  const at = reminder ? new Date(reminder.dueAt) : null;
  const [title, setTitle] = useState(reminder?.title ?? preset?.title ?? "");
  const [description, setDescription] = useState(reminder?.description ?? preset?.description ?? "");
  const [categoryId, setCategoryId] = useState(reminder?.categoryId ?? preset?.categoryId ?? "");
  const [date, setDate] = useState(at ? istDateOf(at) : (preset?.date ?? today));
  const [time, setTime] = useState(at ? istTimeOf(at) : (preset?.time ?? "09:00"));
  const [remindMe, setRemindMe] = useState(reminder?.remindMe ?? preset?.remindMe ?? settings.remindByDefault);
  const [repeat, setRepeat] = useState(reminder?.repeat ?? preset?.repeat ?? "NONE");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            const err = await onSave({ reminderId: reminder?.id ?? null, reminder: { title, description: description || null, categoryId: categoryId || null, date, time, remindMe, repeat, sourceType: (reminder?.sourceType ?? preset?.sourceType ?? null) as ReminderInput["sourceType"], sourceId: reminder?.sourceId ?? preset?.sourceId ?? null } });
            setBusy(false);
            setError(err);
          }}
        >
          <DialogHeader>
            <DialogTitle>{reminder ? "Edit reminder" : "New reminder"}</DialogTitle>
            <DialogDescription>It pops up at this time while the app is open, and as a browser notification when allowed.</DialogDescription>
          </DialogHeader>
          <Field label="Title">
            <Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} className="text-base sm:text-sm" />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Date">
              <DatePicker value={date} onChange={setDate} ariaLabel="Date" />
            </Field>
            <Field label="Time">
              <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="text-base sm:text-sm" />
            </Field>
            <Field label="Category">
              <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={selectClass}>
                <option value="">None</option>
                {offered(settings.categories, categoryId).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Repeat">
              <select value={repeat} onChange={(e) => setRepeat(e.target.value as typeof repeat)} className={selectClass}>
                {REPEATS.map((r) => (
                  <option key={r} value={r}>
                    {REPEAT_LABEL[r]}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Description">
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} className={textareaClass} />
          </Field>
          <SettingCheck checked={remindMe} onChange={setRemindMe}>
            Remind me (pop up at this time)
          </SettingCheck>
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button type="submit" disabled={busy}>
              {reminder ? "Save changes" : "Add reminder"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
