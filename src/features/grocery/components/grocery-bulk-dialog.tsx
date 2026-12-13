"use client";

import { Loader2, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { GroceryActions } from "../actions";
import type { GroceryInput, GrocerySettings } from "../model";
import type { GroceryItem } from "../server/service";
import { StatusPicker, UnitPicker, emptyInput, inputOf, liveTotal, totalIsWorkedOut } from "./grocery-row-fields";

type Row = GroceryInput & { key: string };
type RowErrors = Partial<Record<keyof GroceryInput, string>>;
const newKey = () => crypto.randomUUID();

/**
 * Add Bulk for Grocery Notes, like the one in Transaction History: a sheet of rows to fill in, add to and delete from before
 * anything is saved, then one Save for all of them. Opened with one item, it edits that item instead.
 */
export function GroceryBulkDialog({
  open,
  onOpenChange,
  month,
  settings,
  places,
  editing,
  actions,
  onItems,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  month: string;
  settings: GrocerySettings;
  places: string[];
  /** The item to edit, or null for Add Bulk. */
  editing: GroceryItem | null;
  actions: Pick<GroceryActions, "add" | "update">;
  onItems: (items: GroceryItem[]) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-[min(96rem,calc(100vw-2rem))]">
        {open ? <Body key={editing?.id ?? "bulk"} month={month} settings={settings} places={places} editing={editing} actions={actions} onItems={onItems} onClose={() => onOpenChange(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function Body({ month, settings, places, editing, actions, onItems, onClose }: { month: string; settings: GrocerySettings; places: string[]; editing: GroceryItem | null; actions: Pick<GroceryActions, "add" | "update">; onItems: (items: GroceryItem[]) => void; onClose: () => void }) {
  const blank = (): Row => ({ ...emptyInput(settings), key: newKey() });
  const [rows, setRows] = useState<Row[]>(() => (editing ? [{ ...inputOf(editing), key: editing.id }] : [blank(), blank(), blank()]));
  const [errors, setErrors] = useState<Record<string, RowErrors>>({});
  const [saving, setSaving] = useState(false);
  const f = settings.fields;
  const filled = (r: Row) => r.name.trim() !== "" || r.quantity.trim() !== "" || r.rate.trim() !== "" || r.total.trim() !== "" || r.notes.trim() !== "";

  const patch = (key: string, change: Partial<GroceryInput>) => {
    setRows((list) => list.map((r) => (r.key === key ? { ...r, ...change } : r)));
    setErrors((e) => (e[key] ? { ...e, [key]: {} } : e));
  };

  async function save() {
    const toSave = editing ? rows : rows.filter(filled);
    if (toSave.length === 0) return toast.error("Fill in at least one item.");
    setSaving(true);
    const payload = toSave.map((r) => ({ ...r, total: totalIsWorkedOut(r) ? "" : r.total }));
    const result = editing ? await actions.update({ id: editing.id, month, row: payload[0] }) : await actions.add({ month, rows: payload });
    setSaving(false);
    if (!result.ok) {
      if (result.rowErrors) setErrors(Object.fromEntries(Object.entries(result.rowErrors).map(([i, e]) => [toSave[Number(i)]!.key, e])));
      return toast.error(result.error);
    }
    onItems(result.items);
    toast.success(editing ? "Item saved." : `${toSave.length} item${toSave.length === 1 ? "" : "s"} added.`);
    onClose();
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{editing ? `Edit item ${editing.serial}` : "Add Bulk"}</DialogTitle>
        <DialogDescription>{editing ? "Change any field, then save." : "Fill in as many rows as you need, add or delete rows, then save them all at once. Empty rows are skipped."}</DialogDescription>
      </DialogHeader>
      <datalist id="grocery-places">
        {[...new Set([...settings.places, ...places])].map((p) => (
          <option key={p} value={p} />
        ))}
      </datalist>
      <ol className="space-y-2">
        {rows.map((row, i) => {
          const e = errors[row.key] ?? {};
          const label = `Row ${i + 1}`;
          const worked = totalIsWorkedOut(row);
          return (
            <li key={row.key} className="rounded-xl border p-2.5">
              <div className="flex flex-wrap items-start gap-2">
                <span className="mt-2 w-6 shrink-0 text-xs font-semibold text-muted-foreground tabular-nums">{editing ? editing.serial : i + 1}</span>
                <div className="min-w-40 flex-1">
                  <Input aria-label={`${label}: item name`} aria-invalid={!!e.name} placeholder="Item name" value={row.name} onChange={(ev) => patch(row.key, { name: ev.target.value })} className="h-9 text-base sm:text-sm" autoFocus={i === 0} />
                </div>
                {f.quantity ? (
                  <span className="flex items-center gap-1">
                    <Input aria-label={`${label}: quantity`} aria-invalid={!!e.quantity} inputMode="decimal" placeholder="Qty" value={row.quantity} onChange={(ev) => patch(row.key, { quantity: ev.target.value })} className="h-9 w-16 text-base sm:text-sm" />
                    {f.unit ? <UnitPicker settings={settings} value={row.unitId} other={row.unitOther} label={label} onChange={(unitId, unitOther) => patch(row.key, { unitId, unitOther })} /> : null}
                  </span>
                ) : null}
                {f.rate ? <Input aria-label={`${label}: rate`} aria-invalid={!!e.rate} inputMode="decimal" placeholder="Rate ₹" value={row.rate} onChange={(ev) => patch(row.key, { rate: ev.target.value })} className="h-9 w-20 text-base sm:text-sm" /> : null}
                <Input
                  aria-label={`${label}: total amount`}
                  aria-invalid={!!e.total}
                  inputMode="decimal"
                  placeholder="Total ₹"
                  readOnly={worked}
                  title={worked ? "Quantity × rate" : undefined}
                  value={worked ? liveTotal(row) : row.total}
                  onChange={(ev) => patch(row.key, { total: ev.target.value })}
                  className={cn("h-9 w-24 text-base tabular-nums sm:text-sm", worked && "bg-muted/60")}
                />
                {f.status ? <StatusPicker settings={settings} value={row.statusId} label={label} onChange={(statusId) => patch(row.key, { statusId })} /> : null}
                {!editing ? (
                  <Button type="button" size="icon-sm" variant="ghost" aria-label={`Delete ${label.toLowerCase()}`} disabled={rows.length <= 1} onClick={() => setRows((l) => l.filter((r) => r.key !== row.key))} className="mt-0.5">
                    <Trash2 />
                  </Button>
                ) : null}
              </div>
              {f.notes || f.place ? (
                <div className="mt-2 flex flex-wrap gap-2 pl-8">
                  {f.place ? <Input aria-label={`${label}: place of purchase`} list="grocery-places" placeholder="Place of purchase" value={row.place} onChange={(ev) => patch(row.key, { place: ev.target.value })} className="h-9 w-48 text-base sm:text-sm" /> : null}
                  {f.notes ? <Input aria-label={`${label}: notes`} placeholder="Notes" value={row.notes} onChange={(ev) => patch(row.key, { notes: ev.target.value })} className="h-9 min-w-40 flex-1 text-base sm:text-sm" /> : null}
                </div>
              ) : null}
              {Object.values(e).some(Boolean) ? (
                <p role="alert" className="mt-1 pl-8 text-xs text-destructive">
                  {Object.values(e).filter(Boolean).join(" ")}
                </p>
              ) : null}
            </li>
          );
        })}
      </ol>
      <DialogFooter className="flex-wrap gap-2 sm:justify-between">
        {!editing ? (
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setRows((l) => [...l, blank()])} disabled={rows.length >= 300}>
              <Plus /> Add row
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setRows((l) => [...l, ...Array.from({ length: 5 }, blank)].slice(0, 300))} disabled={rows.length >= 300}>
              Add 5 rows
            </Button>
          </div>
        ) : (
          <span />
        )}
        <Button type="button" onClick={() => void save()} disabled={saving}>
          {saving ? <Loader2 className="animate-spin" /> : null}
          {editing ? "Save item" : `Save ${rows.filter(filled).length || ""} item${rows.filter(filled).length === 1 ? "" : "s"}`}
        </Button>
      </DialogFooter>
    </>
  );
}
