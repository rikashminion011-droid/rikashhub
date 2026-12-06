"use client";

import { ChoiceControl } from "@/components/shared/choice-control";
import { LabelListEditor, SettingCheck } from "@/features/life/components/label-list-editor";
import { SaveBar, SectionCard, useSection, type SettingsFormActions } from "@/features/quick-pay/components/settings-sections";
import type { QuickPaySettingsData } from "@/features/quick-pay/settings-model";
import { GRID_DAYS, type HabitsSettings } from "../model";

export function HabitsSettingsSection({ settings, actions, onSaved }: { settings: HabitsSettings; actions: SettingsFormActions; onSaved: (s: QuickPaySettingsData) => void }) {
  const { draft, setDraft, saving, error, dirty, save, reset } = useSection("habits", settings, actions, onSaved);
  return (
    <SectionCard title="Habits" description="Habit categories, how many days the grid shows, and the colour of a done day." footer={<SaveBar dirty={dirty} saving={saving} error={error} onSave={save} onReset={reset} />}>
      <LabelListEditor title="Categories" items={draft.categories} saved={settings.categories} onChange={(categories) => setDraft({ ...draft, categories })} placeholder="New category" />
      <div className="flex flex-wrap items-end gap-6">
        <div className="space-y-1 text-sm">
          <span className="block font-semibold">Grid shows</span>
          <ChoiceControl label="Grid shows" value={String(draft.gridDays)} onChange={(v) => setDraft({ ...draft, gridDays: Number(v) as HabitsSettings["gridDays"] })} choices={GRID_DAYS.map((d) => ({ value: String(d), label: `${d} days` }))} />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="color" value={draft.doneColor} onChange={(e) => setDraft({ ...draft, doneColor: e.target.value })} className="size-8 cursor-pointer rounded border-0 bg-transparent" />
          Done colour
        </label>
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        <SettingCheck checked={draft.showStats} onChange={(showStats) => setDraft({ ...draft, showStats })}>
          Show streaks and completion rates
        </SettingCheck>
        <SettingCheck checked={draft.showArchived} onChange={(showArchived) => setDraft({ ...draft, showArchived })}>
          Show archived habits
        </SettingCheck>
      </div>
    </SectionCard>
  );
}
