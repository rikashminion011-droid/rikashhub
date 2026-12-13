"use client";

import { LabelListEditor } from "@/features/life/components/label-list-editor";
import type { Label } from "@/features/life/labels";
import { SaveBar, SectionCard, useSection, type SettingsFormActions } from "@/features/quick-pay/components/settings-sections";
import type { QuickPaySettingsData } from "@/features/quick-pay/settings-model";

type OnSaved = (s: QuickPaySettingsData) => void;

/** The pages that have categories of their own, and which list in their settings holds them. */
const LISTS = [
  { section: "reminders", key: "categories", title: "Reminders", hint: "Personal, Work, Bills…" },
  { section: "todo", key: "categories", title: "To-Do List", hint: "The colour is the sticky note's colour." },
  { section: "planner", key: "categories", title: "Daily Planner", hint: "Activity categories." },
  { section: "habits", key: "categories", title: "Challenges", hint: "Health, Mind, Learning…" },
  { section: "savings", key: "categories", title: "My Savings", hint: "Emergency Fund, Travel…" },
  { section: "calories", key: "sessions", title: "Calories", hint: "Meal sessions: Breakfast, Lunch…" },
] as const;

type ListSection = (typeof LISTS)[number]["section"];

/**
 * Settings > Category names: every page's categories in one place, so a name (Personal, Work, Bills…) can be changed, added,
 * coloured, ordered or turned off without hunting for the page. Each page's own settings show the same lists. Quick Entry's
 * categories are under Quick Entry › Categories.
 */
export function CategoryNamesSection({ settings, actions, onSaved }: { settings: QuickPaySettingsData; actions: SettingsFormActions; onSaved: OnSaved }) {
  return (
    <div className="space-y-4">
      <p className="rounded-lg bg-muted/60 px-3 py-2 text-sm text-muted-foreground">
        Rename, add, recolour, reorder or turn off the categories of each page. A category already used by a record cannot be deleted (only turned off), so nothing loses its category. Quick Entry&apos;s categories and reasons are under Quick Entry › Categories.
      </p>
      {LISTS.map((l) => (
        <ListCard key={l.section} section={l.section} listKey={l.key} title={l.title} hint={l.hint} settings={settings} actions={actions} onSaved={onSaved} />
      ))}
    </div>
  );
}

function ListCard({ section, listKey, title, hint, settings, actions, onSaved }: { section: ListSection; listKey: "categories" | "sessions"; title: string; hint: string; settings: QuickPaySettingsData; actions: SettingsFormActions; onSaved: OnSaved }) {
  const saved = settings[section];
  const { draft, setDraft, saving, error, dirty, save, reset } = useSection(section, saved, actions, onSaved);
  const items = (draft as unknown as Record<string, Label[]>)[listKey] ?? [];
  const savedItems = (saved as unknown as Record<string, Label[]>)[listKey] ?? [];
  return (
    <SectionCard title={title} description={hint} footer={<SaveBar dirty={dirty} saving={saving} error={error} onSave={save} onReset={reset} />}>
      <LabelListEditor title={listKey === "sessions" ? "Meal sessions" : "Categories"} items={items} saved={savedItems} onChange={(next) => setDraft({ ...draft, [listKey]: next } as typeof draft)} placeholder="New category" />
    </SectionCard>
  );
}
