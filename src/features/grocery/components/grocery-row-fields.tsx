"use client";

import { SearchSelect } from "@/components/shared/search-select";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { OTHERS_ID, formatMoney, formatQuantity, itemTotal, parseMoney, parseQuantity, type GroceryInput, type GrocerySettings } from "../model";
import type { GroceryItem } from "../server/service";

export const selectClass =
  "h-9 min-w-0 rounded-lg border border-input bg-background px-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive sm:text-sm";

export const emptyInput = (settings: GrocerySettings): GroceryInput => ({
  name: "",
  quantity: "",
  unitId: settings.fields.unit && settings.units.some((u) => u.id === settings.defaultUnitId && u.enabled) ? settings.defaultUnitId : null,
  unitOther: "",
  rate: "",
  total: "",
  notes: "",
  place: "",
  statusId: settings.defaultStatusId,
});

export const inputOf = (item: GroceryItem): GroceryInput => ({
  name: item.name,
  quantity: formatQuantity(item.quantityMilli),
  unitId: item.unitId,
  unitOther: item.unitOther ?? "",
  rate: formatMoney(item.ratePaise),
  total: formatMoney(item.totalPaise),
  notes: item.notes ?? "",
  place: item.place ?? "",
  statusId: item.statusId,
});

/** The total shown while typing: quantity × rate when both are filled, else the amount typed. */
export function liveTotal(row: GroceryInput): string {
  const q = parseQuantity(row.quantity);
  const r = parseMoney(row.rate);
  if (q && r !== null && r !== undefined) return formatMoney(itemTotal(q, r, null));
  return row.total;
}
export const totalIsWorkedOut = (row: GroceryInput) => Boolean(parseQuantity(row.quantity)) && parseMoney(row.rate) !== null && parseMoney(row.rate) !== undefined;

/** The unit dropdown, with a box for the detail when Others is chosen. Turned-off units stay on items that already use them. */
export function UnitPicker({ settings, value, other, onChange, label, compact }: { settings: GrocerySettings; value: string | null; other: string; onChange: (unitId: string | null, other: string) => void; label: string; compact?: boolean }) {
  const units = settings.units.filter((u) => u.enabled || u.id === value);
  return (
    <span className="flex min-w-0 items-center gap-1">
      <SearchSelect aria-label={`${label}: unit`} value={value ?? ""} onChange={(e) => onChange(e.target.value || null, other)} className={cn(selectClass, compact ? "h-8 w-20" : "w-24")}>
        <option value="">—</option>
        {units.map((u) => (
          <option key={u.id} value={u.id}>
            {u.name}
          </option>
        ))}
      </SearchSelect>
      {value === OTHERS_ID ? <Input aria-label={`${label}: other unit`} placeholder="Which?" value={other} onChange={(e) => onChange(value, e.target.value)} className={cn("w-24 text-base sm:text-sm", compact ? "h-8" : "h-9")} /> : null}
    </span>
  );
}

/** The status: a tick (purchased or not), or the status list, as chosen in Settings. */
export function StatusPicker({ settings, value, onChange, label, compact }: { settings: GrocerySettings; value: string; onChange: (statusId: string) => void; label: string; compact?: boolean }) {
  const current = settings.statuses.find((s) => s.id === value);
  if (settings.statusControl === "checkbox") {
    const purchased = current?.kind === "purchased";
    const pending = settings.statuses.find((s) => s.id === settings.defaultStatusId && s.kind !== "purchased") ?? settings.statuses.find((s) => s.kind === "pending" && s.enabled)!;
    const bought = settings.statuses.find((s) => s.kind === "purchased" && s.enabled)!;
    return (
      <label className="flex cursor-pointer items-center gap-2 text-sm whitespace-nowrap">
        <input type="checkbox" aria-label={`${label}: purchased`} checked={purchased} onChange={(e) => onChange(e.target.checked ? bought.id : pending.id)} className="size-4.5 accent-[var(--color-primary)]" />
        <span className={cn(purchased ? "text-success" : "text-muted-foreground")}>{purchased ? bought.name : (current?.name ?? pending.name)}</span>
      </label>
    );
  }
  const statuses = settings.statuses.filter((s) => s.enabled || s.id === value);
  return (
    <span className="flex items-center gap-1.5">
      <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: current?.color ?? "#6b7280" }} />
      <SearchSelect aria-label={`${label}: status`} value={value} onChange={(e) => onChange(e.target.value)} className={cn(selectClass, compact ? "h-8" : "", "w-36")}>
        {statuses.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </SearchSelect>
    </span>
  );
}
