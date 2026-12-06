"use client";

import { ChoiceControl } from "@/components/shared/choice-control";
import { Input } from "@/components/ui/input";
import { LabelListEditor, SettingCheck } from "@/features/life/components/label-list-editor";
import { SaveBar, SectionCard, useSection, type SettingsFormActions } from "@/features/quick-pay/components/settings-sections";
import type { QuickPaySettingsData } from "@/features/quick-pay/settings-model";
import type { PlannerSettings } from "../model";

export function PlannerSettingsSection({ settings, actions, onSaved }: { settings: PlannerSettings; actions: SettingsFormActions; onSaved: (s: QuickPaySettingsData) => void }) {
  const { draft, setDraft, saving, error, dirty, save, reset } = useSection("planner", settings, actions, onSaved);
  return (
    <SectionCard title="Daily Planner" description="Activity categories, the hours the timeline shows, and what appears beside it." footer={<SaveBar dirty={dirty} saving={saving} error={error} onSave={save} onReset={reset} />}>
      <LabelListEditor title="Activity categories" items={draft.categories} saved={settings.categories} onChange={(categories) => setDraft({ ...draft, categories })} placeholder="New category" />
      <div className="flex flex-wrap items-end gap-4">
        <label className="space-y-1 text-sm">
          <span className="block font-semibold">Day starts</span>
          <Input type="time" value={draft.dayStart} onChange={(e) => setDraft({ ...draft, dayStart: e.target.value })} className="w-32" />
        </label>
        <label className="space-y-1 text-sm">
          <span className="block font-semibold">Day ends</span>
          <Input type="time" value={draft.dayEnd} onChange={(e) => setDraft({ ...draft, dayEnd: e.target.value })} className="w-32" />
        </label>
        <div className="space-y-1 text-sm">
          <span className="block font-semibold">Timeline rows</span>
          <ChoiceControl label="Timeline rows" value={String(draft.slotMinutes)} onChange={(v) => setDraft({ ...draft, slotMinutes: v === "30" ? 30 : 60 })} choices={[{ value: "60", label: "Every hour" }, { value: "30", label: "Every 30 min" }]} />
        </div>
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        <SettingCheck checked={draft.showTodos} onChange={(showTodos) => setDraft({ ...draft, showTodos })}>
          Show the day&apos;s To-Do tasks
        </SettingCheck>
        <SettingCheck checked={draft.showReminders} onChange={(showReminders) => setDraft({ ...draft, showReminders })}>
          Show the day&apos;s reminders
        </SettingCheck>
        <SettingCheck checked={draft.defaultRemind !== null} onChange={(v) => setDraft({ ...draft, defaultRemind: v ? 10 : null })}>
          New activities get a reminder 10 minutes before
        </SettingCheck>
      </div>
    </SectionCard>
  );
}
