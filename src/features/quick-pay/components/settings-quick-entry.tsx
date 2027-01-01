"use client";

import { SearchSelect } from "@/components/shared/search-select";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { CascadingSelect } from "@/components/shared/cascading-select";
import { SortableList } from "@/components/shared/sortable-list";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { inOrder } from "../availability";
import { groupBanks, groupCategories } from "../cascade";
import {
  DEBT_COLUMNS,
  DEBT_COLUMN_LABEL,
  SWITCH_FEATURES,
  SWITCH_HAS_LIST,
  SWITCH_LABEL,
  type BanksSettings,
  type DebtSettings,
  type QuickPaySettingsData,
  type SwitchAllSettings,
  type SwitchFeature,
} from "../settings-model";
import { formatPercent } from "../split";
import type { BankOption, QuickPayOptions } from "../types";
import { SaveBar, SectionCard, useSection, type SettingsFormActions } from "./settings-sections";

type OnSaved = (s: QuickPaySettingsData) => void;

// ───────────────────────── Default bank / default category ─────────────────────────

/** Memory categories on or off. It is saved the moment it is ticked. */
export function MemoryCategories({ settings, actions, onSaved }: { settings: QuickPaySettingsData["categories"]; actions: SettingsFormActions; onSaved: OnSaved }) {
  const [saving, setSaving] = useState(false);
  async function change(memory: boolean) {
    setSaving(true);
    const r = await actions.save({ section: "categories", value: { ...settings, memory } });
    setSaving(false);
    if (!r.ok) return void toast.error(r.error);
    onSaved(r.settings);
    toast.success(memory ? "Memory categories are on." : "Memory categories are off.");
  }
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm">
      <Checkbox className="mt-0.5" checked={settings.memory} disabled={saving} onCheckedChange={(v) => void change(v === true)} />
      <span>
        <span className="block font-semibold">Memory categories</span>
        <span className="block text-xs text-muted-foreground">Typing a reason you used before fills in the category it had last time. If it has had two or more, all of them are shown below to choose from.</span>
      </span>
    </label>
  );
}

/** Picks what is selected when Quick Entry opens. It is saved the moment you choose. */
export function DefaultChoice({
  kind,
  settings,
  options,
  actions,
  onSaved,
}: {
  kind: "bank" | "category";
  settings: QuickPaySettingsData["fields"];
  options: Pick<QuickPayOptions, "banks" | "categories">;
  actions: SettingsFormActions;
  onSaved: OnSaved;
}) {
  const [saving, setSaving] = useState(false);
  const groups = useMemo(() => (kind === "bank" ? groupBanks(options.banks) : groupCategories(options.categories)), [kind, options.banks, options.categories]);
  const value = kind === "bank" ? settings.defaults.bankId : settings.defaults.categoryId;
  const noun = kind === "bank" ? "bank" : "category";

  async function choose(next: string | null) {
    setSaving(true);
    const defaults = { ...settings.defaults, [kind === "bank" ? "bankId" : "categoryId"]: next };
    const result = await actions.save({ section: "fields", value: { ...settings, defaults } });
    setSaving(false);
    if (!result.ok) return void toast.error(result.error);
    onSaved(result.settings);
    toast.success(next ? `Default ${noun} saved.` : `No default ${noun}.`);
  }

  return (
    <div className="space-y-1.5">
      <p className="text-sm font-semibold">Default {noun}</p>
      <div className={cn("max-w-sm", saving && "pointer-events-none opacity-60")}>
        <CascadingSelect ariaLabel={`Default ${noun}`} groups={groups} value={value} onChange={(v) => void choose(v)} placeholder="Empty (choose each time)" searchPlaceholder={`Search ${noun === "bank" ? "banks" : "categories"}…`} clearable />
      </div>
      <p className="text-xs text-muted-foreground">Selected when Quick Entry opens. Leave it empty to choose every time.</p>
    </div>
  );
}

// ───────────────────────── Which banks Quick Entry offers ─────────────────────────

/** The banks you can pick (a main file without accounts, or each account under one), in list order. */
export const bankLeaves = (banks: readonly BankOption[]) => banks;

/**
 * Every payment method (bank and the accounts under it, such as GPay → Canara, HDFC, IDFC, DBS) with two separate ticks: shown in
 * the Through dropdown, and used by the Quick Switch (⇄). Each list has its own order. Unticking both hides a method without
 * deleting it: it stays in your list, in balances and on past entries.
 */
