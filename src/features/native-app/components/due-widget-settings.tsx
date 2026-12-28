"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { BILLS_TITLE } from "@/features/monthly-due/model";
import { SaveBar, SectionCard, useSection, type SettingsFormActions } from "@/features/quick-pay/components/settings-sections";
import type { DueWidgetSettings, QuickPaySettingsData } from "@/features/quick-pay/settings-model";

const FIGURES: { key: keyof DueWidgetSettings; label: string }[] = [
  { key: "myDue", label: "My Due" },
  { key: "bills", label: BILLS_TITLE },
  { key: "debt", label: "Debt Amount" },
  { key: "balance", label: "Balance Amount" },
  { key: "balanceOn", label: "Balance on the day after the last due date" },
];

/** Settings > Monthly Due: which of its amounts the phone's home-screen widget shows. */
export function DueWidgetSettingsSection({ settings, actions, onSaved }: { settings: DueWidgetSettings; actions: SettingsFormActions; onSaved: (s: QuickPaySettingsData) => void }) {
  const { draft, setDraft, saving, error, dirty, save, reset } = useSection("dueWidget", settings, actions, onSaved);
  return (
    <SectionCard title="Phone widget" description="The amounts the Monthly Due widget of the Android app shows. They are the same as on the Monthly Due page when it opens, with its default dates and your ticks." footer={<SaveBar dirty={dirty} saving={saving} error={error} onSave={save} onReset={reset} />}>
      <fieldset className="space-y-3">
        <legend className="sr-only">Amounts on the widget</legend>
        {FIGURES.map(({ key, label }) => (
          <label key={key} className="flex cursor-pointer items-center gap-3 text-sm">
            <Checkbox checked={draft[key]} onCheckedChange={(on) => setDraft({ ...draft, [key]: on })} />
            {label}
          </label>
        ))}
      </fieldset>
    </SectionCard>
  );
}
