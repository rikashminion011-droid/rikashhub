"use client";

import { GripVertical, Plus, X } from "lucide-react";
import { useRef, useState } from "react";
import { SearchSelect } from "@/components/shared/search-select";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { OTHERS_ID, STATUS_KINDS, STATUS_KIND_LABEL, type StatusKind } from "@/features/grocery/model";
import { Field, selectClass } from "@/features/life/components/fields";
import { newLabelId } from "@/features/life/labels";
import { SaveBar, SectionCard, useSection, type SettingsFormActions } from "@/features/quick-pay/components/settings-sections";
import type { QuickPaySettingsData, SettingsSection } from "@/features/quick-pay/settings-model";
import type { SettingsPage, SettingsTab } from "@/features/quick-pay/settings-tabs";
import { cn } from "@/lib/utils";

/** One choice of a dropdown, whichever page it belongs to. */
interface Option {
  id: string;
  name: string;
  color?: string;
  enabled?: boolean;
  kind?: StatusKind;
  /** Chosen by itself for something new. */
  isDefault?: boolean;
  quickSwitch?: boolean;
}
interface List {
  section: SettingsSection;
  key: string;
  title: string;
  hint?: string;
  shape: "label" | "status" | "unit" | "text";
}
type Place = { page: SettingsPage; tab?: SettingsTab; label: string };

/** Every page with dropdowns of its own, their lists, and where the ones with more to set are kept. */
const PAGES: { id: string; label: string; lists: List[]; places?: Place[] }[] = [
  { id: "reminders", label: "Reminders", lists: [{ section: "reminders", key: "categories", title: "Category", shape: "label" }] },
  { id: "todo", label: "To-Do List", lists: [{ section: "todo", key: "categories", title: "Category", hint: "The colour is the sticky note's colour.", shape: "label" }] },
  { id: "planner", label: "Daily Planner", lists: [{ section: "planner", key: "categories", title: "Activity category", shape: "label" }] },
  { id: "habits", label: "Challenges", lists: [{ section: "habits", key: "categories", title: "Category", shape: "label" }] },
  { id: "savings", label: "My Savings", lists: [{ section: "savings", key: "categories", title: "Category", shape: "label" }] },
  {
    id: "calories",
    label: "Calories",
    lists: [
      { section: "calories", key: "sessions", title: "Meal", shape: "label" },
      { section: "calories", key: "units", title: "Unit", shape: "text" },
    ],
  },
  {
    id: "grocery",
    label: "Grocery Notes",
    lists: [
      { section: "grocery", key: "units", title: "Unit", shape: "unit" },
      { section: "grocery", key: "statuses", title: "Status", hint: "Used when the status is a list, chosen in Settings › Grocery Notes.", shape: "status" },
    ],
  },
  { id: "scroll", label: "Less Scrolling", lists: [{ section: "scroll", key: "swaps", title: "Do instead", shape: "label" }] },
  {
    id: "quick-entry",
    label: "Quick Entry",
    lists: [],
    places: [
      { page: "quick-entry", tab: "categories", label: "Categories and sub categories" },
      { page: "quick-entry", tab: "banks", label: "Banks and accounts" },
      { page: "quick-entry", tab: "split", label: "People to split with" },
      { page: "quick-entry", tab: "food", label: "Food items and prices" },
    ],
  },
  { id: "credit-portal", label: "Credit Portal", lists: [], places: [{ page: "credit-portal", label: "Cards" }] },
];

