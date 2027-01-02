"use client";

import { useEffect, useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { listSoundsAction } from "@/features/hub/actions";
import type { HubRow } from "@/features/hub/model";
import { Field } from "@/features/life/components/fields";
import { SettingCheck } from "@/features/life/components/label-list-editor";
import { SaveBar, SectionCard, useSection, type SettingsFormActions } from "@/features/quick-pay/components/settings-sections";
import type { QuickPaySettingsData } from "@/features/quick-pay/settings-model";
import { NOTIFY_INFO, NOTIFY_KINDS, type NotifyKind, type NotifySettings } from "../model";
import { OwnSounds, SoundPicker } from "./sound-picker";

/** Your own sounds, read when the page opens. */
export function useSounds() {
  const [sounds, setSounds] = useState<HubRow<"sound">[]>([]);
  useEffect(() => {
    void listSoundsAction()
      .then((r) => r.ok && setSounds(r.sounds))
      .catch(() => undefined);
  }, []);
  return [sounds, setSounds] as const;
}

export function NotifySettingsSection({ settings, actions, onSaved }: { settings: NotifySettings; actions: SettingsFormActions; onSaved: (s: QuickPaySettingsData) => void }) {
  const { draft, setDraft, saving, error, dirty, save, reset } = useSection("notify", settings, actions, onSaved);
  const [sounds, setSounds] = useSounds();
  const set = <K extends NotifyKind>(k: K, patch: Partial<NotifySettings[K]>) => setDraft({ ...draft, [k]: { ...draft[k], ...patch } });
  const number = (value: number, onChange: (n: number) => void, max: number) => <Input inputMode="numeric" value={String(value)} onChange={(e) => onChange(Math.min(max, Math.max(0, Math.round(Number(e.target.value)) || 0)))} className="text-base sm:text-sm" />;
  const time = (value: string, onChange: (t: string) => void) => <Input type="time" value={value} onChange={(e) => e.target.value && onChange(e.target.value)} className="text-base sm:text-sm" />;

  const more: Partial<Record<NotifyKind, React.ReactNode>> = {
    planner: (
      <>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Minutes before, when none is chosen">{number(draft.planner.highMinutes, (highMinutes) => set("planner", { highMinutes }), 1440)}</Field>
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          <SettingCheck checked={draft.planner.medium} onChange={(medium) => set("planner", { medium })}>
            Medium priority also notifies
          </SettingCheck>
          <SettingCheck checked={draft.planner.low} onChange={(low) => set("planner", { low })}>
            Low priority also notifies
          </SettingCheck>
        </div>
      </>
    ),
    todo: (
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <SettingCheck checked={draft.todo.eveningOn} onChange={(eveningOn) => set("todo", { eveningOn })}>
            End of the day: what is not done
          </SettingCheck>
          {time(draft.todo.evening, (evening) => set("todo", { evening }))}
        </div>
        <div className="space-y-1.5">
          <SettingCheck checked={draft.todo.morningOn} onChange={(morningOn) => set("todo", { morningOn })}>
            Morning: what is on today
          </SettingCheck>
          {time(draft.todo.morning, (morning) => set("todo", { morning }))}
        </div>
      </div>
    ),
    schedule: (
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <SettingCheck checked={draft.schedule.dayBefore} onChange={(dayBefore) => set("schedule", { dayBefore })}>
            Also on the day before, at
          </SettingCheck>
          {time(draft.schedule.time, (t) => set("schedule", { time: t }))}
        </div>
      </div>
    ),
    emi: (
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Days before">{number(draft.emi.daysBefore, (daysBefore) => set("emi", { daysBefore }), 15)}</Field>
        <Field label="Time">{time(draft.emi.time, (t) => set("emi", { time: t }))}</Field>
      </div>
    ),
    milestones: (
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Days before the finish date">{number(draft.milestones.daysBefore, (daysBefore) => set("milestones", { daysBefore }), 30)}</Field>
        <Field label="Time">{time(draft.milestones.time, (t) => set("milestones", { time: t }))}</Field>
      </div>
    ),
  };

  return (
    <SectionCard title="Notifications" description="Every kind in one place, for the phone app and the computer. A browser shows them only while My Hub is open; the phone app also while it is closed." footer={<SaveBar dirty={dirty} saving={saving} error={error} onSave={save} onReset={reset} />}>
      <OwnSounds sounds={sounds} onChange={setSounds} />
      <ul className="space-y-3">
        {NOTIFY_KINDS.map((k) => {
          const d = draft[k];
          return (
            <li key={k} className="space-y-3 rounded-xl border p-3">
              <label className="flex items-start gap-2.5">
                <Checkbox checked={d.on} onCheckedChange={(v) => set(k, { on: v === true })} className="mt-0.5" />
                <span>
                  <span className="block text-sm font-semibold">{NOTIFY_INFO[k].label}</span>
                  <span className="block text-xs text-muted-foreground">{NOTIFY_INFO[k].about}</span>
                </span>
              </label>
              {d.on ? (
                <div className="space-y-3 sm:pl-7">
                  <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                    <SettingCheck checked={d.popup} onChange={(popup) => set(k, { popup })}>
                      Pop-up
                    </SettingCheck>
                    <SettingCheck checked={d.vibrate} onChange={(vibrate) => set(k, { vibrate })}>
                      Vibrate (phone)
                    </SettingCheck>
                    <div className="w-full sm:w-64">
                      <SoundPicker label={`Sound of ${NOTIFY_INFO[k].label}`} value={d.sound} onChange={(sound) => set(k, { sound })} own={sounds} />
                    </div>
                  </div>
                  {more[k]}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-muted-foreground">Alarms and Quick Naps have their own sounds in Sleep Tracker. Challenges have theirs in Settings › Challenges.</p>
    </SectionCard>
  );
}
