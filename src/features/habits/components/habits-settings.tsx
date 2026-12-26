"use client";

import { Plus, X } from "lucide-react";
import { SearchSelect } from "@/components/shared/search-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, selectClass } from "@/features/life/components/fields";
import { LabelListEditor, SettingCheck } from "@/features/life/components/label-list-editor";
import { SaveBar, SectionCard, useSection, type SettingsFormActions } from "@/features/quick-pay/components/settings-sections";
import type { QuickPaySettingsData } from "@/features/quick-pay/settings-model";
import { WEEKDAY_SHORT } from "@/features/life/dates";
import { cn } from "@/lib/utils";
import { MAX_NOTIFY_TIMES, NOTIFY_SOUNDS, NOTIFY_SOUND_LABEL, type HabitsSettings, type NotifySound } from "../model";

export function HabitsSettingsSection({ settings, actions, onSaved }: { settings: HabitsSettings; actions: SettingsFormActions; onSaved: (s: QuickPaySettingsData) => void }) {
  const { draft, setDraft, saving, error, dirty, save, reset } = useSection("habits", settings, actions, onSaved);
  const { notify } = draft;
  const setNotify = (change: Partial<HabitsSettings["notify"]>) => setDraft({ ...draft, notify: { ...notify, ...change } });
  return (
    <SectionCard title="Challenges" description="Task categories, the colour of a done day, and notifications on your phone." footer={<SaveBar dirty={dirty} saving={saving} error={error} onSave={save} onReset={reset} />}>
      <LabelListEditor title="Categories" items={draft.categories} saved={settings.categories} onChange={(categories) => setDraft({ ...draft, categories })} placeholder="New category" />
      <div className="flex flex-wrap items-end gap-6">
        <label className="flex items-center gap-2 text-sm">
          <input type="color" value={draft.doneColor} onChange={(e) => setDraft({ ...draft, doneColor: e.target.value })} className="size-8 cursor-pointer rounded border-0 bg-transparent" />
          Done colour
        </label>
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        <SettingCheck checked={draft.showArchived} onChange={(showArchived) => setDraft({ ...draft, showArchived })}>
          Show archived challenges and tasks
        </SettingCheck>
      </div>
      <div className="space-y-3">
        <p className="text-sm font-semibold">Notifications</p>
        <SettingCheck checked={notify.enabled} onChange={(enabled) => setNotify({ enabled })}>
          Remind me of the tasks left in each challenge at
        </SettingCheck>
        <div className="flex flex-wrap items-center gap-2">
          {notify.times.map((t, i) => (
            <span key={i} className="flex items-center gap-0.5">
              <Input type="time" disabled={!notify.enabled} aria-label={`Notification time ${i + 1}`} value={t} onChange={(e) => setNotify({ times: notify.times.map((x, j) => (j === i ? e.target.value : x)) })} className="w-32 text-base sm:text-sm" />
              {notify.times.length > 1 ? (
                <Button type="button" size="icon-sm" variant="ghost" disabled={!notify.enabled} aria-label={`Remove notification time ${i + 1}`} onClick={() => setNotify({ times: notify.times.filter((_, j) => j !== i) })}>
                  <X />
                </Button>
              ) : null}
            </span>
          ))}
          {notify.times.length < MAX_NOTIFY_TIMES ? (
            <Button type="button" size="sm" variant="outline" disabled={!notify.enabled} onClick={() => setNotify({ times: [...notify.times, ["20:00", "08:00", "13:00", "22:00", "18:00"].find((t) => !notify.times.includes(t)) ?? "12:00"] })}>
              <Plus /> Add a time
            </Button>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Days with notifications">
          {WEEKDAY_SHORT.map((name, day) => {
            const on = notify.weekdays.includes(day);
            return (
              <button
                key={name}
                type="button"
                disabled={!notify.enabled}
                aria-pressed={on}
                onClick={() => setNotify({ weekdays: on ? notify.weekdays.filter((d) => d !== day) : [...notify.weekdays, day].sort() })}
                className={cn("h-9 min-w-12 rounded-lg border px-2 text-sm disabled:opacity-50", on ? "border-transparent bg-primary text-primary-foreground" : "hover:bg-muted")}
              >
                {name}
              </button>
            );
          })}
        </div>
        <Field label="Sound" className="max-w-xs [&>span]:block">
          <SearchSelect value={notify.sound} disabled={!notify.enabled} aria-label="Notification sound" onChange={(e) => setNotify({ sound: e.target.value as NotifySound })} className={selectClass}>
            {NOTIFY_SOUNDS.map((s) => (
              <option key={s} value={s}>
                {NOTIFY_SOUND_LABEL[s]}
              </option>
            ))}
          </SearchSelect>
        </Field>
        <p className="text-xs text-muted-foreground">These ring in the My Hub phone app (1.1 or newer), also when it is closed. A challenge already done that day stays quiet.</p>
      </div>
    </SectionCard>
  );
}