/** Settings > Dropdowns: choose a page and see each of its dropdowns under its own title, to add, rename, recolour, turn off or drag into order. */
export function DropdownsSection({ settings, actions, onSaved, onOpen }: { settings: QuickPaySettingsData; actions: SettingsFormActions; onSaved: (s: QuickPaySettingsData) => void; /** Opens another part of Settings. */ onOpen: (page: SettingsPage, tab?: SettingsTab) => void }) {
  const [id, setId] = useState(PAGES[0]!.id);
  const page = PAGES.find((p) => p.id === id)!;
  return (
    <div className="space-y-4">
      <Field label="Page">
        <SearchSelect value={id} onChange={(e) => setId(e.target.value)} className={cn(selectClass, "max-w-xs")}>
          {PAGES.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </SearchSelect>
      </Field>
      {page.lists.map((l) => (
        <ListCard key={`${l.section}.${l.key}`} list={l} settings={settings} actions={actions} onSaved={onSaved} />
      ))}
      {page.places ? (
        <SectionCard title={`${page.label} lists`} description="These have more to set, so each has its own place." footer={null}>
          <div className="flex flex-wrap gap-2">
            {page.places.map((p) => (
              <Button key={p.label} type="button" variant="outline" onClick={() => onOpen(p.page, p.tab)}>
                {p.label}
              </Button>
            ))}
          </div>
        </SectionCard>
      ) : null}
      {page.lists.length ? <p className="text-xs text-muted-foreground">A choice that was already saved can be renamed or turned off, not deleted, so no record loses it.</p> : null}
    </div>
  );
}

function ListCard({ list, settings, actions, onSaved }: { list: List; settings: QuickPaySettingsData; actions: SettingsFormActions; onSaved: (s: QuickPaySettingsData) => void }) {
  const saved = settings[list.section];
  const { draft, setDraft, saving, error, dirty, save, reset } = useSection(list.section, saved, actions, onSaved);
  const read = (from: unknown): Option[] => {
    const raw = (from as Record<string, unknown>)[list.key];
    // Plain words have no id: their place is their id while editing.
    return list.shape === "text" ? (raw as string[]).map((name, i) => ({ id: String(i), name })) : (raw as Option[]);
  };
  const write = (items: Option[]) => setDraft({ ...(draft as object), [list.key]: list.shape === "text" ? items.map((i) => i.name) : items } as typeof draft);
  const items = read(draft);
  const savedIds = new Set(list.shape === "text" ? [] : read(saved).map((i) => i.id));
  return (
    <SectionCard title={list.title} description={list.hint ?? "Add, rename, turn off or drag into order."} footer={<SaveBar dirty={dirty} saving={saving} error={error} onSave={save} onReset={reset} />}>
      <OptionRows title={list.title} items={items} fixed={(o) => savedIds.has(o.id)} shape={list.shape} onChange={write} />
    </SectionCard>
  );
}

function OptionRows({ title, items, fixed, shape, onChange }: { title: string; items: Option[]; fixed: (o: Option) => boolean; shape: List["shape"]; onChange: (items: Option[]) => void }) {
  const list = useRef<HTMLUListElement>(null);
  const [held, setHeld] = useState<number | null>(null);
  const [text, setText] = useState("");
  const set = (at: number, patch: Partial<Option>) => onChange(items.map((o, i) => (i === at ? { ...o, ...patch } : o)));
  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length || to === from) return;
    const next = [...items];
    next.splice(to, 0, ...next.splice(from, 1));
    onChange(next);
  };
  return (
    <div className="space-y-2">
      <ul ref={list} className="divide-y rounded-xl border" aria-label={title}>
        {items.map((o, i) => (
          <li key={shape === "text" ? i : o.id} data-row className={cn("flex items-center gap-2 px-2 py-1.5", held === i && "bg-primary/10", o.enabled === false && "opacity-60")}>
            <button
              type="button"
              aria-label={`Move ${o.name}. Drag, or use the Up and Down arrows.`}
              onPointerDown={(e) => {
                e.preventDefault();
                e.currentTarget.focus();
                // Held by the list: the row under the pointer changes as it moves.
                list.current?.setPointerCapture(e.pointerId);
                const box = list.current!;
                let at = i;
                let now = items;
                setHeld(i);
                const onMove = (ev: PointerEvent) => {
                  const rows = [...box.querySelectorAll<HTMLElement>("[data-row]")];
                  const to = rows.findIndex((row) => {
                    const r = row.getBoundingClientRect();
                    return ev.clientY >= r.top && ev.clientY <= r.bottom;
                  });
                  if (to < 0 || to === at) return;
                  now = [...now];
                  now.splice(to, 0, ...now.splice(at, 1));
                  at = to;
                  setHeld(to);
                  onChange(now);
                };
                const onEnd = () => {
                  setHeld(null);
                  box.removeEventListener("pointermove", onMove);
                  box.removeEventListener("pointerup", onEnd);
                  box.removeEventListener("pointercancel", onEnd);
                };
                box.addEventListener("pointermove", onMove);
                box.addEventListener("pointerup", onEnd);
                box.addEventListener("pointercancel", onEnd);
              }}
              onKeyDown={(e) => {
                if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
                e.preventDefault();
                const to = i + (e.key === "ArrowUp" ? -1 : 1);
                move(i, to);
                requestAnimationFrame(() => list.current?.querySelectorAll<HTMLElement>("[data-row] > button:first-child")[to]?.focus());
              }}
              className="flex size-9 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 active:cursor-grabbing"
            >
              <GripVertical className="size-4" aria-hidden />
            </button>
            {o.enabled !== undefined ? <Checkbox aria-label={`${o.name} is offered`} checked={o.enabled} disabled={o.id === OTHERS_ID && shape === "unit"} onCheckedChange={(v) => set(i, { enabled: v === true })} /> : null}
            {o.color ? <input type="color" aria-label={`Colour of ${o.name}`} value={o.color} onChange={(e) => set(i, { color: e.target.value })} className="size-7 shrink-0 cursor-pointer rounded border-0 bg-transparent" /> : null}
            <Input aria-label={`Name of ${o.name}`} value={o.name} maxLength={shape === "text" ? 20 : 40} disabled={shape === "unit" && o.id === OTHERS_ID} onChange={(e) => set(i, { name: e.target.value })} className="h-9 min-w-0 flex-1 text-base sm:text-sm" />
            {shape === "status" ? (
              <SearchSelect aria-label={`How ${o.name} counts`} value={o.kind ?? "pending"} onChange={(e) => set(i, { kind: e.target.value as StatusKind })} className={cn(selectClass, "w-28 shrink-0 sm:w-44")}>
                {STATUS_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {STATUS_KIND_LABEL[k]}
                  </option>
                ))}
              </SearchSelect>
            ) : null}
            {!fixed(o) && items.length > 1 ? (
              <Button type="button" size="icon-sm" variant="ghost" aria-label={`Remove ${o.name}`} onClick={() => onChange(items.filter((_, x) => x !== i))}>
                <X />
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      <form
        className="flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const name = text.trim();
          if (!name || items.some((o) => o.name.toLowerCase() === name.toLowerCase())) return;
          const id = newLabelId();
          onChange([...items, shape === "label" ? { id, name, color: "#7c3aed", enabled: true, isDefault: false, quickSwitch: true } : shape === "status" ? { id, name, color: "#7c3aed", kind: "pending", enabled: true } : { id, name, enabled: true }]);
          setText("");
        }}
      >
        <Input aria-label={`New ${title.toLowerCase()}`} placeholder="Add a choice" value={text} maxLength={shape === "text" ? 20 : 40} onChange={(e) => setText(e.target.value)} className="h-9 max-w-64 text-base sm:text-sm" />
        <Button type="submit" size="sm" variant="outline" disabled={!text.trim()}>
          <Plus /> Add
        </Button>
      </form>
    </div>
  );
}