export function BankVisibilitySection({ target = "Quick Entry", settings, banks, actions, onSaved }: { target?: string; settings: BanksSettings; banks: readonly BankOption[]; actions: SettingsFormActions; onSaved: OnSaved }) {
  const { draft, setDraft, saving, error, dirty, save, reset } = useSection("banks", settings, actions, onSaved);
  const hidden = new Set(draft.hiddenIds);
  const skipped = new Set(draft.switchHiddenIds);
  const groups = useMemo(() => {
    const map = new Map<string, BankOption[]>();
    for (const b of banks) map.set(b.mainName, [...(map.get(b.mainName) ?? []), b]);
    return [...map.entries()];
  }, [banks]);
  const mainsOff = new Set(draft.hiddenMainIds);
  const toggle = (list: string[], id: string, on: boolean) => (on ? list.filter((x) => x !== id) : [...list, id]);
  const mainOff = (b: BankOption) => Boolean(b.mainId && mainsOff.has(b.mainId));
  const dropdown = inOrder(banks.filter((b) => !hidden.has(b.id) && !mainOff(b)), draft.order);
  const quick = inOrder(banks.filter((b) => !skipped.has(b.id) && !mainOff(b)), draft.switchOrder);
  const everything = (on: boolean) => setDraft({ ...draft, hiddenIds: on ? [] : banks.map((b) => b.id), switchHiddenIds: on ? [] : banks.map((b) => b.id), hiddenMainIds: on ? [] : [...new Set(banks.flatMap((b) => (b.mainId ? [b.mainId] : [])))] });

  return (
    <SectionCard
      title={`Payment methods in ${target}`}
      description={`Choose which payment methods appear in the Through dropdown${target === "Quick Entry" ? " (and Self Transfer)" : ""} and which ones the Quick Switch (⇄) moves through, and put each in its own order. Untick both to hide a method without deleting it. The default payment method is chosen above.`}
      footer={<SaveBar dirty={dirty} saving={saving} error={error} onSave={save} onReset={reset} />}
    >
      {banks.length === 0 ? (
        <p className="text-sm text-muted-foreground">Add a bank above first.</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => everything(true)}>
              Select All
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => everything(false)}>
              Deselect All
            </Button>
          </div>
          <div className="space-y-4">
            {groups.map(([main, list]) => {
              const mainId = list[0]?.mainId;
              const folder = mainId && list.length > 0 && !(list.length === 1 && list[0]!.id === mainId);
              return (
              <div key={main} className="space-y-1.5">
                {folder ? (
                  <label className="flex w-fit cursor-pointer items-center gap-2 text-xs font-semibold text-muted-foreground uppercase">
                    <Checkbox aria-label={`Show the ${main} folder in ${target}`} checked={!mainsOff.has(mainId)} onCheckedChange={(v) => setDraft({ ...draft, hiddenMainIds: toggle(draft.hiddenMainIds, mainId, v === true) })} />
                    {main}
                    {mainsOff.has(mainId) ? <span className="font-normal normal-case">(hidden: its accounts are not offered)</span> : null}
                  </label>
                ) : (
                  <p className="text-xs font-semibold text-muted-foreground uppercase">{main}</p>
                )}
                <ul className="divide-y rounded-xl border">
                  {list.map((bank) => (
                    <li key={bank.id} className="flex flex-wrap items-center gap-x-6 gap-y-1 px-3 py-2">
                      <span className={cn("min-w-24 flex-1 text-sm font-medium", hidden.has(bank.id) && skipped.has(bank.id) && "text-muted-foreground line-through")}>{bank.name}</span>
                      <label className="flex cursor-pointer items-center gap-2 text-sm">
                        <Checkbox aria-label={`Show ${bank.label} in the Payment Method dropdown`} checked={!hidden.has(bank.id)} onCheckedChange={(v) => setDraft({ ...draft, hiddenIds: toggle(draft.hiddenIds, bank.id, v === true) })} />
                        Show in Payment Method Dropdown
                      </label>
                      <label className="flex cursor-pointer items-center gap-2 text-sm">
                        <Checkbox aria-label={`Show ${bank.label} in Quick Switch`} checked={!skipped.has(bank.id)} onCheckedChange={(v) => setDraft({ ...draft, switchHiddenIds: toggle(draft.switchHiddenIds, bank.id, v === true) })} />
                        Show in Quick Switch
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
              );
            })}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <p className="text-sm font-semibold">Dropdown order</p>
              <SortableList items={dropdown.map((b) => ({ id: b.id, label: b.label }))} onChange={(order) => setDraft({ ...draft, order })} emptyText="Nothing is shown in the dropdown." />
            </div>
            <div className="space-y-2">
              <p className="text-sm font-semibold">Quick Switch order</p>
              <SortableList items={quick.map((b) => ({ id: b.id, label: b.label }))} onChange={(switchOrder) => setDraft({ ...draft, switchOrder })} emptyText="The Quick Switch has nothing to move through." />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">Accounts under one main bank stay together in the dropdown, which follows the first of them. A Custom order in the Switch tab still takes over the Quick Switch order when set.</p>
        </>
      )}
    </SectionCard>
  );
}

// ───────────────────────── Switch ─────────────────────────

const MODE_TEXT = {
  SEQUENTIAL: ["Sequential", "Each click moves to the next option in the list, and after the last one it starts again from the first."],
  CUSTOM: ["Custom order", "You choose which options the switch uses and the exact order it follows."],
} as const;

export function SwitchSection({
  settings,
  options,
  banks,
  actions,
  onSaved,
}: {
  settings: SwitchAllSettings;
  options: Pick<QuickPayOptions, "persons" | "categories" | "shoppingPlatforms">;
  banks: readonly BankOption[];
  actions: SettingsFormActions;
  onSaved: OnSaved;
}) {
  const { draft, setDraft, saving, error, dirty, save, reset } = useSection("switch", settings, actions, onSaved);

  // The choices each switch can move through. Credit History changes every time, so it has no list to arrange.
  const choices: Record<SwitchFeature, { id: string; label: string }[]> = {
    bank: banks.map((b) => ({ id: b.id, label: b.label })),
    category: options.categories.filter((c) => !c.isSub).map((c) => ({ id: c.id, label: c.name })),
    split: options.persons.map((p) => ({ id: p.id, label: p.name })),
    debt: options.persons.map((p) => ({ id: p.id, label: p.name })),
    shopping: options.shoppingPlatforms.map((p) => ({ id: p.id, label: p.name })),
    credit: [],
    foodNotes: [],
  };

  const update = (feature: SwitchFeature, patch: Partial<SwitchAllSettings[SwitchFeature]>) => setDraft({ ...draft, [feature]: { ...draft[feature], ...patch } });

  return (
    <SectionCard
      title="Switch Settings"
      description="The switch icon (⇄) beside a dropdown moves to the next option with one click. Choose where it is used, and how it moves."
      footer={<SaveBar dirty={dirty} saving={saving} error={error} onSave={save} onReset={reset} />}
    >
      <div className="space-y-5">
        {SWITCH_FEATURES.map((feature) => {
          const cfg = draft[feature];
          const list = choices[feature];
          const label = (id: string) => list.find((c) => c.id === id)?.label ?? id;
          const inOrder = cfg.order.filter((id) => list.some((c) => c.id === id));
          const notInOrder = list.filter((c) => !inOrder.includes(c.id));
          const startChoices = cfg.mode === "CUSTOM" ? inOrder.map((id) => ({ id, label: label(id) })) : list;
          const custom = cfg.mode === "CUSTOM" && SWITCH_HAS_LIST[feature];

          return (
            <fieldset key={feature} className="space-y-3 rounded-xl border p-4">
              <legend className="px-1 text-sm font-semibold">{SWITCH_LABEL[feature]}</legend>
              <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                <Checkbox checked={cfg.enabled} onCheckedChange={(v) => update(feature, { enabled: v === true })} />
                Show the switch icon here
              </label>

              {cfg.enabled ? (
                <>
                  {!SWITCH_HAS_LIST[feature] ? (
                    <p className="text-xs text-muted-foreground">{feature === "foodNotes" ? "In Food Entry the switch moves to the next food item you priced for the chosen meal and puts it in Notes." : "Credit History lists your latest credits, which change every time, so the switch simply moves to the next credit in the list."}</p>
                  ) : (
                    <div role="radiogroup" aria-label={`${SWITCH_LABEL[feature]} switch mode`} className="grid gap-2 sm:grid-cols-2">
                      {(["SEQUENTIAL", "CUSTOM"] as const).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          role="radio"
                          aria-checked={cfg.mode === mode}
                          onClick={() => update(feature, { mode, order: mode === "CUSTOM" && cfg.order.length === 0 ? list.map((c) => c.id) : cfg.order })}
                          className={cn("rounded-xl border p-3 text-left", cfg.mode === mode ? "border-primary bg-neutral-50 dark:bg-neutral-500/15" : "hover:bg-muted/50")}
                        >
                          <p className="text-sm font-semibold">{MODE_TEXT[mode][0]}</p>
                          <p className="text-xs text-muted-foreground">{MODE_TEXT[mode][1]}</p>
                        </button>
                      ))}
                    </div>
                  )}

                  {custom ? (
                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-muted-foreground">Order the switch follows</p>
                      <SortableList
                        items={inOrder.map((id) => ({ id, label: label(id) }))}
                        onChange={(order) => update(feature, { order })}
                        onRemove={(id) => update(feature, { order: cfg.order.filter((x) => x !== id), startId: cfg.startId === id ? null : cfg.startId })}
                        emptyText="Add at least one option below."
                      />
                      {notInOrder.length > 0 ? (
                        <SearchSelect
                          aria-label={`Add an option to the ${SWITCH_LABEL[feature]} switch`}
                          value=""
                          onChange={(e) => e.target.value && update(feature, { order: [...inOrder, e.target.value] })}
                          className="h-9 max-w-xs rounded-lg border border-input bg-background px-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:text-sm"
                        >
                          <option value="">Add an option…</option>
                          {notInOrder.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.label}
                            </option>
                          ))}
                        </SearchSelect>
                      ) : null}
                    </div>
                  ) : null}

                  {SWITCH_HAS_LIST[feature] ? (
                    <div className="space-y-1">
                      <label htmlFor={`switch-start-${feature}`} className="text-xs font-semibold text-muted-foreground">
                        Starts with
                      </label>
                      <SearchSelect
                        id={`switch-start-${feature}`}
                        value={cfg.startId && startChoices.some((c) => c.id === cfg.startId) ? cfg.startId : ""}
                        onChange={(e) => update(feature, { startId: e.target.value || null })}
                        className="block h-9 max-w-xs rounded-lg border border-input bg-background px-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:text-sm"
                      >
                        <option value="">First in the list</option>
                        {startChoices.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.label}
                          </option>
                        ))}
                      </SearchSelect>
                      <p className="text-xs text-muted-foreground">Where the first click lands when nothing is chosen yet.</p>
                    </div>
                  ) : null}
                </>
              ) : null}
            </fieldset>
          );
        })}
      </div>
    </SectionCard>
  );
}

