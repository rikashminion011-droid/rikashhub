"use client";

import { ChoiceControl } from "@/components/shared/choice-control";
import { LabelListEditor, SettingCheck } from "@/features/life/components/label-list-editor";
import { SaveBar, SectionCard, useSection, type SettingsFormActions } from "@/features/quick-pay/components/settings-sections";
import type { QuickPaySettingsData } from "@/features/quick-pay/settings-model";
import { PRIORITIES, PRIORITY_LABEL, TODO_SORTS, TODO_SORT_LABEL, TODO_VIEWS, TODO_VIEW_LABEL, type TodoSettings } from "../model";

export function TodoSettingsSection({ settings, actions, onSaved }: { settings: TodoSettings; actions: SettingsFormActions; onSaved: (s: QuickPaySettingsData) => void }) {
  const { draft, setDraft, saving, error, dirty, save, reset } = useSection("todo", settings, actions, onSaved);
  return (
    <SectionCard title="To-Do List" description="Categories and their note colours, how notes are sorted and coloured, and the view the page opens on." footer={<SaveBar dirty={dirty} saving={saving} error={error} onSave={save} onReset={reset} />}>
      <LabelListEditor title="Categories (the colour is the note colour)" items={draft.categories} saved={settings.categories} onChange={(categories) => setDraft({ ...draft, categories })} placeholder="New category" />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <p className="text-sm font-semibold">Opens on</p>
          <ChoiceControl label="To-Do opens on" value={draft.defaultView} onChange={(defaultView) => setDraft({ ...draft, defaultView })} choices={TODO_VIEWS.map((v) => ({ value: v, label: TODO_VIEW_LABEL[v] }))} />
        </div>
        <div className="space-y-2">
          <p className="text-sm font-semibold">Sorted by</p>
          <ChoiceControl label="Sorted by" value={draft.sort} onChange={(sort) => setDraft({ ...draft, sort })} choices={TODO_SORTS.map((v) => ({ value: v, label: TODO_SORT_LABEL[v] }))} />
        </div>
        <div className="space-y-2">
          <p className="text-sm font-semibold">Note colour from</p>
          <ChoiceControl label="Note colour from" value={draft.colorBy} onChange={(colorBy) => setDraft({ ...draft, colorBy })} choices={[{ value: "category", label: "Category" }, { value: "priority", label: "Priority" }]} />
        </div>
        <div className="space-y-2">
          <p className="text-sm font-semibold">New tasks are</p>
          <ChoiceControl label="Default priority" value={draft.defaultPriority} onChange={(defaultPriority) => setDraft({ ...draft, defaultPriority })} choices={PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABEL[p] }))} />
        </div>
      </div>
      {draft.colorBy === "priority" ? (
        <div className="flex flex-wrap gap-4">
          {PRIORITIES.map((p) => (
            <label key={p} className="flex items-center gap-2 text-sm">
              <input type="color" value={draft.priorityColors[p]} onChange={(e) => setDraft({ ...draft, priorityColors: { ...draft.priorityColors, [p]: e.target.value } })} className="size-8 cursor-pointer rounded border-0 bg-transparent" />
              {PRIORITY_LABEL[p]}
            </label>
          ))}
        </div>
      ) : null}
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        <SettingCheck checked={draft.showCompleted} onChange={(showCompleted) => setDraft({ ...draft, showCompleted })}>
          Show finished tasks
        </SettingCheck>
        <SettingCheck checked={draft.tilt} onChange={(tilt) => setDraft({ ...draft, tilt })}>
          3D sticky-note look (tilt and lift)
        </SettingCheck>
      </div>
    </SectionCard>
  );
}
