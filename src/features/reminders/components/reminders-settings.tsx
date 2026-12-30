"use client";

import { X } from "lucide-react";
import { useState } from "react";
import { ChoiceControl } from "@/components/shared/choice-control";
import { Input } from "@/components/ui/input";
import { LabelListEditor, SettingCheck } from "@/features/life/components/label-list-editor";
import { SaveBar, SectionCard, useSection, type SettingsFormActions } from "@/features/quick-pay/components/settings-sections";
import type { QuickPaySettingsData } from "@/features/quick-pay/settings-model";
import { REMINDER_VIEWS, REMINDER_VIEW_LABEL, snoozeLabel, type RemindersSettings } from "../model";

export function RemindersSettingsSection({ settings, actions, onSaved }: { settings: RemindersSettings; actions: SettingsFormActions; onSaved: (s: QuickPaySettingsData) => void }) {
  const { draft, setDraft, saving, error, dirty, save, reset } = useSection("reminders", settings, actions, onSaved);
  const [minutes, setMinutes] = useState("");
  return (
    <SectionCard title="Reminders" description="Categories, the view Reminders opens on, snooze choices and how reminders reach you." footer={<SaveBar dirty={dirty} saving={saving} error={error} onSave={save} onReset={reset} />}>
      <LabelListEditor title="Categories" items={draft.categories} saved={settings.categories} onChange={(categories) => setDraft({ ...draft, categories })} placeholder="New category" />
      <div className="space-y-2">
        <p className="text-sm font-semibold">Opens on</p>
        <ChoiceControl label="Reminders opens on" value={draft.defaultView} onChange={(defaultView) => setDraft({ ...draft, defaultView })} choices={REMINDER_VIEWS.map((v) => ({ value: v, label: REMINDER_VIEW_LABEL[v] }))} />
      </div>
      <div className="space-y-2">
        <p className="text-sm font-semibold">Snooze choices</p>
        <div className="flex flex-wrap items-center gap-1.5">
          {draft.snoozeMinutes.map((m) => (
            <span key={m} className="flex items-center gap-1 rounded-full border bg-muted/40 py-0.5 pr-1 pl-3 text-sm">
              {snoozeLabel(m)}
              {draft.snoozeMinutes.length > 1 ? (
                <button type="button" aria-label={`Remove ${snoozeLabel(m)}`} onClick={() => setDraft({ ...draft, snoozeMinutes: draft.snoozeMinutes.filter((x) => x !== m) })} className="rounded-full p-1 text-muted-foreground hover:text-destructive">
                  <X className="size-3" />
                </button>
              ) : null}
            </span>
          ))}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const m = Math.round(Number(minutes));
              if (!m || m < 1 || m > 10_080 || draft.snoozeMinutes.includes(m) || draft.snoozeMinutes.length >= 10) return;
              setDraft({ ...draft, snoozeMinutes: [...draft.snoozeMinutes, m].sort((a, b) => a - b) });
              setMinutes("");
            }}
          >
            <Input aria-label="New snooze, in minutes" inputMode="numeric" placeholder="Minutes, e.g. 15" value={minutes} onChange={(e) => setMinutes(e.target.value)} className="h-8 w-40 text-base sm:text-sm" />
          </form>
        </div>
      </div>
      <div className="space-y-2">
        <p className="text-sm font-semibold">How reminders reach you</p>
        <SettingCheck checked={draft.browserNotifications} onChange={(browserNotifications) => setDraft({ ...draft, browserNotifications })}>
          Notifications (when the browser or phone allows them)
        </SettingCheck>
        <SettingCheck checked={draft.sound} onChange={(sound) => setDraft({ ...draft, sound })}>
          Play a chime
        </SettingCheck>
        <SettingCheck checked={draft.remindByDefault} onChange={(remindByDefault) => setDraft({ ...draft, remindByDefault })}>
          New reminders start with &quot;Remind me&quot; on
        </SettingCheck>
        <p className="text-xs text-muted-foreground">In a browser, reminders reach you only while My Hub is open. The My Hub Android app also rings them while it is closed, with Completed, Decline and Snooze.</p>
      </div>
    </SectionCard>
  );
}