// ───────────────────────── Debt ─────────────────────────

export function DebtSection({ settings, options, percentOptions, actions, onSaved }: { settings: DebtSettings; options: Pick<QuickPayOptions, "persons">; percentOptions: readonly number[]; actions: SettingsFormActions; onSaved: OnSaved }) {
  const { draft, setDraft, saving, error, dirty, save, reset } = useSection("debt", settings, actions, onSaved);
  const percents = [...new Set([...percentOptions, 100, draft.defaultPercent])].sort((a, b) => a - b);

  return (
    <SectionCard
      title="Debt Settings"
      description="How the Debt Management page looks, who it lists, and how a Debt starts in Quick Entry. The page follows these settings as soon as you save."
      footer={<SaveBar dirty={dirty} saving={saving} error={error} onSave={save} onReset={reset} />}
    >
      <div className="space-y-2">
        <p className="text-sm font-semibold">Columns shown</p>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {DEBT_COLUMNS.map((column) => (
            <label key={column} className="flex cursor-pointer items-center gap-2 text-sm">
              <Checkbox checked={draft.columns[column]} onCheckedChange={(v) => setDraft({ ...draft, columns: { ...draft.columns, [column]: v === true } })} />
              {DEBT_COLUMN_LABEL[column]}
            </label>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-semibold">Display</p>
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <Checkbox checked={draft.showTotals} onCheckedChange={(v) => setDraft({ ...draft, showTotals: v === true })} />
          Show the totals above the table (Total split, Total paid, Total remaining)
        </label>
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <Checkbox checked={draft.hideSettled} onCheckedChange={(v) => setDraft({ ...draft, hideSettled: v === true })} />
          Hide people who are settled (nothing remaining)
        </label>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-semibold">People shown in Debt Management and offered for a Debt</p>
        {options.persons.length === 0 ? (
          <p className="text-xs text-muted-foreground">No people yet. Add them in the Split tab.</p>
        ) : (
          <ul className="flex flex-wrap gap-x-6 gap-y-2" aria-label="People in Debt">
            {options.persons.map((person) => (
              <li key={person.id}>
                <label className="flex cursor-pointer items-center gap-2 text-sm">
                  <Checkbox
                    checked={!draft.hiddenPersonIds.includes(person.id)}
                    onCheckedChange={(v) => setDraft({ ...draft, hiddenPersonIds: v === true ? draft.hiddenPersonIds.filter((id) => id !== person.id) : [...draft.hiddenPersonIds, person.id] })}
                  />
                  {person.name}
                </label>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="space-y-1">
        <label htmlFor="debt-default-percent" className="text-sm font-semibold">
          Default percentage for a Debt
        </label>
        <SearchSelect
          id="debt-default-percent"
          value={String(draft.defaultPercent)}
          onChange={(e) => setDraft({ ...draft, defaultPercent: Number(e.target.value) })}
          className="block h-10 w-40 rounded-lg border border-input bg-background px-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:text-sm"
        >
          {percents.map((p) => (
            <option key={p} value={String(p)}>
              {formatPercent(p)}
            </option>
          ))}
        </SearchSelect>
        <p className="text-xs text-muted-foreground">What a single person starts at when Debt is ticked (100% means they owe the whole amount). Several people divide it equally.</p>
      </div>
    </SectionCard>
  );
}
