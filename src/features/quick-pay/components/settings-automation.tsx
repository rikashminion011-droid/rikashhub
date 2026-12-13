"use client";

import { SearchSelect } from "@/components/shared/search-select";
import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { SortableList } from "@/components/shared/sortable-list";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { inOrder } from "../availability";
import { CATEGORY_ACTIONS, CATEGORY_ACTION_LABEL, type CategoryAction, type CategoryActionKind, type CategorySettings, type QuickPaySettingsData, type SplitPreset, type SplitSettings } from "../settings-model";
import { formatPercent, parsePercent } from "../split";
import type { CategoryOption, QuickPayOptions } from "../types";
import { SaveBar, SectionCard, useSection, type SettingsFormActions } from "./settings-sections";

type OnSaved = (s: QuickPaySettingsData) => void;

const selectClass =
  "h-9 min-w-0 rounded-lg border border-input bg-background px-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive sm:text-sm";

// ───────────────────────── Categories: order and actions ─────────────────────────

/**
 * The order categories are listed in (dropdowns, the switch, the chips), and what choosing each one does by itself: nothing, a
 * Split with a saved preset, a Debt on a person, or a Shopping Portal. It works the same whether a Reason keyword picked the
 * category or you did, and anything it fills in can still be changed on the entry.
 */
