"use client";

import { X } from "lucide-react";
import { useState } from "react";
import { ChoiceControl } from "@/components/shared/choice-control";
import { Input } from "@/components/ui/input";
import { LabelListEditor, SettingCheck } from "@/features/life/components/label-list-editor";
import { SaveBar, SectionCard, useSection, type SettingsFormActions } from "@/features/quick-pay/components/settings-sections";
import type { QuickPaySettingsData } from "@/features/quick-pay/settings-model";
import { NUTRIENTS, NUTRIENT_LABEL, NUTRIENT_UNIT, type CaloriesSettings } from "../model";

export function CaloriesSettingsSection({ settings, actions, onSaved }: { settings: CaloriesSettings; actions: SettingsFormActions; onSaved: (s: QuickPaySettingsData) => void }) {
  const { draft, setDraft, saving, error, dirty, save, reset } = useSection("calories", settings, actions, onSaved);
  const [unit, setUnit] = useState("");
  return (
    <SectionCard title="Calories" description="Meal sessions, units, daily targets and what the diary shows. Food values come only from your own library." footer={<SaveBar dirty={dirty} saving={saving} error={error} onSave={save} onReset={reset} />}>
      <LabelListEditor title="Meal sessions" items={draft.sessions} saved={settings.sessions} onChange={(sessions) => setDraft({ ...draft, sessions })} placeholder="New session, e.g. Pre-workout" />
      <div className="space-y-2">
        <p className="text-sm font-semibold">Daily targets (0 = no target)</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {NUTRIENTS.map((k) => (
            <label key={k} className="space-y-1 text-xs">
              <span className="text-muted-foreground">
                {NUTRIENT_LABEL[k]} ({NUTRIENT_UNIT[k]})
              </span>
              <Input inputMode="decimal" value={String(draft.targets[k])} onChange={(e) => setDraft({ ...draft, targets: { ...draft.targets, [k]: Math.max(0, Number(e.target.value) || 0) } })} className="text-base sm:text-sm" />
            </label>
          ))}
        </div>
      </div>
      <div className="space-y-2">
        <p className="text-sm font-semibold">Units</p>
        <div className="flex flex-wrap items-center gap-1.5">
          {draft.units.map((u) => (
            <span key={u} className="flex items-center gap-1 rounded-full border bg-muted/40 py-0.5 pr-1 pl-3 text-sm">
              {u}
              {draft.units.length > 1 ? (
                <button type="button" aria-label={`Remove ${u}`} onClick={() => setDraft({ ...draft, units: draft.units.filter((x) => x !== u) })} className="rounded-full p-1 text-muted-foreground hover:text-destructive">
                  <X className="size-3" />
                </button>
              ) : null}
            </span>
          ))}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const u = unit.trim();
              if (!u || draft.units.includes(u)) return;
              setDraft({ ...draft, units: [...draft.units, u] });
              setUnit("");
            }}
          >
            <Input aria-label="New unit" placeholder="New unit, e.g. bowl" value={unit} onChange={(e) => setUnit(e.target.value)} className="h-8 w-40 text-base sm:text-sm" />
          </form>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-6">
        <div className="space-y-1 text-sm">
          <span className="block font-semibold">Date cards</span>
          <ChoiceControl label="Date cards" value={String(draft.stripDays)} onChange={(v) => setDraft({ ...draft, stripDays: v === "14" ? 14 : 7 })} choices={[{ value: "7", label: "7 days" }, { value: "14", label: "14 days" }]} />
        </div>
        <SettingCheck checked={draft.showMacros} onChange={(showMacros) => setDraft({ ...draft, showMacros })}>
          Show protein, carbs, fat and fibre
        </SettingCheck>
      </div>
    </SectionCard>
  );
}
