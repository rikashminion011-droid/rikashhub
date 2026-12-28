"use client";

import { SearchSelect } from "@/components/shared/search-select";
import { Plus } from "lucide-react";
import { useState } from "react";
import { ChoiceControl } from "@/components/shared/choice-control";
import { SortableList } from "@/components/shared/sortable-list";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { SettingCheck } from "@/features/life/components/label-list-editor";
import { newLabelId } from "@/features/life/labels";
import { SaveBar, SectionCard, useSection, type SettingsFormActions } from "@/features/quick-pay/components/settings-sections";
import type { QuickPaySettingsData } from "@/features/quick-pay/settings-model";
import { ACTION_KINDS, ACTION_KIND_LABEL, INTERACTIONS, INTERACTION_LABEL, MOTIONS, MOTION_LABEL, type SleepTrackSettings } from "../tracking";

const selectClass = "h-8 rounded-lg border border-input bg-background px-1.5 text-sm";

export function SleepSettingsSection({ settings, actions, onSaved }: { settings: SleepTrackSettings; actions: SettingsFormActions; onSaved: (s: QuickPaySettingsData) => void }) {
  const { draft, setDraft, saving, error, dirty, save, reset } = useSection("sleepTrack", settings, actions, onSaved);
  const [name, setName] = useState("");
  const set = (id: string, patch: Partial<SleepTrackSettings["actions"][number]>) => setDraft({ ...draft, actions: draft.actions.map((a) => (a.id === id ? { ...a, ...patch } : a)) });
  return (
    <SectionCard title="Sleep Tracker" description="The action buttons (what each one means for the night), how they must be pressed, your sleep target and the morning check-in." footer={<SaveBar dirty={dirty} saving={saving} error={error} onSave={save} onReset={reset} />}>
      <div className="space-y-2">
        <p className="text-sm font-semibold">Actions</p>
        <SortableList items={draft.actions.map((a) => ({ id: a.id, label: a.name }))} onChange={(ids) => setDraft({ ...draft, actions: ids.map((id) => draft.actions.find((a) => a.id === id)!) })} />
        <ul className="divide-y rounded-xl border">
          {draft.actions.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-2 px-3 py-1.5">
              <Checkbox aria-label={`${a.name} is shown`} checked={a.enabled} onCheckedChange={(v) => set(a.id, { enabled: v === true })} />
              <input type="color" aria-label={`Colour of ${a.name}`} value={a.color} onChange={(e) => set(a.id, { color: e.target.value })} className="size-7 cursor-pointer rounded border-0 bg-transparent" />
              <Input aria-label={`Name of ${a.name}`} value={a.name} onChange={(e) => set(a.id, { name: e.target.value })} className="h-8 w-44 text-base sm:text-sm" />
              <SearchSelect aria-label={`What ${a.name} means`} value={a.kind} onChange={(e) => set(a.id, { kind: e.target.value as (typeof ACTION_KINDS)[number] })} className={selectClass}>
                {ACTION_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {ACTION_KIND_LABEL[k]}
                  </option>
                ))}
              </SearchSelect>
            </li>
          ))}
        </ul>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            setDraft({ ...draft, actions: [...draft.actions, { id: newLabelId(), name: name.trim(), kind: "note", color: "#64748b", enabled: true }] });
            setName("");
          }}
        >
          <Input aria-label="New action" placeholder="New action, e.g. Took medicine" value={name} onChange={(e) => setName(e.target.value)} className="h-9 w-60 text-base sm:text-sm" />
          <Button type="submit" size="sm" variant="outline">
            <Plus /> Add
          </Button>
        </form>
        <p className="text-xs text-muted-foreground">Actions are turned off rather than deleted, so past nights keep their meaning.</p>
      </div>
      <div className="flex flex-wrap items-end gap-6">
        <div className="space-y-1 text-sm">
          <span className="block font-semibold">Record an action with</span>
          <ChoiceControl label="Record an action with" value={draft.interaction} onChange={(interaction) => setDraft({ ...draft, interaction })} choices={INTERACTIONS.map((i) => ({ value: i, label: INTERACTION_LABEL[i] }))} />
        </div>
        <div className="space-y-1 text-sm">
          <span className="block font-semibold">Movement on the Sleep screen</span>
          <ChoiceControl label="Movement on the Sleep screen" value={draft.motion} onChange={(motion) => setDraft({ ...draft, motion })} choices={MOTIONS.map((m) => ({ value: m, label: MOTION_LABEL[m] }))} />
        </div>
        <label className="space-y-1 text-sm">
          <span className="block font-semibold">Sleep target (hours)</span>
          <Input inputMode="decimal" value={String(draft.targetHours)} onChange={(e) => setDraft({ ...draft, targetHours: Math.min(14, Math.max(3, Number(e.target.value) || 8)) })} className="w-24" />
        </label>
        <label className="space-y-1 text-sm">
          <span className="block font-semibold">Night ends after final wake-up (hours)</span>
          <Input inputMode="decimal" value={String(draft.closeAfterHours)} onChange={(e) => setDraft({ ...draft, closeAfterHours: Math.min(12, Math.max(1, Number(e.target.value) || 4)) })} className="w-24" />
        </label>
      </div>
      <SettingCheck checked={draft.haptics} onChange={(haptics) => setDraft({ ...draft, haptics })}>
        Vibrate a little while sliding (on phones that can)
      </SettingCheck>
      <SettingCheck checked={draft.checkin} onChange={(checkin) => setDraft({ ...draft, checkin })}>
        Ask for a morning check-in (quality, energy, mood)
      </SettingCheck>
    </SectionCard>
  );
}
