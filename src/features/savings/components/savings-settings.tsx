"use client";

import { SearchSelect } from "@/components/shared/search-select";
import { GripVertical, Loader2, Plus, X } from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { toast } from "sonner";
import { DatePicker } from "@/components/shared/date-picker";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { SettingCheck } from "@/features/life/components/label-list-editor";
import { newLabelId, type Label } from "@/features/life/labels";
import { SaveBar, SectionCard, useSection, type SettingsFormActions } from "@/features/quick-pay/components/settings-sections";
import type { QuickPaySettingsData } from "@/features/quick-pay/settings-model";
import { paiseToDecimalString, parseAmountInput } from "@/lib/finance/money";
import { cn } from "@/lib/utils";
import { categoryGoalsAction, syncCategoryGoalsAction } from "../actions";
import { SAVINGS_METRICS, SAVINGS_METRIC_LABEL, type CategoryGoalSetting, type SavingsSettings } from "../model";

/** What is typed for a category's goal: the amount as text, the date ("" for none) and the bank account ("" for none). */
interface GoalDraft {
  target: string;
  targetDate: string;
  accountId: string;
}
const EMPTY: GoalDraft = { target: "", targetDate: "", accountId: "" };
const draftOf = (g: CategoryGoalSetting | undefined): GoalDraft => (g ? { target: g.target > 0 ? paiseToDecimalString(g.target).replace(/\.00$/, "") : "", targetDate: g.targetDate ?? "", accountId: g.accountId ?? "" } : EMPTY);
const sameGoals = (a: Record<string, GoalDraft>, b: Record<string, GoalDraft>, ids: readonly string[]) => ids.every((id) => JSON.stringify(a[id] ?? EMPTY) === JSON.stringify(b[id] ?? EMPTY));

const PALETTE = ["#2563eb", "#059669", "#d97706", "#dc2626", "#7c3aed", "#db2777", "#0891b2", "#65a30d", "#64748b"];

/**
 * My Savings settings. One list holds every savings category (Dental, Food, Treatment, Education, Room rent, Others…): drag a
 * row to put it in order, tick it to show it, pick its colour, and set its goal right there: the amount to save, the date to
 * save it by and the bank account its money sits in. Money into that account adds to the category; money out of it is spent for it (counted as achieved, never twice).
 */
