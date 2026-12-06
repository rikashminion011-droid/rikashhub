"use client";

import { Plus, X } from "lucide-react";
import { useState } from "react";
import { SortableList } from "@/components/shared/sortable-list";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { newLabelId, type Label } from "../labels";

/**
 * Edits a list of labels kept in Settings: add, rename, recolour, reorder, turn on or off, pick the default and which ones the
 * Quick Switch moves through. Labels that were already saved cannot be removed (records may use them), only turned off; new
 * unsaved ones can.
 */
export function LabelListEditor({ title, items, saved, onChange, placeholder = "New item", hint, colors = true, defaults = true }: { title: string; items: Label[]; saved: readonly Label[]; onChange: (items: Label[]) => void; placeholder?: string; hint?: string; colors?: boolean; /** Show the Default and Quick Switch columns. */ defaults?: boolean }) {
  const [text, setText] = useState("");
  const savedIds = new Set(saved.map((l) => l.id));
  const set = (id: string, patch: Partial<Label>) => onChange(items.map((l) => (l.id === id ? { ...l, ...patch } : l)));

  return (
    <div className="space-y-2">
      <p className="text-sm font-semibold">{title}</p>
      {items.length > 1 ? <SortableList items={items.map((l) => ({ id: l.id, label: l.name }))} onChange={(ids) => onChange(ids.map((id) => items.find((l) => l.id === id)!))} /> : null}
      <ul className="divide-y rounded-xl border" aria-label={title}>
        {items.map((l) => (
          <li key={l.id} className="flex items-center gap-2 px-3 py-1.5">
            <Checkbox aria-label={`${l.name} is offered`} checked={l.enabled} onCheckedChange={(v) => set(l.id, { enabled: v === true })} />
            {colors ? <input type="color" aria-label={`Colour of ${l.name}`} value={l.color} onChange={(e) => set(l.id, { color: e.target.value })} className="size-7 cursor-pointer rounded border-0 bg-transparent" /> : null}
            <Input aria-label={`Name of ${l.name}`} value={l.name} onChange={(e) => set(l.id, { name: e.target.value })} className="h-8 max-w-56 min-w-0 flex-1 text-base sm:text-sm" />
            {defaults ? (
              <>
                <label className="flex shrink-0 cursor-pointer items-center gap-1 text-xs text-muted-foreground" title="Chosen by itself for anything new">
                  <input type="radio" name={`${title}-default`} aria-label={`${l.name} is the default`} checked={l.isDefault} disabled={!l.enabled} onChange={() => onChange(items.map((x) => ({ ...x, isDefault: x.id === l.id })))} onClick={() => l.isDefault && set(l.id, { isDefault: false })} className="accent-primary" />
                  Default
                </label>
                <label className="flex shrink-0 cursor-pointer items-center gap-1 text-xs text-muted-foreground" title="The ⇄ button beside the dropdown moves to it">
                  <Checkbox aria-label={`${l.name} is in the Quick Switch`} checked={l.quickSwitch} disabled={!l.enabled} onCheckedChange={(v) => set(l.id, { quickSwitch: v === true })} />
                  Switch
                </label>
              </>
            ) : null}
            {!savedIds.has(l.id) ? (
              <Button type="button" size="icon-sm" variant="ghost" aria-label={`Remove ${l.name}`} onClick={() => onChange(items.filter((x) => x.id !== l.id))}>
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
          if (!name || items.some((l) => l.name.toLowerCase() === name.toLowerCase())) return;
          onChange([...items, { id: newLabelId(), name, color: "#7c3aed", enabled: true, isDefault: false, quickSwitch: true }]);
          setText("");
        }}
      >
        <Input aria-label={placeholder} placeholder={placeholder} value={text} onChange={(e) => setText(e.target.value)} className="h-9 w-56 text-base sm:text-sm" />
        <Button type="submit" size="sm" variant="outline">
          <Plus /> Add
        </Button>
      </form>
      {defaults ? <p className="text-xs text-muted-foreground">Default: chosen by itself for anything new (click it again to have none). Switch: the ⇄ button beside the dropdown moves through these, in this order.</p> : null}
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

/** A labelled on/off checkbox row for settings. */
export function SettingCheck({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-sm">
      <Checkbox checked={checked} onCheckedChange={(v) => onChange(v === true)} />
      {children}
    </label>
  );
}

/** A small coloured dot for a label. */
export const LabelDot = ({ color }: { color: string }) => <span aria-hidden className="inline-block size-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />;
