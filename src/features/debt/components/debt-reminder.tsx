"use client";

import { Bell, BellRing, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ChoiceControl } from "@/components/shared/choice-control";
import { DatePicker } from "@/components/shared/date-picker";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/features/life/components/fields";
import { SettingCheck } from "@/features/life/components/label-list-editor";
import { formatDay, formatTime, plusDays } from "@/features/life/dates";
import { istDateOf, istTimeOf } from "@/features/quick-pay/datetime";
import { deleteReminderAction, saveReminderAction } from "@/features/reminders/actions";
import { RepeatDays, RepeatSelect } from "@/features/reminders/components/repeat-field";
import { DEBT_REMAINING, alertAt, debtReminderTitle, repeatLabel, type ReminderRow, type Repeat } from "@/features/reminders/model";
import { formatINR } from "@/lib/finance";
import { parseAmountInput } from "@/lib/finance/money";
import { cn } from "@/lib/utils";

const isDebt = (r: ReminderRow) => r.sourceType === "debt" || r.sourceType === "debt-quiet";

/** The bell on a person: a reminder to ask for the whole remaining amount or one you type, once or repeating, with or without sound. */
export function DebtReminder({ partyId, name, remainingPaise, reminders, onChange }: { partyId: string; name: string; remainingPaise: number; reminders: readonly ReminderRow[]; onChange: (all: ReminderRow[]) => void }) {
  const mine = reminders.filter((r) => r.sourceId === partyId && r.status === "ACTIVE");
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" size="icon-sm" variant="ghost" aria-label={mine.length ? `Reminders for ${name}: ${mine.length}` : `Remind me about ${name}`} onClick={() => setOpen(true)} className={cn(mine.length > 0 && "text-primary")}>
        {mine.length ? <BellRing /> : <Bell />}
      </Button>
      {open ? <Box partyId={partyId} name={name} remainingPaise={remainingPaise} mine={mine} onChange={onChange} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function Box({ partyId, name, remainingPaise, mine, onChange, onClose }: { partyId: string; name: string; remainingPaise: number; mine: ReminderRow[]; onChange: (all: ReminderRow[]) => void; onClose: () => void }) {
  const [what, setWhat] = useState<"full" | "own">("full");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(() => plusDays(istDateOf(new Date()), 1));
  const [time, setTime] = useState("10:00");
  const [repeat, setRepeat] = useState<Repeat>("NONE");
  const [sound, setSound] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
        <form
          noValidate
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const paise = what === "full" ? remainingPaise : parseAmountInput(amount);
            if (what === "own" && !paise) return setError("Enter the amount.");
            setBusy(true);
            const r = await saveReminderAction({ reminderId: null, reminder: { title: debtReminderTitle(name, paise ?? 0), description: what === "full" ? DEBT_REMAINING : null, categoryId: null, date, time, remindMe: true, repeat, sourceType: sound ? "debt" : "debt-quiet", sourceId: partyId } });
            setBusy(false);
            if (!r.ok) return setError(r.error);
            onChange(r.reminders.filter(isDebt));
            toast.success(`Reminder set for ${formatDay(date)}, ${formatTime(time)}.`);
            onClose();
          }}
        >
          <DialogHeader>
            <DialogTitle>Remind me about {name}</DialogTitle>
            <DialogDescription>It pops up at its time, where you can also snooze it.</DialogDescription>
          </DialogHeader>
          {mine.length ? (
            <ul className="divide-y rounded-xl border text-sm">
              {mine.map((r) => {
                const at = new Date(alertAt(r));
                return (
                  <li key={r.id} className="flex items-center gap-2 px-3 py-1.5">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{r.title}</span>
                      <span className="block text-xs text-muted-foreground">
                        {formatDay(istDateOf(at))}, {formatTime(istTimeOf(at))} · {repeatLabel(r.repeat)}
                        {r.snoozedUntil ? " · snoozed" : ""}
                        {r.sourceType === "debt-quiet" ? " · no sound" : ""}
                      </span>
                    </span>
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`Delete ${r.title}`}
                      onClick={async () => {
                        const res = await deleteReminderAction({ reminderId: r.id });
                        if (!res.ok) return void toast.error(res.error);
                        onChange(res.reminders.filter(isDebt));
                      }}
                    >
                      <Trash2 />
                    </Button>
                  </li>
                );
              })}
            </ul>
          ) : null}
          <ChoiceControl label="Amount" value={what} onChange={setWhat} choices={[{ value: "full", label: `Full remaining amount (${formatINR(remainingPaise)})` }, { value: "own", label: "My own amount" }]} />
          {what === "own" ? <Input aria-label="Amount to ask for, in rupees" inputMode="decimal" placeholder="₹" value={amount} onChange={(e) => setAmount(e.target.value)} className="text-base tabular-nums sm:text-sm" /> : <p className="text-xs text-muted-foreground">The amount in the reminder follows what remains on that day.</p>}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Date">
              <DatePicker value={date} onChange={setDate} ariaLabel="Date" />
            </Field>
            <Field label="Time">
              <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="text-base sm:text-sm" />
            </Field>
          </div>
          <Field label="How often">
            <RepeatSelect value={repeat} onChange={setRepeat} date={date} />
          </Field>
          <RepeatDays value={repeat} onChange={setRepeat} />
          <SettingCheck checked={sound} onChange={setSound}>
            With sound
          </SettingCheck>
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button type="submit" disabled={busy}>
              Set reminder
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