export function SavingsSettingsSection({ settings, actions, onSaved }: { settings: SavingsSettings; actions: SettingsFormActions; onSaved: (s: QuickPaySettingsData) => void }) {
  const { draft, setDraft, error: sectionError, reset } = useSection("savings", settings, actions, onSaved);
  const [word, setWord] = useState("");
  const [newName, setNewName] = useState("");
  const [accounts, setAccounts] = useState<{ id: string; name: string }[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [goals, setGoals] = useState<Record<string, GoalDraft>>({});
  const [savedGoals, setSavedGoals] = useState<Record<string, GoalDraft>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void categoryGoalsAction().then((r) => {
      if (!live) return;
      if (!r.ok) return setLoadFailed(true);
      const loaded = Object.fromEntries(Object.entries(r.goals).map(([id, g]) => [id, draftOf(g)]));
      setGoals(loaded);
      setSavedGoals(loaded);
      setAccounts(r.accounts);
    });
    return () => {
      live = false;
    };
  }, []);

  const items = draft.categories;
  const ids = items.map((l) => l.id);
  const dirty = JSON.stringify(draft) !== JSON.stringify(settings) || !sameGoals(goals, savedGoals, ids);
  const savedIds = new Set(settings.categories.map((l) => l.id));
  const setItems = (categories: Label[]) => setDraft({ ...draft, categories });
  const setItem = (id: string, patch: Partial<Label>) => setItems(items.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  const setGoal = (id: string, patch: Partial<GoalDraft>) => setGoals((g) => ({ ...g, [id]: { ...(g[id] ?? EMPTY), ...patch } }));

  // Accounts linked to more than one turned-on category: their money counts only through Save to.
  const shared = new Set<string>();
  const seen = new Set<string>();
  for (const l of items) {
    const a = goals[l.id]?.accountId;
    if (!l.enabled || !a) continue;
    if (seen.has(a)) shared.add(a);
    seen.add(a);
  }

  async function save() {
    setError(null);
    const rows = [];
    for (const l of items) {
      const g = goals[l.id] ?? EMPTY;
      const target = g.target.trim() ? parseAmountInput(g.target) : 0;
      if (target === null) return setError(`The goal amount for ${l.name} is not a number.`);
      rows.push({ categoryId: l.id, name: l.name.trim(), enabled: l.enabled, target, targetDate: g.targetDate || null, accountId: g.accountId || null });
    }
    setSaving(true);
    // The Default and Quick Switch options are not used for savings.
    const value = { ...draft, categories: items.map((l) => ({ ...l, isDefault: false })) };
    const result = await actions.save({ section: "savings", value });
    if (!result.ok) {
      setSaving(false);
      return setError(result.error);
    }
    const synced = await syncCategoryGoalsAction({ categories: rows });
    setSaving(false);
    setDraft(result.settings.savings);
    onSaved(result.settings);
    if (!synced.ok) return setError(synced.error);
    setSavedGoals(goals);
    toast.success("Savings settings saved.");
  }

  function add(e: React.FormEvent) {
    e.preventDefault();
    const name = newName.trim();
    if (!name || items.some((l) => l.name.toLowerCase() === name.toLowerCase())) return;
    setItems([...items, { id: newLabelId(), name, color: PALETTE[items.length % PALETTE.length]!, enabled: true, isDefault: false, quickSwitch: true }]);
    setNewName("");
  }

  return (
    <SectionCard
      title="My Savings"
      description="Your savings categories in one list: drag to reorder, tick to show, pick a colour, and set how much to save, by when, and in which bank account. Credits into that account add to the category, and debits count as money spent for it."
      footer={<SaveBar dirty={dirty} saving={saving} error={error ?? sectionError} onSave={() => void save()} onReset={reset} />}
    >
      <div className="space-y-2">
        <p className="text-sm font-semibold">Savings categories</p>
        {loadFailed ? <p className="text-sm text-destructive">Couldn&apos;t load the goal amounts and bank accounts. Reload the page to try again.</p> : null}
        <CategoryRows
          items={items}
          onReorder={(next) => setItems(next.map((id) => items.find((l) => l.id === id)!))}
          render={(l) => {
            const g = goals[l.id] ?? EMPTY;
            return (
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex items-center gap-2">
                  <Checkbox aria-label={`Show ${l.name}`} checked={l.enabled} onCheckedChange={(v) => setItem(l.id, { enabled: v === true })} />
                  <input type="color" aria-label={`Colour of ${l.name}`} value={l.color} onChange={(e) => setItem(l.id, { color: e.target.value })} className="size-7 shrink-0 cursor-pointer rounded border-0 bg-transparent" />
                  <Input aria-label={`Name of ${l.name}`} value={l.name} onChange={(e) => setItem(l.id, { name: e.target.value })} className="h-8 min-w-0 flex-1 text-base font-medium sm:max-w-56 sm:text-sm" />
                  {!savedIds.has(l.id) ? (
                    <Button type="button" size="icon-sm" variant="ghost" aria-label={`Remove ${l.name}`} onClick={() => setItems(items.filter((x) => x.id !== l.id))}>
                      <X />
                    </Button>
                  ) : null}
                </div>
                <div className={cn("grid gap-2 sm:grid-cols-3", !l.enabled && "opacity-50")}>
                  <label className="space-y-0.5">
                    <span className="text-xs text-muted-foreground">Goal amount (₹)</span>
                    <Input inputMode="decimal" aria-label={`Goal amount for ${l.name}`} placeholder="e.g. 50000" value={g.target} disabled={!l.enabled} onChange={(e) => setGoal(l.id, { target: e.target.value })} className="h-9 text-base tabular-nums sm:text-sm" />
                  </label>
                  <div className="space-y-0.5">
                    <span className="text-xs text-muted-foreground">Save by (valid until)</span>
                    <DatePicker value={g.targetDate} onChange={(v) => setGoal(l.id, { targetDate: v })} ariaLabel={`Save ${l.name} by`} placeholder="No date" clearable disabled={!l.enabled} />
                  </div>
                  <label className="space-y-0.5">
                    <span className="text-xs text-muted-foreground">Bank account</span>
                    <SearchSelect aria-label={`Bank account for ${l.name}`} value={g.accountId} disabled={!l.enabled || !accounts} onChange={(e) => setGoal(l.id, { accountId: e.target.value })} className="h-9 w-full rounded-lg border border-input bg-background px-2 text-base sm:text-sm">
                      <option value="">{accounts ? "No bank account" : "Loading…"}</option>
                      {(accounts ?? []).map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </SearchSelect>
                  </label>
                </div>
                {g.accountId && shared.has(g.accountId) && l.enabled ? <p className="text-xs text-amber-700 dark:text-amber-400">This bank account is linked to another category too, so only entries you Save to {l.name} in Quick Entry count for it.</p> : null}
              </div>
            );
          }}
        />
        {!accounts && !loadFailed ? (
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" /> Loading bank accounts…
          </p>
        ) : null}
        <form className="flex items-center gap-2" onSubmit={add}>
          <Input aria-label="New savings category" placeholder="New category, e.g. Dental" value={newName} onChange={(e) => setNewName(e.target.value)} className="h-9 w-60 text-base sm:text-sm" />
          <Button type="submit" size="sm" variant="outline">
            <Plus /> Add
          </Button>
        </form>
        <p className="text-xs text-muted-foreground">A category that was saved cannot be deleted (its history is kept); untick it to hide it from My Savings and Save to.</p>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-semibold">What counts for a saving</p>
        <SettingCheck checked={draft.rules.auto} onChange={(auto) => setDraft({ ...draft, rules: { ...draft.rules, auto } })}>
          Also count the linked bank account&apos;s money by itself
        </SettingCheck>
        <p className="text-xs text-muted-foreground">{draft.rules.auto ? "Money in the linked account counts without choosing a goal." : "Only the money you give to a goal counts: Save to in Quick Entry, or added on My Savings."}</p>
        {draft.rules.auto ? (
          <div className="space-y-2">
        <SettingCheck checked={draft.rules.credits} onChange={(credits) => setDraft({ ...draft, rules: { ...draft.rules, credits } })}>
          Credits into the account add to the saving
        </SettingCheck>
        <SettingCheck checked={draft.rules.transfers} onChange={(transfers) => setDraft({ ...draft, rules: { ...draft.rules, transfers } })}>
          Self transfers into the account add to the saving
        </SettingCheck>
        <SettingCheck checked={draft.rules.debits} onChange={(debits) => setDraft({ ...draft, rules: { ...draft.rules, debits } })}>
          Debits and transfers out of the account count as spent for the saving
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
            <Input aria-label="New keyword" placeholder="Add a word, e.g. savings" value={word} onChange={(e) => setWord(e.target.value)} className="h-8 w-full max-w-52 text-base sm:text-sm" />
          </form>
        </div>
          </div>
        ) : null}
      </div>
      <div className="space-y-2">
        <p className="text-sm font-semibold">Shown on each saving</p>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {SAVINGS_METRICS.filter((m) => m !== "saved").map((m) => (
            <SettingCheck key={m} checked={draft.metrics[m]} onChange={(v) => setDraft({ ...draft, metrics: { ...draft.metrics, [m]: v } })}>
              {SAVINGS_METRIC_LABEL[m]}
            </SettingCheck>
          ))}
        </div>
      </div>
    </SectionCard>
  );
}

/**
 * The rows of the one list, each with a grip: drag it (mouse or finger), or focus it and press Up or Down, to move the row. The
 * rest of the row is whatever `render` gives.
 */
function CategoryRows({ items, onReorder, render }: { items: readonly Label[]; onReorder: (ids: string[]) => void; render: (l: Label) => React.ReactNode }) {
  const list = useRef<HTMLUListElement>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const focusAfter = useRef<string | null>(null);

  const move = (id: string, to: number) => {
    const ids = items.map((i) => i.id);
    const from = ids.indexOf(id);
    if (from < 0 || to < 0 || to >= ids.length || to === from) return;
    ids.splice(to, 0, ...ids.splice(from, 1));
    onReorder(ids);
  };

  function onMove(event: ReactPointerEvent<HTMLButtonElement>, id: string) {
    if (dragging !== id || !list.current) return;
    const rows = [...list.current.querySelectorAll<HTMLElement>("[data-category-row]")];
    const at = rows.findIndex((row) => {
      const r = row.getBoundingClientRect();
      return event.clientY >= r.top && event.clientY <= r.bottom;
    });
    if (at >= 0) move(id, at);
  }

  if (items.length === 0) return <p className="rounded-lg border border-dashed px-3 py-4 text-center text-sm text-muted-foreground">No categories yet. Add one below.</p>;
  return (
    <ul ref={list} className="divide-y rounded-xl border" aria-label="Savings categories">
      {items.map((l, index) => (
        <li key={l.id} data-category-row className={cn("flex items-start gap-2 bg-background px-2 py-2.5 transition-colors first:rounded-t-xl last:rounded-b-xl", dragging === l.id && "bg-primary/5 ring-2 ring-primary/40", !l.enabled && "bg-muted/30")}>
          <span aria-hidden className="mt-1 h-7 w-1 shrink-0 rounded-full" style={{ backgroundColor: l.color }} />
          <button
            type="button"
            aria-label={`Move ${l.name}. Drag, or use the Up and Down arrows.`}
            ref={(el) => {
              if (el && focusAfter.current === l.id) {
                el.focus();
                focusAfter.current = null;
              }
            }}
            onPointerDown={(e) => {
              e.preventDefault();
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // The pointer may already be gone; the drag still works without capture.
              }
              setDragging(l.id);
            }}
            onPointerMove={(e) => onMove(e, l.id)}
            onPointerUp={() => setDragging(null)}
            onPointerCancel={() => setDragging(null)}
            onKeyDown={(e) => {
              if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                e.preventDefault();
                focusAfter.current = l.id;
                move(l.id, index + (e.key === "ArrowUp" ? -1 : 1));
              }
            }}
            className="flex size-8 shrink-0 cursor-grab touch-none items-center justify-center rounded-md border text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 active:cursor-grabbing"
          >
            <GripVertical className="size-4" aria-hidden />
          </button>
          {render(l)}
        </li>
      ))}
    </ul>
  );
}
