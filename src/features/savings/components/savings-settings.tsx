"use client";

import { X } from "lucide-react";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { LabelListEditor, SettingCheck } from "@/features/life/components/label-list-editor";
import { SaveBar, SectionCard, useSection, type SettingsFormActions } from "@/features/quick-pay/components/settings-sections";
import type { QuickPaySettingsData } from "@/features/quick-pay/settings-model";
import { SAVINGS_METRICS, SAVINGS_METRIC_LABEL, type SavingsSettings } from "../model";

export function SavingsSettingsSection({ settings, actions, onSaved }: { settings: SavingsSettings; actions: SettingsFormActions; onSaved: (s: QuickPaySettingsData) => void }) {
  const { draft, setDraft, saving, error, dirty, save, reset } = useSection("savings", settings, actions, onSaved);
  const [word, setWord] = useState("");
  return (
    <SectionCard title="My Savings" description="Goal categories, which money into a linked bank account counts for its goals, and what each goal card shows." footer={<SaveBar dirty={dirty} saving={saving} error={error} onSave={save} onReset={reset} />}>
      <LabelListEditor title="Goal categories" items={draft.categories} saved={settings.categories} onChange={(categories) => setDraft({ ...draft, categories })} placeholder="New category" />
      <div className="space-y-2">
        <p className="text-sm font-semibold">Counted automatically from a linked account</p>
        <SettingCheck checked={draft.rules.credits} onChange={(credits) => setDraft({ ...draft, rules: { ...draft.rules, credits } })}>
          Credits into the account
        </SettingCheck>
        <SettingCheck checked={draft.rules.transfers} onChange={(transfers) => setDraft({ ...draft, rules: { ...draft.rules, transfers } })}>
          Self transfers into the account
        </SettingCheck>
        <p className="text-xs text-muted-foreground">Only these words (leave empty to count every matching transaction):</p>
        <div className="flex flex-wrap items-center gap-1.5">
          {draft.rules.keywords.map((k) => (
            <span key={k} className="flex items-center gap-1 rounded-full border bg-muted/40 py-0.5 pr-1 pl-3 text-sm">
              {k}
              <button type="button" aria-label={`Remove ${k}`} onClick={() => setDraft({ ...draft, rules: { ...draft.rules, keywords: draft.rules.keywords.filter((x) => x !== k) } })} className="rounded-full p-1 text-muted-foreground hover:text-destructive">
                <X className="size-3" />
              </button>
            </span>
          ))}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const w = word.trim();
              if (!w || draft.rules.keywords.includes(w)) return;
              setDraft({ ...draft, rules: { ...draft.rules, keywords: [...draft.rules.keywords, w] } });
              setWord("");
            }}
          >
            <Input aria-label="New keyword" placeholder="Add a word, e.g. savings" value={word} onChange={(e) => setWord(e.target.value)} className="h-8 w-52 text-base sm:text-sm" />
          </form>
        </div>
      </div>
      <div className="space-y-2">
        <p className="text-sm font-semibold">Shown on each goal</p>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {SAVINGS_METRICS.filter((m) => m !== "saved").map((m) => (
            <SettingCheck key={m} checked={draft.metrics[m]} onChange={(v) => setDraft({ ...draft, metrics: { ...draft.metrics, [m]: v } })}>
              {SAVINGS_METRIC_LABEL[m]}
            </SettingCheck>
          ))}
        </div>
        <SettingCheck checked={draft.showArchived} onChange={(showArchived) => setDraft({ ...draft, showArchived })}>
          Show archived goals
        </SettingCheck>
      </div>
    </SectionCard>
  );
}
