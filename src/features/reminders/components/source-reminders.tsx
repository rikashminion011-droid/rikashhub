"use client";

import { Bell, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatDay, formatTime } from "@/features/life/dates";
import { istDateOf, istTimeOf } from "@/features/quick-pay/datetime";
import { deleteReminderAction, saveReminderAction } from "../actions";
import { alertAt, repeatLabel, type ReminderInput, type ReminderRow, type RemindersSettings } from "../model";
import { ReminderDialog } from "./reminder-dialog";

/** The reminders of one record (a credit portal): listed beside it, with Add, Edit and Delete. */
export function SourceReminders({ initial, source, preset, settings, today, title = "Reminders" }: { initial: ReminderRow[]; source: { type: "credit"; id: string }; preset: Partial<ReminderInput>; settings: RemindersSettings; today: string; title?: string }) {
  const [rows, setRows] = useState(initial);
  const [editing, setEditing] = useState<ReminderRow | "new" | null>(null);
  const mine = (list: ReminderRow[]) => list.filter((r) => r.sourceType === source.type && r.sourceId === source.id);
  return (
    <section className="rounded-2xl border bg-card p-3" aria-label={title}>
      <div className="flex items-center gap-2">
        <Bell className="size-4 text-primary" aria-hidden />
        <h2 className="mr-auto text-sm font-semibold">{title}</h2>
        <Button type="button" size="sm" variant="outline" onClick={() => setEditing("new")}>
          <Plus /> Add reminder
        </Button>
      </div>
      {rows.length ? (
        <ul className="mt-2 divide-y text-sm">
          {rows.map((r) => {
            const at = new Date(alertAt(r));
            return (
              <li key={r.id} className="flex items-center gap-2 py-1.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{r.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {r.status === "COMPLETED" ? "Done" : `${formatDay(istDateOf(at))}, ${formatTime(istTimeOf(at))}`} · {repeatLabel(r.repeat)}
                  </p>
                </div>
                <Button type="button" size="icon-sm" variant="ghost" aria-label={`Change ${r.title}`} onClick={() => setEditing(r)}>
                  <Pencil />
                </Button>
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-label={`Delete ${r.title}`}
                  onClick={async () => {
                    const res = await deleteReminderAction({ reminderId: r.id });
                    if (!res.ok) return void toast.error(res.error);
                    setRows(mine(res.reminders));
                    toast.success("Reminder deleted.");
                  }}
                >
                  <Trash2 />
                </Button>
              </li>
            );
          })}
        </ul>
      ) : null}
      {editing ? (
        <ReminderDialog
          open
          onOpenChange={(o) => !o && setEditing(null)}
          reminder={editing === "new" ? null : editing}
          preset={{ ...preset, sourceType: source.type, sourceId: source.id }}
          settings={settings}
          today={today}
          onSave={async (raw) => {
            const res = await saveReminderAction(raw);
            if (!res.ok) return res.error;
            setRows(mine(res.reminders));
            setEditing(null);
            toast.success("Reminder saved.");
            return null;
          }}
        />
      ) : null}
    </section>
  );
}
