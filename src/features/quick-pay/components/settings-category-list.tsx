"use client";

import { SearchSelect } from "@/components/shared/search-select";
import { ArrowDown, ArrowUp, Check, Loader2, Pencil, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/option-dialogs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { addCategoryAction, removeCategoryAction, renameCategoryAction, setKeywordsAction } from "../actions";
import { inOrder } from "../availability";
import { CATEGORY_ACTIONS, CATEGORY_ACTION_LABEL, type CategoryAction, type CategoryActionKind, type CategorySettings, type QuickPaySettingsData, type SplitPreset } from "../settings-model";
import type { CategoryOption, CategoryTreeNode, QuickPayOptions } from "../types";
import { KeywordRow } from "./keyword-editor";
import { SaveBar, useSection, type SettingsFormActions } from "./settings-sections";

const selectClass =
  "h-9 min-w-0 rounded-lg border border-input bg-background px-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive sm:text-sm";

type TreeResult = { ok: true; tree: CategoryTreeNode[] } | { ok: false; error: string };

/**
 * Quick Entry › Categories, in one list: each category with its name (rename or delete), its reasons (words that pick it when
 * typed in Quick Entry), its place in the order and what choosing it does (nothing, a Split, a Debt or Shopping Credits).
 * Names and reasons are saved as soon as they change; the order and the actions are saved together with Save changes.
 */
export function CategoryListEditor({
  kind,
  tree,
  shared,
  settings,
  options,
  presets,
  categoryActions,
  formActions,
  onTree,
  onSaved,
}: {
  kind: "DEBIT" | "CREDIT";
  /** The categories of this kind. */
  tree: CategoryTreeNode[];
  /** Debit and Credit categories together, as Quick Entry lists them (the order covers both). */
  shared: readonly CategoryOption[];
  settings: CategorySettings;
  options: Pick<QuickPayOptions, "persons" | "shoppingPlatforms">;
  presets: readonly SplitPreset[];
  categoryActions: {
    add: typeof addCategoryAction;
    rename: typeof renameCategoryAction;
    remove: typeof removeCategoryAction;
    setKeywords: typeof setKeywordsAction;
  };
  formActions: SettingsFormActions;
  onTree: (tree: CategoryTreeNode[]) => void;
  onSaved: (s: QuickPaySettingsData) => void;
}) {
  const { draft, setDraft, saving, error, dirty, save, reset } = useSection("categories", settings, formActions, onSaved);
  const [name, setName] = useState("");
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<CategoryTreeNode | null>(null);
  const [showAll, setShowAll] = useState(false);

  const ids = new Set(tree.map((c) => c.id));
  const fullOrder = inOrder(
    shared.filter((c) => !c.isSub),
    draft.order,
  ).map((c) => c.id);
  // Categories of this kind, in the saved order (new ones at the end).
  const rows = inOrder(tree, fullOrder);
  const shown = showAll ? rows : rows.slice(0, 8);

  /** Moves one category within this list, keeping the other kind's categories where they are in the shared order. */
  function move(id: string, delta: -1 | 1) {
    const mine = rows.map((r) => r.id);
    const at = mine.indexOf(id);
    const to = at + delta;
    if (at < 0 || to < 0 || to >= mine.length) return;
    [mine[at], mine[to]] = [mine[to]!, mine[at]!];
    const complete = [...fullOrder, ...mine.filter((x) => !fullOrder.includes(x))];
    let k = 0;
    const order = complete.map((x) => (ids.has(x) ? mine[k++]! : x));
    setDraft({ ...draft, order });
  }

  const actionOf = (id: string): CategoryAction => draft.actions.find((a) => a.categoryId === id) ?? { categoryId: id, action: "NONE", presetId: null, partyId: null, platformId: null };
  const setAction = (id: string, patch: Partial<CategoryAction>) => {
    const next = { ...actionOf(id), ...patch };
    const others = draft.actions.filter((a) => a.categoryId !== id);
    setDraft({ ...draft, actions: next.action === "NONE" ? others : [...others, next] });
  };

  function treeResult(result: TreeResult): string | null {
    if (!result.ok) return result.error;
    onTree(result.tree);
    return null;
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setAddError("Enter the category's name.");
    setAdding(true);
    setAddError(null);
    const problem = treeResult(await categoryActions.add({ name, kind }));
    setAdding(false);
    if (problem) return setAddError(problem);
    toast.success(`${name.trim()} added.`);
    setName("");
  }

  return (
    <div className="space-y-4">
      <form noValidate onSubmit={(e) => void add(e)} className="flex flex-wrap items-center gap-2">
        <Input aria-label="New category name" placeholder={kind === "CREDIT" ? "New category, e.g. Salary" : "New category, e.g. Travel"} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} className="h-10 min-w-0 flex-1 text-base sm:max-w-xs sm:text-sm" />
        <Button type="submit" disabled={adding}>
          {adding ? <Loader2 className="animate-spin" /> : <Plus />} Add category
        </Button>
        {addError ? (
          <p role="alert" className="w-full text-sm text-destructive">
            {addError}
          </p>
        ) : null}
      </form>

      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No categories yet. Add one above.</p>
      ) : (
        <ol className="space-y-2" aria-label="Categories">
          {shown.map((c) => {
            const index = rows.indexOf(c);
            const a = actionOf(c.id);
            return (
              <li key={c.id} className="space-y-3 rounded-xl border p-3">
                <div className="flex items-center gap-1.5">
                  <span className="w-6 shrink-0 text-xs text-muted-foreground tabular-nums">{index + 1}</span>
                  <NameField category={c} rename={async (next) => treeResult(await categoryActions.rename({ id: c.id, name: next, kind }))} />
                  <Button type="button" size="icon-sm" variant="ghost" aria-label={`Move ${c.name} up`} disabled={index === 0} onClick={() => move(c.id, -1)}>
                    <ArrowUp />
                  </Button>
                  <Button type="button" size="icon-sm" variant="ghost" aria-label={`Move ${c.name} down`} disabled={index === rows.length - 1} onClick={() => move(c.id, 1)}>
                    <ArrowDown />
                  </Button>
                  <Button type="button" size="icon-sm" variant="ghost" className="hover:text-destructive" aria-label={`Delete ${c.name}`} onClick={() => setRemoving(c)}>
                    <Trash2 />
                  </Button>
                </div>

                <div className="grid gap-3 pl-7 md:grid-cols-[1fr_auto]">
                  <div className="min-w-0 space-y-1">
                    <p className="text-xs font-semibold text-muted-foreground">Reasons that pick it</p>
                    <KeywordRow bare row={{ id: c.id, name: c.name, keywords: c.keywords, sub: false }} setKeywords={((raw: object) => categoryActions.setKeywords({ ...raw, kind })) as typeof categoryActions.setKeywords} onTree={onTree} />
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-muted-foreground">When selected</p>
                    <div className="flex flex-wrap items-center gap-2">
                      <SearchSelect aria-label={`${c.name}: when selected`} value={a.action} onChange={(e) => setAction(c.id, { action: e.target.value as CategoryActionKind })} className={selectClass}>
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
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {rows.length > 8 ? (
        <button type="button" onClick={() => setShowAll((v) => !v)} className="text-sm font-medium underline-offset-4 hover:underline">
          {showAll ? "See less" : `See all ${rows.length} categories`}
        </button>
      ) : null}

      <div className={cn("sticky bottom-[calc(var(--footer-h,0px)+0.75rem)] z-20 flex flex-wrap items-center gap-2 rounded-xl border bg-card/95 p-3 shadow-lg backdrop-blur", !dirty && "static shadow-none")}>
        <SaveBar dirty={dirty} saving={saving} error={error} onSave={save} onReset={reset} />
        <p className="w-full text-xs text-muted-foreground">Names and reasons are saved as soon as you change them. The order and what each category does are saved with Save changes.</p>
      </div>

      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={`Delete ${removing?.name ?? "this category"}?`}
        description="It leaves the category lists. Entries that already use it keep it."
        confirmLabel="Delete"
        onConfirm={async () => {
          if (!removing) return null;
          const problem = treeResult(await categoryActions.remove({ id: removing.id, kind }));
          if (problem) return problem;
          toast.success(`${removing.name} deleted.`);
          setRemoving(null);
          return null;
        }}
      />
    </div>
  );
}

function NameField({ category, rename }: { category: CategoryTreeNode; rename: (name: string) => Promise<string | null> }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(category.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function commit() {
    if (text.trim() === category.name) return setEditing(false);
    setBusy(true);
    const problem = await rename(text);
    setBusy(false);
    if (problem) return setError(problem);
    setError(null);
    setEditing(false);
    toast.success("Category renamed.");
  }
  if (!editing) {
    return (
      <button type="button" onClick={() => setEditing(true)} className="group flex min-w-0 flex-1 items-center gap-1.5 rounded-md px-1 py-1 text-left text-sm font-semibold hover:bg-muted" aria-label={`Rename ${category.name}`}>
        <span className="truncate">{category.name}</span>
        <Pencil className="size-3.5 shrink-0 text-muted-foreground opacity-60 group-hover:opacity-100" aria-hidden />
      </button>
    );
  }
  return (
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
      <Input
        autoFocus
        aria-label={`New name for ${category.name}`}
        value={text}
        maxLength={60}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            void commit();
          } else if (e.key === "Escape") setEditing(false);
        }}
        className="h-8 min-w-0 flex-1 text-base sm:max-w-56 sm:text-sm"
      />
      <Button type="button" size="icon-sm" variant="ghost" aria-label="Save name" disabled={busy} onClick={() => void commit()}>
        {busy ? <Loader2 className="animate-spin" /> : <Check />}
      </Button>
      <Button
        type="button"
        size="icon-sm"
        variant="ghost"
        aria-label="Cancel"
        onClick={() => {
          setEditing(false);
          setText(category.name);
          setError(null);
        }}
      >
        <X />
      </Button>
      {error ? (
        <p role="alert" className="w-full text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
