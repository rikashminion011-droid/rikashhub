"use client";

import { SearchSelect } from "@/components/shared/search-select";
import { Plus, X } from "lucide-react";
import { useState } from "react";
import { SortableList } from "@/components/shared/sortable-list";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { SaveBar, SectionCard, useSection, type SettingsFormActions } from "@/features/quick-pay/components/settings-sections";
import type { QuickPaySettingsData } from "@/features/quick-pay/settings-model";
import { cn } from "@/lib/utils";
import { GROCERY_FIELDS, GROCERY_FIELD_LABEL, GROCERY_PERIODS, GROCERY_PERIOD_LABEL, OTHERS_ID, STATUS_KINDS, STATUS_KIND_LABEL, type GrocerySettings } from "../model";

const selectClass = "h-9 rounded-lg border border-input bg-background px-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:text-sm";
const newId = () => crypto.randomUUID().slice(0, 12);

/** A segmented control: one button per choice, the chosen one highlighted. */
function Segmented<T extends string>({ value, choices, onChange, label }: { value: T; choices: readonly (readonly [T, string])[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex w-fit flex-wrap gap-1 rounded-xl bg-muted p-1">
      {choices.map(([v, text]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)} className={cn("h-8 rounded-lg px-3 text-sm font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50", value === v ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-background hover:text-foreground")}>
          {text}
        </button>
      ))}
    </div>
  );
}

/**
 * Grocery Notes settings: the month it opens on, which fields show, the units (add, rename, reorder, turn on or off), and the
 * status: a checkbox, or a list of statuses with colours. Units and statuses are never deleted once made, only turned off, so
 * lists that use them keep showing them.
 */
export function GrocerySettingsSection({ settings, actions, onSaved }: { settings: GrocerySettings; actions: SettingsFormActions; onSaved: (s: QuickPaySettingsData) => void }) {
  const { draft, setDraft, saving, error, dirty, save, reset } = useSection("grocery", settings, actions, onSaved);
  const [newUnit, setNewUnit] = useState("");
  const [newStatus, setNewStatus] = useState("");
  const [newPlace, setNewPlace] = useState("");
  const savedUnitIds = new Set(settings.units.map((u) => u.id));
  const savedStatusIds = new Set(settings.statuses.map((s) => s.id));
  const sortBy = <T extends { id: string }>(list: T[], ids: string[]) => ids.map((id) => list.find((x) => x.id === id)!);

  return (
    <SectionCard
      title="Grocery Notes"
      description="How the Grocery Notes page works. Units and statuses keep their identity when renamed, so past lists are never changed; turn one off instead of deleting it."
      footer={<SaveBar dirty={dirty} saving={saving} error={error} onSave={save} onReset={reset} />}
    >
      <div className="space-y-2">
        <p className="text-sm font-semibold">Opens on</p>
        <Segmented label="Grocery Notes opens on" value={draft.defaultPeriod} choices={GROCERY_PERIODS.map((p) => [p, GROCERY_PERIOD_LABEL[p]] as const)} onChange={(defaultPeriod) => setDraft({ ...draft, defaultPeriod })} />
      </div>

      <div className="space-y-2">
        <p className="text-sm font-semibold">Fields shown</p>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {GROCERY_FIELDS.map((field) => (
            <label key={field} className="flex cursor-pointer items-center gap-2 text-sm">
              <Checkbox checked={draft.fields[field]} onCheckedChange={(v) => setDraft({ ...draft, fields: { ...draft.fields, [field]: v === true } })} />
              {GROCERY_FIELD_LABEL[field]}
            </label>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">Serial number, item name and total are always shown. Hidden fields keep what was saved in them.</p>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-semibold">Units</p>
        <SortableList items={draft.units.map((u) => ({ id: u.id, label: u.name }))} onChange={(ids) => setDraft({ ...draft, units: sortBy(draft.units, ids) })} />
        <ul className="divide-y rounded-xl border" aria-label="Units">
          {draft.units.map((u) => (
            <li key={u.id} className="flex items-center gap-2 px-3 py-1.5">
              <Checkbox aria-label={`${u.name} is offered`} checked={u.enabled} onCheckedChange={(v) => setDraft({ ...draft, units: draft.units.map((x) => (x.id === u.id ? { ...x, enabled: v === true } : x)) })} />
              <Input aria-label={`Name of the unit ${u.name}`} value={u.name} disabled={u.id === OTHERS_ID} onChange={(e) => setDraft({ ...draft, units: draft.units.map((x) => (x.id === u.id ? { ...x, name: e.target.value } : x)) })} className="h-8 max-w-48 text-base sm:text-sm" />
              {u.id === OTHERS_ID ? <span className="text-xs text-muted-foreground">asks for the detail</span> : null}
              {!savedUnitIds.has(u.id) ? (
                <Button type="button" size="icon-sm" variant="ghost" aria-label={`Remove ${u.name}`} onClick={() => setDraft({ ...draft, units: draft.units.filter((x) => x.id !== u.id) })}>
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
            if (!newUnit.trim()) return;
            setDraft({ ...draft, units: [...draft.units, { id: newId(), name: newUnit.trim(), enabled: true }] });
            setNewUnit("");
          }}
        >
          <Input aria-label="New unit" placeholder="New unit, e.g. Bundle" value={newUnit} onChange={(e) => setNewUnit(e.target.value)} className="h-9 w-48 text-base sm:text-sm" />
          <Button type="submit" size="sm" variant="outline">
            <Plus /> Add unit
          </Button>
        </form>
        <label className="flex items-center gap-2 text-sm">
          Default unit
          <SearchSelect value={draft.defaultUnitId ?? ""} onChange={(e) => setDraft({ ...draft, defaultUnitId: e.target.value || null })} className={selectClass}>
            <option value="">None</option>
            {draft.units.filter((u) => u.enabled).map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </SearchSelect>
        </label>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-semibold">Status</p>
        <Segmented label="Status control" value={draft.statusControl} choices={[["checkbox", "Checkbox"], ["dropdown", "Dropdown"]] as const} onChange={(statusControl) => setDraft({ ...draft, statusControl })} />
        <p className="text-xs text-muted-foreground">{draft.statusControl === "checkbox" ? "A tick marks an item purchased; unticked items use the default status." : "Choose from the statuses below. Each one says whether it counts as purchased, pending, or not at all."}</p>
        {draft.statusControl === "dropdown" ? (
          <>
            <SortableList items={draft.statuses.map((s) => ({ id: s.id, label: s.name }))} onChange={(ids) => setDraft({ ...draft, statuses: sortBy(draft.statuses, ids) })} />
            <ul className="divide-y rounded-xl border" aria-label="Statuses">
              {draft.statuses.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center gap-2 px-3 py-1.5">
                  <Checkbox aria-label={`${s.name} is offered`} checked={s.enabled} onCheckedChange={(v) => setDraft({ ...draft, statuses: draft.statuses.map((x) => (x.id === s.id ? { ...x, enabled: v === true } : x)) })} />
                  <input type="color" aria-label={`Colour of ${s.name}`} value={s.color} onChange={(e) => setDraft({ ...draft, statuses: draft.statuses.map((x) => (x.id === s.id ? { ...x, color: e.target.value } : x)) })} className="size-8 cursor-pointer rounded border-0 bg-transparent" />
                  <Input aria-label={`Name of the status ${s.name}`} value={s.name} onChange={(e) => setDraft({ ...draft, statuses: draft.statuses.map((x) => (x.id === s.id ? { ...x, name: e.target.value } : x)) })} className="h-8 w-44 text-base sm:text-sm" />
                  <SearchSelect aria-label={`How ${s.name} counts`} value={s.kind} onChange={(e) => setDraft({ ...draft, statuses: draft.statuses.map((x) => (x.id === s.id ? { ...x, kind: e.target.value as (typeof STATUS_KINDS)[number] } : x)) })} className={selectClass}>
                    {STATUS_KINDS.map((k) => (
                      <option key={k} value={k}>
                        {STATUS_KIND_LABEL[k]}
                      </option>
                    ))}
                  </SearchSelect>
                  {!savedStatusIds.has(s.id) ? (
                    <Button type="button" size="icon-sm" variant="ghost" aria-label={`Remove ${s.name}`} onClick={() => setDraft({ ...draft, statuses: draft.statuses.filter((x) => x.id !== s.id) })}>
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
                if (!newStatus.trim()) return;
                setDraft({ ...draft, statuses: [...draft.statuses, { id: newId(), name: newStatus.trim(), color: "#64748b", kind: "pending", enabled: true }] });
                setNewStatus("");
              }}
            >
              <Input aria-label="New status" placeholder="New status" value={newStatus} onChange={(e) => setNewStatus(e.target.value)} className="h-9 w-48 text-base sm:text-sm" />
              <Button type="submit" size="sm" variant="outline">
                <Plus /> Add status
              </Button>
            </form>
          </>
        ) : null}
        <label className="flex items-center gap-2 text-sm">
          Default status
          <SearchSelect value={draft.defaultStatusId} onChange={(e) => setDraft({ ...draft, defaultStatusId: e.target.value })} className={selectClass}>
            {draft.statuses.filter((s) => s.enabled && (draft.statusControl === "dropdown" || s.kind !== "purchased")).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </SearchSelect>
        </label>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-semibold">Places of purchase offered</p>
        {draft.places.length > 0 ? (
          <ul className="flex flex-wrap gap-1.5">
            {draft.places.map((p) => (
              <li key={p} className="flex items-center gap-1 rounded-full border bg-muted/40 py-0.5 pr-1 pl-3 text-sm">
                {p}
                <button type="button" aria-label={`Remove ${p}`} onClick={() => setDraft({ ...draft, places: draft.places.filter((x) => x !== p) })} className="rounded-full p-1 text-muted-foreground hover:text-destructive">
                  <X className="size-3" />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const p = newPlace.trim();
            if (!p || draft.places.includes(p)) return;
            setDraft({ ...draft, places: [...draft.places, p] });
            setNewPlace("");
          }}
        >
          <Input aria-label="New place of purchase" placeholder="e.g. D Mart" value={newPlace} onChange={(e) => setNewPlace(e.target.value)} className="h-9 w-48 text-base sm:text-sm" />
          <Button type="submit" size="sm" variant="outline">
            <Plus /> Add place
          </Button>
        </form>
        <p className="text-xs text-muted-foreground">Any other place can still be typed; places you used before are offered too.</p>
      </div>
    </SectionCard>
  );
}
