"use client";

import { ChoiceControl } from "@/components/shared/choice-control";
import { LabelDot, SettingCheck } from "@/features/life/components/label-list-editor";
import { SaveBar, SectionCard, useSection, type SettingsFormActions } from "@/features/quick-pay/components/settings-sections";
import { SLEEP_WIDGET_MAX, type QuickPaySettingsData, type SleepWidgetSettings } from "@/features/quick-pay/settings-model";
import type { SleepAction } from "@/features/sleep/tracking";

const BUTTONS: { value: SleepWidgetSettings["buttons"]; label: string }[] = [
  { value: "next", label: "Actions that come next" },
  { value: "chosen", label: "Actions I choose" },
];

/** Settings > Sleep Tracker: the buttons of the phone's home-screen Sleep widget. */
export function SleepWidgetSettingsSection({ settings, sleepActions, actions, onSaved }: { settings: SleepWidgetSettings; sleepActions: readonly SleepAction[]; actions: SettingsFormActions; onSaved: (s: QuickPaySettingsData) => void }) {
  const { draft, setDraft, saving, error, dirty, save, reset } = useSection("sleepWidget", settings, actions, onSaved);
  const shown = sleepActions.filter((a) => a.enabled);
  // Kept in the order of the actions above; one that was turned off since is let go.
  const toggle = (id: string, on: boolean) => setDraft({ ...draft, actionIds: shown.map((a) => a.id).filter((x) => (x === id ? on : draft.actionIds.includes(x))) });
  return (
    <SectionCard title="Phone widget" description="The buttons on the Sleep widget of the Android app, for recording sleep actions from the phone's home screen." footer={<SaveBar dirty={dirty} saving={saving} error={error} onSave={save} onReset={reset} />}>
      <div className="space-y-1 text-sm">
        <span className="block font-semibold">Buttons</span>
        <ChoiceControl label="Buttons on the widget" value={draft.buttons} onChange={(buttons) => setDraft({ ...draft, buttons })} choices={BUTTONS} />
        <p className="text-xs text-muted-foreground">{draft.buttons === "next" ? "Up to 3 actions, changing through the night as on the Sleep screen." : `Always the same actions, up to ${SLEEP_WIDGET_MAX}. Make the widget taller on the phone to see more than 3.`}</p>
      </div>
      {draft.buttons === "chosen" ? (
        <fieldset className="space-y-3">
          <legend className="sr-only">Actions on the widget</legend>
          {shown.map((a) => (
            <SettingCheck key={a.id} checked={draft.actionIds.includes(a.id)} onChange={(on) => toggle(a.id, on)}>
              <LabelDot color={a.color} /> {a.name}
            </SettingCheck>
          ))}
        </fieldset>
      ) : null}
      <SettingCheck checked={draft.confirm} onChange={(confirm) => setDraft({ ...draft, confirm })}>
        Ask for a second tap before recording, so an accidental touch records nothing
      </SettingCheck>
    </SectionCard>
  );
}