export function CategoryAutomationSection({
  settings,
  categories,
  options,
  presets,
  actions,
  onSaved,
}: {
  settings: CategorySettings;
  /** The main categories, as Quick Entry lists them. */
  categories: readonly CategoryOption[];
  options: Pick<QuickPayOptions, "persons" | "shoppingPlatforms">;
  presets: readonly SplitPreset[];
  actions: SettingsFormActions;
  onSaved: OnSaved;
}) {
  const { draft, setDraft, saving, error, dirty, save, reset } = useSection("categories", settings, actions, onSaved);
  const mains = inOrder(
    categories.filter((c) => !c.isSub),
    draft.order,
  );
  const actionOf = (id: string): CategoryAction => draft.actions.find((a) => a.categoryId === id) ?? { categoryId: id, action: "NONE", presetId: null, partyId: null, platformId: null };
  const setAction = (id: string, patch: Partial<CategoryAction>) => {
    const next = { ...actionOf(id), ...patch };
    const others = draft.actions.filter((a) => a.categoryId !== id);
    // "Do nothing" is the same as not set, so it is not stored.
    setDraft({ ...draft, actions: next.action === "NONE" ? others : [...others, next] });
  };

  return (
    <SectionCard
      title="Category order and actions"
      description="Put the categories in the order you want them listed, and choose what each one does when it is selected, whether a Reason keyword picked it or you did. Split and Debit To never apply together, and anything filled in can still be changed before saving."
      footer={<SaveBar dirty={dirty} saving={saving} error={error} onSave={save} onReset={reset} />}
    >
      {mains.length === 0 ? (
        <p className="text-sm text-muted-foreground">Add a category above first.</p>
      ) : (
        <>
          <div className="space-y-2">
            <p className="text-sm font-semibold">Order</p>
            <SortableList items={mains.map((c) => ({ id: c.id, label: c.name }))} onChange={(order) => setDraft({ ...draft, order })} />
            <p className="text-xs text-muted-foreground">Drag the grip, or focus it and press the Up and Down arrows. Quick Entry, Add Bulk and the category switch follow this order.</p>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-semibold">When a category is selected</p>
            <ul className="divide-y rounded-xl border" aria-label="Category actions">
              {mains.map((c) => {
                const a = actionOf(c.id);
                return (
                  <li key={c.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
                    <span className="min-w-28 flex-1 truncate text-sm font-medium" title={c.name}>
                      {c.name}
                    </span>
                    <SearchSelect aria-label={`${c.name}: action`} value={a.action} onChange={(e) => setAction(c.id, { action: e.target.value as CategoryActionKind })} className={selectClass}>
                      {CATEGORY_ACTIONS.map((k) => (
                        <option key={k} value={k}>
                          {CATEGORY_ACTION_LABEL[k]}
                        </option>
                      ))}
                    </SearchSelect>
                    {a.action === "SPLIT" ? (
                      <SearchSelect aria-label={`${c.name}: split preset`} aria-invalid={!a.presetId} value={a.presetId ?? ""} onChange={(e) => setAction(c.id, { presetId: e.target.value || null })} className={selectClass}>
                        <option value="">{presets.length === 0 ? "Add a preset in Split first" : "Choose a preset…"}</option>
                        {presets.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </SearchSelect>
                    ) : null}
                    {a.action === "DEBT" ? (
                      <SearchSelect aria-label={`${c.name}: person`} aria-invalid={!a.partyId} value={a.partyId ?? ""} onChange={(e) => setAction(c.id, { partyId: e.target.value || null })} className={selectClass}>
                        <option value="">Choose a person…</option>
                        {options.persons.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </SearchSelect>
                    ) : null}
                    {a.action === "SHOPPING" ? (
                      <SearchSelect aria-label={`${c.name}: shopping portal`} aria-invalid={!a.platformId} value={a.platformId ?? ""} onChange={(e) => setAction(c.id, { platformId: e.target.value || null })} className={selectClass}>
                        <option value="">{options.shoppingPlatforms.length === 0 ? "No shopping portals yet" : "Choose a portal…"}</option>
                        {options.shoppingPlatforms.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </SearchSelect>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            <p className="text-xs text-muted-foreground">With no action set, the category Office still puts the Debt on the person called Office.</p>
          </div>
        </>
      )}
    </SectionCard>
  );
}

// ───────────────────────── Split: order, presets, default, manual changes ─────────────────────────

const newPresetId = () => crypto.randomUUID().slice(0, 12);

/** The extra Split settings: the order people are listed in, saved presets, the default preset, and whether presets can be changed. Part of the Split section's draft. */
export function SplitPresetFields({ draft, setDraft, persons }: { draft: SplitSettings; setDraft: (s: SplitSettings) => void; persons: readonly { id: string; name: string }[] }) {
  const ordered = inOrder(persons, draft.order);
  const nameOf = (id: string) => persons.find((p) => p.id === id)?.name ?? "Removed person";
  const [name, setName] = useState("");
  const [rows, setRows] = useState<{ partyId: string; percent: string }[]>([{ partyId: "", percent: "" }]);
  const [editing, setEditing] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  function clearForm() {
    setName("");
    setRows([{ partyId: "", percent: "" }]);
    setEditing(null);
    setProblem(null);
  }
  function edit(preset: SplitPreset) {
    setName(preset.name);
    setRows(preset.shares.map((s) => ({ partyId: s.partyId, percent: String(s.percent) })));
    setEditing(preset.id);
    setProblem(null);
  }
  function keep() {
    const filled = rows.filter((r) => r.partyId || r.percent.trim());
    if (!name.trim()) return setProblem("Name the preset.");
    if (filled.length === 0) return setProblem("Add at least one person.");
    const shares: SplitPreset["shares"] = [];
    for (const r of filled) {
      const percent = parsePercent(r.percent);
      if (!r.partyId) return setProblem("Choose a person on each line.");
      if (percent === null) return setProblem(`Enter a percentage above 0, up to 100, for ${nameOf(r.partyId)}.`);
      if (shares.some((s) => s.partyId === r.partyId)) return setProblem(`${nameOf(r.partyId)} is in the preset twice.`);
      shares.push({ partyId: r.partyId, percent });
    }
    if (Math.round(shares.reduce((sum, s) => sum + s.percent, 0) * 100) > 10000) return setProblem("The percentages add up to more than 100%.");
    const preset: SplitPreset = { id: editing ?? newPresetId(), name: name.trim(), shares };
    setDraft({ ...draft, presets: editing ? draft.presets.map((p) => (p.id === editing ? preset : p)) : [...draft.presets, preset] });
    clearForm();
  }
  function remove(id: string) {
    setDraft({ ...draft, presets: draft.presets.filter((p) => p.id !== id), defaultPresetId: draft.defaultPresetId === id ? null : draft.defaultPresetId });
    if (editing === id) clearForm();
  }

  return (
    <>
      <div className="space-y-2">
        <p className="text-sm font-semibold">Order people are listed in</p>
        {ordered.length === 0 ? (
          <p className="text-xs text-muted-foreground">No people yet. Add them above.</p>
        ) : (
          <SortableList items={ordered.map((p) => ({ id: p.id, label: p.name }))} onChange={(order) => setDraft({ ...draft, order })} />
        )}
        <p className="text-xs text-muted-foreground">Split and Debt list people in this order, and the person switch follows it.</p>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-semibold">Split presets</p>
        <p className="text-xs text-muted-foreground">A saved group of people with their percentages, for example Flatmates: Arun 33.33%, Bala 33.33%. Link one to a category in Categories, or make one the default below.</p>
        {draft.presets.length > 0 ? (
          <ul className="divide-y rounded-xl border" aria-label="Split presets">
            {draft.presets.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                <span className="font-medium">{p.name}</span>
                <span className="min-w-0 flex-1 truncate text-muted-foreground">{p.shares.map((s) => `${nameOf(s.partyId)} ${formatPercent(s.percent)}`).join(", ")}</span>
                <Button type="button" size="sm" variant="ghost" onClick={() => edit(p)}>
                  Edit
                </Button>
                <Button type="button" size="icon-sm" variant="ghost" aria-label={`Delete the preset ${p.name}`} onClick={() => remove(p.id)}>
                  <Trash2 />
                </Button>
              </li>
            ))}
          </ul>
        ) : null}

        <div className="space-y-2 rounded-xl border border-dashed p-3">
          <p className="text-xs font-semibold text-muted-foreground">{editing ? "Edit preset" : "New preset"}</p>
          <Input aria-label="Preset name" placeholder="Name, e.g. Flatmates" value={name} onChange={(e) => setName(e.target.value)} className="h-9 max-w-xs text-base sm:text-sm" />
          {rows.map((r, i) => (
            <div key={i} className="flex items-center gap-2">
              <SearchSelect aria-label={`Person ${i + 1}`} value={r.partyId} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, partyId: e.target.value } : x)))} className={`${selectClass} w-48`}>
                <option value="">Choose a person…</option>
                {ordered.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </SearchSelect>
              <Input aria-label={`Person ${i + 1}: percentage`} inputMode="decimal" placeholder="%" value={r.percent} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, percent: e.target.value } : x)))} className="h-9 w-20 text-base sm:text-sm" />
              <Button type="button" size="icon-sm" variant="ghost" aria-label={`Remove person ${i + 1}`} disabled={rows.length <= 1} onClick={() => setRows(rows.filter((_, j) => j !== i))}>
                <Trash2 />
              </Button>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => setRows([...rows, { partyId: "", percent: "" }])} disabled={rows.length >= 20}>
              <Plus /> Add person
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={keep}>
              {editing ? "Update preset" : "Add preset"}
            </Button>
            {editing ? (
              <Button type="button" size="sm" variant="ghost" onClick={clearForm}>
                Cancel
              </Button>
            ) : null}
          </div>
          {problem ? (
            <p role="alert" className="text-xs text-destructive">
              {problem}
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">Presets are kept when you press Save changes below.</p>
          )}
        </div>
      </div>

      <div className="space-y-1">
        <label htmlFor="default-preset" className="text-sm font-semibold">
          Default members and percentages
        </label>
        <SearchSelect id="default-preset" value={draft.defaultPresetId ?? ""} onChange={(e) => setDraft({ ...draft, defaultPresetId: e.target.value || null })} className={`${selectClass} block h-10 w-60`}>
          <option value="">None (the default person below)</option>
          {draft.presets.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </SearchSelect>
        <p className="text-xs text-muted-foreground">Ticking Split starts with this preset&apos;s people and percentages.</p>
      </div>

      <label className="flex cursor-pointer items-center gap-3 text-sm font-medium">
        <Checkbox checked={draft.allowManualEdit} onCheckedChange={(v) => setDraft({ ...draft, allowManualEdit: v === true })} />
        Allow changing the members and percentages by hand during payment
      </label>
      <p className="-mt-3 text-xs text-muted-foreground">When this is off, people and percentages filled in from a preset stay as they are on the entry (untick Split to clear them).</p>
    </>
  );
}
