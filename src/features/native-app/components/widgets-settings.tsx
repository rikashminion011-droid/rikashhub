"use client";

import { ChoiceControl } from "@/components/shared/choice-control";
import { SortableList } from "@/components/shared/sortable-list";
import { Button } from "@/components/ui/button";
import { SettingCheck } from "@/features/life/components/label-list-editor";
import { SaveBar, SectionCard, useSection, type SettingsFormActions } from "@/features/quick-pay/components/settings-sections";
import type { QuickPaySettingsData } from "@/features/quick-pay/settings-model";
import { withFour } from "@/features/sleep/tracking";
import { useState } from "react";
import type { PhoneWidget } from "../phone";
import { DueWidgetSettingsSection } from "./due-widget-settings";
import { SleepWidgetSettingsSection } from "./sleep-widget-settings";
import { WidgetStudio } from "./widget-studio";

const KINDS: { value: PhoneWidget; label: string }[] = [
  { value: "balance", label: "Balances" },
  { value: "savings", label: "My Savings" },
  { value: "payment", label: "Payment" },
  { value: "due", label: "Monthly Due" },
  { value: "sleep", label: "Sleep" },
  { value: "food", label: "Food" },
];

/** Settings > Widgets: each home-screen widget of the phone app, its sizes, how it is used, and what it shows. */
export function WidgetsSettingsSection({ settings, accounts, actions, onSaved }: { settings: QuickPaySettingsData; accounts: { id: string; label: string }[]; actions: SettingsFormActions; onSaved: (s: QuickPaySettingsData) => void }) {
  const [kind, setKind] = useState<PhoneWidget>("balance");
  const names = settings.balanceWidget.accountIds.flatMap((id) => accounts.find((a) => a.id === id)?.label ?? []);
  return (
    <div className="space-y-4">
      <ChoiceControl label="Widget" value={kind} onChange={setKind} choices={KINDS} />
      <WidgetStudio key={kind} kind={kind} lines={kind === "balance" ? names : undefined} />
      {kind === "balance" ? <BalanceSection settings={settings.balanceWidget} accounts={accounts} actions={actions} onSaved={onSaved} /> : null}
      {kind === "savings" ? <SavingsSection settings={settings.savingsWidget} actions={actions} onSaved={onSaved} /> : null}
      {kind === "due" ? <DueWidgetSettingsSection settings={settings.dueWidget} actions={actions} onSaved={onSaved} /> : null}
      {kind === "sleep" ? <SleepWidgetSettingsSection settings={settings.sleepWidget} sleepActions={withFour(settings.sleepTrack).actions} actions={actions} onSaved={onSaved} /> : null}
    </div>
  );
}

function BalanceSection({ settings, accounts, actions, onSaved }: { settings: QuickPaySettingsData["balanceWidget"]; accounts: { id: string; label: string }[]; actions: SettingsFormActions; onSaved: (s: QuickPaySettingsData) => void }) {
  const { draft, setDraft, saving, error, dirty, save, reset } = useSection("balanceWidget", settings, actions, onSaved);
  const chosen = draft.accountIds.flatMap((id) => accounts.find((a) => a.id === id) ?? []);
  const rest = accounts.filter((a) => !draft.accountIds.includes(a.id));
  return (
    <SectionCard title="Accounts on the widget" description="Drag them into the order you want. With none chosen, it shows the same accounts as Monthly Due." footer={<SaveBar dirty={dirty} saving={saving} error={error} onSave={save} onReset={reset} />}>
      <SortableList items={chosen} emptyText="None chosen: the accounts of Monthly Due show." onChange={(accountIds) => setDraft({ accountIds })} onRemove={(id) => setDraft({ accountIds: draft.accountIds.filter((x) => x !== id) })} />
      {rest.length ? (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Add an account">
          {rest.map((a) => (
            <Button key={a.id} type="button" size="sm" variant="outline" onClick={() => setDraft({ accountIds: [...chosen.map((c) => c.id), a.id] })}>
              + {a.label}
            </Button>
          ))}
        </div>
      ) : null}
    </SectionCard>
  );
}

function SavingsSection({ settings, actions, onSaved }: { settings: QuickPaySettingsData["savingsWidget"]; actions: SettingsFormActions; onSaved: (s: QuickPaySettingsData) => void }) {
  const { draft, setDraft, saving, error, dirty, save, reset } = useSection("savingsWidget", settings, actions, onSaved);
  return (
    <SectionCard title="What it shows" description="The total saved is always on top." footer={<SaveBar dirty={dirty} saving={saving} error={error} onSave={save} onReset={reset} />}>
      <div className="space-y-3">
        <SettingCheck checked={draft.left} onChange={(left) => setDraft({ ...draft, left })}>
          How much is left to save
        </SettingCheck>
        <SettingCheck checked={draft.goals} onChange={(goals) => setDraft({ ...draft, goals })}>
          Each goal on its own line
        </SettingCheck>
        {draft.goals ? <ChoiceControl label="Beside each goal" value={draft.show} onChange={(show) => setDraft({ ...draft, show })} choices={[{ value: "saved", label: "Saved" }, { value: "left", label: "Left" }]} /> : null}
      </div>
    </SectionCard>
  );
}
