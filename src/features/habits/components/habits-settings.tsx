"use client";

import { LabelListEditor, SettingCheck } from "@/features/life/components/label-list-editor";
import { SaveBar, SectionCard, useSection, type SettingsFormActions } from "@/features/quick-pay/components/settings-sections";
import type { QuickPaySettingsData } from "@/features/quick-pay/settings-model";
import type { HabitsSettings } from "../model";

export function HabitsSettingsSection({ settings, actions, onSaved }: { settings: HabitsSettings; actions: SettingsFormActions; onSaved: (s: QuickPaySettingsData) => void }) {
  const { draft, setDraft, saving, error, dirty, save, reset } = useSection("habits", settings, actions, onSaved);
  return (
    <SectionCard title="Challenges" description="Task categories, and the colour of a done day." footer={<SaveBar dirty={dirty} saving={saving} error={error} onSave={save} onReset={reset} />}>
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
    </SectionCard>
  );
}
