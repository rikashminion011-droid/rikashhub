"use client";

import { ChoiceControl } from "@/components/shared/choice-control";
import { SortableList } from "@/components/shared/sortable-list";
import { Checkbox } from "@/components/ui/checkbox";
import { SettingCheck } from "@/features/life/components/label-list-editor";
import { SaveBar, SectionCard, useSection, type SettingsFormActions } from "@/features/quick-pay/components/settings-sections";
import type { QuickPaySettingsData } from "@/features/quick-pay/settings-model";
import { CALENDAR_SOURCES, CALENDAR_VIEWS, CALENDAR_VIEW_LABEL, SOURCE_LABEL, type CalendarSettings, type CalendarSource } from "../model";

export function CalendarSettingsSection({ settings, actions, onSaved }: { settings: CalendarSettings; actions: SettingsFormActions; onSaved: (s: QuickPaySettingsData) => void }) {
  const { draft, setDraft, saving, error, dirty, save, reset } = useSection("calendar", settings, actions, onSaved);
  const order = [...draft.sources, ...CALENDAR_SOURCES.filter((s) => !draft.sources.includes(s))];
  return (
    <SectionCard title="My Calendar" description="Which pages appear on the calendar, in what order and colour, and how it opens." footer={<SaveBar dirty={dirty} saving={saving} error={error} onSave={save} onReset={reset} />}>
      <div className="space-y-2">
        <p className="text-sm font-semibold">Shown on the calendar</p>
        <ul className="divide-y rounded-xl border">
          {order.map((s) => (
            <li key={s} className="flex items-center gap-2 px-3 py-1.5 text-sm">
              <Checkbox aria-label={`Show ${SOURCE_LABEL[s]}`} checked={draft.sources.includes(s)} onCheckedChange={(v) => setDraft({ ...draft, sources: v === true ? [...draft.sources, s] : draft.sources.filter((x) => x !== s) })} />
              <input type="color" aria-label={`Colour of ${SOURCE_LABEL[s]}`} value={draft.colors[s]} onChange={(e) => setDraft({ ...draft, colors: { ...draft.colors, [s]: e.target.value } })} className="size-7 cursor-pointer rounded border-0 bg-transparent" />
              {SOURCE_LABEL[s]}
            </li>
          ))}
        </ul>
        {draft.sources.length > 1 ? <SortableList items={draft.sources.map((s) => ({ id: s, label: SOURCE_LABEL[s] }))} onChange={(ids) => setDraft({ ...draft, sources: ids as CalendarSource[] })} /> : null}
      </div>
      <div className="flex flex-wrap items-center gap-6">
        <div className="space-y-1 text-sm">
          <span className="block font-semibold">Opens on</span>
          <ChoiceControl label="Calendar opens on" value={draft.defaultView} onChange={(defaultView) => setDraft({ ...draft, defaultView })} choices={CALENDAR_VIEWS.map((v) => ({ value: v, label: CALENDAR_VIEW_LABEL[v] }))} />
        </div>
        <div className="space-y-1 text-sm">
          <span className="block font-semibold">Weeks start on</span>
          <ChoiceControl label="Weeks start on" value={draft.weekStartsMonday ? "mon" : "sun"} onChange={(v) => setDraft({ ...draft, weekStartsMonday: v === "mon" })} choices={[{ value: "mon", label: "Monday" }, { value: "sun", label: "Sunday" }]} />
        </div>
      </div>
      <SettingCheck checked={draft.showCompleted} onChange={(showCompleted) => setDraft({ ...draft, showCompleted })}>
        Show finished items (struck through)
      </SettingCheck>
    </SectionCard>
  );
}
