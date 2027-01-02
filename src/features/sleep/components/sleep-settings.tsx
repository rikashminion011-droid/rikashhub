"use client";

import { SearchSelect } from "@/components/shared/search-select";
import { Plus, X } from "lucide-react";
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
import { useSounds } from "@/features/notify/components/notify-settings";
import { SoundPicker } from "@/features/notify/components/sound-picker";
import { ACTION_KINDS, FOUR, FOUR_ABOUT, ACTION_KIND_LABEL, INTERACTIONS, INTERACTION_LABEL, MOTIONS, MOTION_LABEL, type SleepTrackSettings } from "../tracking";

const selectClass = "h-8 rounded-lg border border-input bg-background px-1.5 text-sm";

export function SleepSettingsSection({ settings, actions, onSaved }: { settings: SleepTrackSettings; actions: SettingsFormActions; onSaved: (s: QuickPaySettingsData) => void }) {
  const { draft, setDraft, saving, error, dirty, save, reset } = useSection("sleepTrack", settings, actions, onSaved);
  const [name, setName] = useState("");
  const [napLength, setNapLength] = useState("");
  const [sounds] = useSounds();
  const set = (id: string, patch: Partial<SleepTrackSettings["actions"][number]>) => setDraft({ ...draft, actions: draft.actions.map((a) => (a.id === id ? { ...a, ...patch } : a)) });
  return (
    <SectionCard title="Sleep Tracker" description="The action buttons (what each one means for the night), how they must be pressed, your sleep target and the morning check-in." footer={<SaveBar dirty={dirty} saving={saving} error={error} onSave={save} onReset={reset} />}>
      <div className="space-y-3">
        <SettingCheck checked={draft.four.on} onChange={(on) => setDraft({ ...draft, four: { ...draft.four, on } })}>
          Four buttons only
        </SettingCheck>
        {draft.four.on ? (
          <ul className="grid gap-3 sm:grid-cols-2">
            {FOUR.map((b) => (
              <li key={b} className="space-y-1">
                <Input aria-label={`Name of the button that ${FOUR_ABOUT[b].toLowerCase()}`} maxLength={40} value={draft.four[b]} onChange={(e) => setDraft({ ...draft, four: { ...draft.four, [b]: e.target.value } })} className="text-base sm:text-sm" />
                <p className="text-xs text-muted-foreground">{FOUR_ABOUT[b]}</p>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <div className="space-y-2">
        <p className="text-sm font-semibold">Quick Nap lengths, in minutes</p>
        <div className="flex flex-wrap items-center gap-1.5">
          {draft.nap.minutes.map((m) => (
            <span key={m} className="flex items-center gap-1 rounded-full border bg-muted/40 py-0.5 pr-1 pl-3 text-sm">
              {m}
              {draft.nap.minutes.length > 1 ? (
                <button type="button" aria-label={`Remove ${m} minutes`} onClick={() => setDraft({ ...draft, nap: { ...draft.nap, minutes: draft.nap.minutes.filter((x) => x !== m) } })} className="rounded-full p-1 text-muted-foreground hover:text-destructive">
                  <X className="size-3" />
                </button>
              ) : null}
            </span>
          ))}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const m = Math.round(Number(napLength));
              if (!m || m < 1 || m > 300 || draft.nap.minutes.includes(m) || draft.nap.minutes.length >= 8) return;
              setDraft({ ...draft, nap: { ...draft.nap, minutes: [...draft.nap.minutes, m].sort((a, b) => a - b) } });
              setNapLength("");
            }}
          >
            <Input aria-label="New nap length, in minutes" inputMode="numeric" placeholder="e.g. 25" value={napLength} onChange={(e) => setNapLength(e.target.value)} className="h-8 w-28 text-base sm:text-sm" />
          </form>
        </div>
        <div className="max-w-xs">
          <SoundPicker label="Sound of a Quick Nap" none={false} value={draft.nap.sound} onChange={(sound) => setDraft({ ...draft, nap: { ...draft.nap, sound } })} own={sounds} />
        </div>
      </div>
      <div className="space-y-2">
        <p className="text-sm font-semibold">{draft.four.on ? "All actions (used when Four buttons only is off)" : "Actions"}</p>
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
