"use client";

import { SearchSelect } from "@/components/shared/search-select";
import { AlarmClock, Bell, BellOff, Pencil, Plus, Repeat2, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ChoiceControl } from "@/components/shared/choice-control";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Empty, selectClass } from "@/features/life/components/fields";
import { LabelDot } from "@/features/life/components/label-list-editor";
import { formatDay, formatTime } from "@/features/life/dates";
import { labelOf } from "@/features/life/labels";
import type { LifeResult } from "@/features/life/result";
import { istDateOf, istTimeOf } from "@/features/quick-pay/datetime";
import { cn } from "@/lib/utils";
import { REMINDER_VIEWS, REMINDER_VIEW_LABEL, REPEAT_LABEL, alertAt, inView, reminderState, snoozeLabel, type ReminderRow, type ReminderView, type RemindersSettings } from "../model";
import { ReminderDialog } from "./reminder-dialog";

type Act = (raw: unknown) => Promise<LifeResult<{ reminders: ReminderRow[] }>>;
export interface ReminderActions {
  save: Act;
  remove: Act;
  complete: Act;
  snooze: Act;
  dismiss: Act;
}

export function RemindersView({ now: nowIso, settings, initial, actions }: { now: string; settings: RemindersSettings; initial: ReminderRow[]; actions: ReminderActions }) {
  const [reminders, setReminders] = useState(initial);
  const [view, setView] = useState<ReminderView>(settings.defaultView);
  const [category, setCategory] = useState("");
  const [editing, setEditing] = useState<ReminderRow | "new" | null>(null);
  const [now, setNow] = useState(() => new Date(nowIso));
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">("unsupported");
  const today = istDateOf(now);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    // Read after the first render, so the server and browser render the same page.
    const read = setTimeout(() => setPermission(typeof Notification === "undefined" ? "unsupported" : Notification.permission), 0);
    return () => {
      clearInterval(t);
      clearTimeout(read);
    };
  }, []);

  async function run(act: Act, raw: unknown, ok?: string): Promise<string | null> {
    const result = await act(raw);
    if (!result.ok) {
      toast.error(result.error);
      return result.error;
    }
    setReminders(result.reminders);
    if (ok) toast.success(ok);
    return null;
  }

  const shown = reminders
    .filter((r) => inView(r, view, now) && (!category || r.categoryId === category))
    .sort((a, b) => (view === "completed" ? (b.completedAt ?? "").localeCompare(a.completedAt ?? "") : alertAt(a).localeCompare(alertAt(b))));
  const groups = new Map<string, ReminderRow[]>();
  for (const r of shown) {
    const d = istDateOf(new Date(view === "completed" && r.completedAt ? r.completedAt : alertAt(r)));
    groups.set(d, [...(groups.get(d) ?? []), r]);
  }
  const overdue = reminders.filter((r) => reminderState(r, now) === "overdue").length;

  return (
    <>
      <PageHeader
        title="Reminders"
        actions={
          <>
            {permission === "default" && settings.browserNotifications ? (
              <Button variant="outline" onClick={async () => setPermission(await Notification.requestPermission())}>
                <Bell /> Allow notifications
              </Button>
            ) : null}
            <Button onClick={() => setEditing("new")}>
              <Plus /> New reminder
            </Button>
          </>
        }
      />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <ChoiceControl<ReminderView> label="Show" value={view} onChange={setView} choices={REMINDER_VIEWS.map((v) => ({ value: v, label: v === "overdue" && overdue ? `Overdue (${overdue})` : REMINDER_VIEW_LABEL[v] }))} />
        <SearchSelect aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)} className={cn(selectClass, "w-auto")}>
          <option value="">All categories</option>
          {settings.categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </SearchSelect>
        {permission === "denied" ? <span className="text-xs text-muted-foreground">Browser notifications are blocked; reminders still pop up inside the app.</span> : null}
      </div>
      {shown.length === 0 ? (
        <Empty>{view === "today" ? "Nothing to be reminded of today." : "No reminders here."}</Empty>
      ) : (
        <div className="space-y-4">
          {[...groups].map(([date, list]) => (
            <section key={date}>
              <h2 className={cn("mb-1.5 text-sm font-semibold", date < today && view !== "completed" && "text-destructive")}>{date === today ? "Today" : formatDay(date)}</h2>
              <ul className="divide-y rounded-xl border bg-card">
                {list.map((r) => (
                  <ReminderItem key={r.id} r={r} now={now} settings={settings} run={run} actions={actions} onEdit={() => setEditing(r)} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
      <ReminderDialog
        key={editing === "new" ? "new" : (editing?.id ?? "none")}
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        reminder={editing === "new" ? null : editing}
        settings={settings}
        today={today}
        onSave={async (raw) => {
          const err = await run(actions.save, raw, "Reminder saved.");
          if (!err) setEditing(null);
          return err;
        }}
      />
    </>
  );
}

function ReminderItem({ r, now, settings, run, actions, onEdit }: { r: ReminderRow; now: Date; settings: RemindersSettings; run: (a: Act, raw: unknown, ok?: string) => Promise<string | null>; actions: ReminderActions; onEdit: () => void }) {
  const state = reminderState(r, now);
  const cat = labelOf(settings.categories, r.categoryId);
  const at = new Date(alertAt(r));
  return (
    <li className="flex items-start gap-3 px-3 py-2">
      <Checkbox className="mt-1" aria-label={`${r.title} done`} checked={r.status === "COMPLETED"} onCheckedChange={(v) => void run(actions.complete, { reminderId: r.id, done: v === true }, v === true ? (r.repeat !== "NONE" ? "Done. Moved to the next time." : "Done.") : undefined)} />
      <div className="min-w-0 flex-1">
        <p className={cn("font-medium", r.status === "COMPLETED" && "text-muted-foreground line-through")}>{r.title}</p>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
          <span className={cn(state === "overdue" && "font-semibold text-destructive")}>{formatTime(istTimeOf(at))}</span>
          {r.snoozedUntil && r.status === "ACTIVE" ? <span className="flex items-center gap-1"><AlarmClock className="size-3" /> snoozed</span> : null}
          {r.repeat !== "NONE" ? <span className="flex items-center gap-1"><Repeat2 className="size-3" /> {REPEAT_LABEL[r.repeat]}</span> : null}
          {!r.remindMe ? <span className="flex items-center gap-1"><BellOff className="size-3" /> no pop-up</span> : null}
          {cat ? <span className="flex items-center gap-1"><LabelDot color={cat.color} /> {cat.name}</span> : null}
        </p>
        {r.description ? <p className="mt-0.5 text-sm text-muted-foreground">{r.description}</p> : null}
      </div>
      {r.status === "ACTIVE" ? (
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button size="icon-sm" variant="ghost" aria-label={`Snooze ${r.title}`} />}>
            <AlarmClock />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {settings.snoozeMinutes.map((m) => (
              <DropdownMenuItem key={m} onClick={() => void run(actions.snooze, { reminderId: r.id, minutes: m }, `Snoozed for ${snoozeLabel(m)}.`)}>
                Snooze {snoozeLabel(m)}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
      <Button size="icon-sm" variant="ghost" aria-label={`Edit ${r.title}`} onClick={onEdit}>
        <Pencil />
      </Button>
      <Button size="icon-sm" variant="ghost" aria-label={`Delete ${r.title}`} onClick={() => void run(actions.remove, { reminderId: r.id }, "Reminder deleted.")}>
        <Trash2 />
      </Button>
    </li>
  );
}
