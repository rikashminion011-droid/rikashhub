"use client";

import { SearchSelect } from "@/components/shared/search-select";
import { ChevronLeft, ChevronRight, Copy, CopyPlus, Loader2, Pencil, Plus, Search, Settings2, Trash2 } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Fragment, useMemo, useState, useTransition, type FocusEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { ChoiceControl } from "@/components/shared/choice-control";
import { MonthPicker } from "@/components/shared/date-picker";
import { ConfirmDialog } from "@/components/shared/option-dialogs";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { arrowButton } from "@/features/credit-portal/components/period-filter";
import { formatINR } from "@/lib/finance";
import { shiftMonth } from "@/lib/date-range";
import { cn } from "@/lib/utils";
import type { GroceryActions } from "../actions";
import { formatQuantity, groceryTotals, statusOf, unitLabel, type GroceryInput, type GrocerySettings } from "../model";
import type { GroceryItem } from "../server/service";
import { GroceryBulkDialog } from "./grocery-bulk-dialog";
import { StatusPicker, UnitPicker, inputOf, liveTotal, selectClass, totalIsWorkedOut } from "./grocery-row-fields";

const SORTS = { serial: "Serial number", name: "Item name", total: "Total amount", status: "Status", place: "Place of purchase" } as const;
const GROUPS = { none: "No grouping", status: "Status", place: "Place of purchase" } as const;
type Sort = keyof typeof SORTS;
type Group = keyof typeof GROUPS;

const monthName = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });

/**
 * Grocery Notes for one month: the list (a compact editable table on a computer, cards on a phone), what it comes to, and what
 * has been bought and is still to buy. Items can be searched, filtered, sorted, grouped, edited in place, duplicated, copied from
 * another month and have their status changed together.
 */
export function GroceryView({ month, today, initialItems, settings, places, actions }: { month: string; today: string; initialItems: GroceryItem[]; settings: GrocerySettings; places: string[]; actions: GroceryActions }) {
  const router = useRouter();
  const pathname = usePathname();
  const [navigating, startNav] = useTransition();
  const [items, setItems] = useState(initialItems);
  const [seenMonth, setSeenMonth] = useState(month);
  if (seenMonth !== month) {
    setSeenMonth(month);
    setItems(initialItems);
  }
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [placeFilter, setPlaceFilter] = useState("");
  const [sort, setSort] = useState<Sort>("serial");
  const [group, setGroup] = useState<Group>("none");
  const [selected, setSelected] = useState<string[]>([]);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [editing, setEditing] = useState<GroceryItem | null>(null);
  const [copyOpen, setCopyOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const f = settings.fields;

  const go = (m: string) => startNav(() => router.push(`${pathname}?month=${m}`, { scroll: false }));
  const totals = groceryTotals(items, settings);
  const allPlaces = useMemo(() => [...new Set(items.flatMap((i) => (i.place ? [i.place] : [])))].sort(), [items]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = items.filter(
      (i) =>
        (!q || [i.name, i.notes ?? "", i.place ?? ""].some((t) => t.toLowerCase().includes(q))) &&
        (!statusFilter || (statusFilter.startsWith("kind:") ? statusOf(settings, i.statusId).kind === statusFilter.slice(5) : i.statusId === statusFilter)) &&
        (!placeFilter || (placeFilter === "__none" ? !i.place : i.place === placeFilter)),
    );
    const by: Record<Sort, (a: GroceryItem, b: GroceryItem) => number> = {
      serial: (a, b) => a.serial - b.serial,
      name: (a, b) => a.name.localeCompare(b.name),
      total: (a, b) => b.totalPaise - a.totalPaise,
      status: (a, b) => settings.statuses.findIndex((s) => s.id === a.statusId) - settings.statuses.findIndex((s) => s.id === b.statusId),
      place: (a, b) => (a.place ?? "~").localeCompare(b.place ?? "~"),
    };
    return [...list].sort((a, b) => by[sort](a, b) || a.serial - b.serial);
  }, [items, query, statusFilter, placeFilter, sort, settings]);

  const groups = useMemo(() => {
    if (group === "none") return [{ key: "all", label: "", items: shown }];
    const map = new Map<string, GroceryItem[]>();
    for (const i of shown) {
      const k = group === "status" ? statusOf(settings, i.statusId).name : (i.place ?? "No place");
      map.set(k, [...(map.get(k) ?? []), i]);
    }
    return [...map.entries()].map(([label, list]) => ({ key: label, label, items: list }));
  }, [shown, group, settings]);

  async function run<T extends { ok: true; items: GroceryItem[] } | { ok: false; error: string }>(promise: Promise<T>, done?: (r: Extract<T, { ok: true }>) => void) {
    setBusy(true);
    const result = await promise;
    setBusy(false);
    if (!result.ok) {
      toast.error(result.error);
      return false;
    }
    setItems(result.items);
    done?.(result as Extract<T, { ok: true }>);
    return true;
  }

  const setStatus = (ids: string[], statusId: string) => run(actions.setStatus({ ids, month, statusId }));
  const duplicate = (ids: string[]) => run(actions.copy({ ids, toMonth: month, month }), (r) => toast.success(`${r.copied} item${r.copied === 1 ? "" : "s"} duplicated.`));
  const save = (item: GroceryItem, row: GroceryInput) => run(actions.update({ id: item.id, month, row: { ...row, total: totalIsWorkedOut(row) ? "" : row.total } }));
  const allSelected = shown.length > 0 && shown.every((i) => selected.includes(i.id));
  const toggle = (id: string, on: boolean) => setSelected((s) => (on ? [...new Set([...s, id])] : s.filter((x) => x !== id)));
  const chosen = selected.filter((id) => items.some((i) => i.id === id));

  return (
    <div className="space-y-4 pb-20 sm:pb-0">
      {/* Month, and the main actions */}
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex items-center gap-1.5">
          <button type="button" aria-label="Previous month" title="Previous month" onClick={() => go(shiftMonth(month, -1))} className={arrowButton}>
            <ChevronLeft className="size-4" />
          </button>
          <MonthPicker value={month} ariaLabel="Month" className="w-44" onChange={(m) => m && go(m)} />
          <button type="button" aria-label="Next month" title="Next month" onClick={() => go(shiftMonth(month, 1))} className={arrowButton}>
            <ChevronRight className="size-4" />
          </button>
          {month !== today.slice(0, 7) ? (
            <Button type="button" variant="ghost" size="sm" onClick={() => go(today.slice(0, 7))}>
              This month
            </Button>
          ) : null}
          {navigating ? <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Loading" /> : null}
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button
            type="button"
            onClick={() => {
              setEditing(null);
              setBulkOpen(true);
            }}
            className="max-sm:fixed max-sm:right-4 max-sm:bottom-4 max-sm:z-30 max-sm:shadow-lg"
          >
            <Plus /> Add Bulk
          </Button>
          <Button type="button" variant="outline" onClick={() => setCopyOpen(true)}>
            <Copy /> <span className="hidden sm:inline">Copy from another month</span>
            <span className="sm:hidden">Copy</span>
          </Button>
          <Link href="/quick-pay/settings?page=grocery" className={cn(buttonVariants({ variant: "outline", size: "icon" }))} aria-label="Grocery Notes settings" title="Grocery Notes settings">
            <Settings2 />
          </Link>
        </div>
      </div>

      {/* What the list comes to */}
      <dl className="grid grid-cols-3 gap-2 sm:gap-3">
        {(
          [
            ["Overall value", totals.overallPaise, "", `${totals.count} item${totals.count === 1 ? "" : "s"}`],
            ["Purchased", totals.purchasedPaise, "text-success", `${totals.purchasedCount} bought`],
            ["Pending", totals.pendingPaise, totals.pendingPaise > 0 ? "text-destructive" : "", "still to buy"],
          ] as const
        ).map(([label, value, tone, hint]) => (
          <div key={label} className="rounded-xl border bg-card p-2.5 sm:p-4">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className={cn("text-base font-semibold tabular-nums sm:text-2xl", tone)}>{formatINR(value)}</dd>
            <dd className="text-[11px] text-muted-foreground">{hint}</dd>
          </div>
        ))}
      </dl>

      {/* Search, filters, sorting, grouping */}
      <div className="flex flex-wrap items-center gap-2" role="search" aria-label="Find grocery items">
        <div className="relative min-w-44 flex-1 sm:max-w-xs">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input aria-label="Search grocery items" placeholder="Search items, notes, places" value={query} onChange={(e) => setQuery(e.target.value)} className="h-9 pl-8 text-base sm:text-sm" />
        </div>
        {f.status ? (
          <SearchSelect aria-label="Filter by status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={selectClass}>
            <option value="">All statuses</option>
            <option value="kind:pending">Still to buy</option>
            <option value="kind:purchased">Purchased</option>
            {settings.statusControl === "dropdown"
              ? settings.statuses.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))
              : null}
          </SearchSelect>
        ) : null}
        {f.place ? (
          <SearchSelect aria-label="Filter by place of purchase" value={placeFilter} onChange={(e) => setPlaceFilter(e.target.value)} className={selectClass}>
            <option value="">All places</option>
            {allPlaces.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
            <option value="__none">No place</option>
          </SearchSelect>
        ) : null}
        <ChoiceControl label="Sort by" choices={(Object.keys(SORTS) as Sort[]).map((k) => ({ value: k, label: `Sort: ${SORTS[k]}` }))} value={sort} onChange={setSort} />
        <ChoiceControl label="Group by" choices={(Object.keys(GROUPS) as Group[]).map((k) => ({ value: k, label: k === "none" ? "No groups" : GROUPS[k] }))} value={group} onChange={setGroup} />
      </div>

      {/* Selected items: change status together, duplicate, delete */}
      {chosen.length > 0 ? (
        <div className="sticky top-2 z-20 flex flex-wrap items-center gap-2 rounded-xl border bg-background/95 p-2 shadow-sm backdrop-blur" role="toolbar" aria-label="Selected items">
          <span className="px-1 text-sm font-medium">{chosen.length} selected</span>
          {f.status ? (
            <SearchSelect aria-label="Set the status of the selected items" value="" disabled={busy} onChange={(e) => e.target.value && void setStatus(chosen, e.target.value)} className={selectClass}>
              <option value="">Set status…</option>
              {settings.statuses
                .filter((s) => s.enabled && (settings.statusControl === "dropdown" || s.kind !== "excluded"))
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </SearchSelect>
          ) : null}
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void duplicate(chosen)}>
            <CopyPlus /> Duplicate
          </Button>
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setConfirmDelete(chosen)} className="text-destructive">
            <Trash2 /> Delete
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setSelected([])}>
            Clear
          </Button>
        </div>
      ) : null}

      {items.length === 0 ? (
        <div className="rounded-xl border border-dashed p-8 text-center">
          <p className="font-medium">No grocery items for {monthName(month)} yet.</p>
          <p className="mt-1 text-sm text-muted-foreground">Use Add Bulk to write the list, or copy items from another month.</p>
        </div>
      ) : shown.length === 0 ? (
        <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">No items match the search or filters.</p>
      ) : (
        <>
          {/* Computer: a compact table you can edit in place */}
          <div className="hidden overflow-x-auto rounded-xl border md:block">
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-10 bg-muted/80 text-left text-xs text-muted-foreground backdrop-blur">
                <tr>
                  <th className="w-8 px-2 py-2">
                    <input type="checkbox" aria-label="Select every item shown" checked={allSelected} onChange={(e) => setSelected(e.target.checked ? shown.map((i) => i.id) : [])} className="size-4" />
                  </th>
                  <th className="w-10 px-2 py-2">S.No</th>
                  <th className="px-2 py-2">Item Name</th>
                  {f.quantity ? <th className="px-2 py-2">Quantity</th> : null}
                  {f.rate ? <th className="px-2 py-2">Rate</th> : null}
                  <th className="px-2 py-2 text-right">Total</th>
                  {f.notes ? <th className="px-2 py-2">Notes</th> : null}
                  {f.place ? <th className="px-2 py-2">Place of Purchase</th> : null}
                  {f.status ? <th className="px-2 py-2">Status</th> : null}
                  <th className="w-20 px-2 py-2">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => (
                  <Fragment key={g.key}>
                    {g.label ? (
                      <tr className="bg-muted/40">
                        <td colSpan={12} className="px-3 py-1.5 text-xs font-semibold">
                          {g.label} · {g.items.length} · {formatINR(g.items.reduce((s, i) => s + i.totalPaise, 0))}
                        </td>
                      </tr>
                    ) : null}
                    {g.items.map((item) => (
                      <EditableRow
                        key={`${item.id}:${item.statusId}:${item.totalPaise}:${item.name}`}
                        item={item}
                        settings={settings}
                        selected={selected.includes(item.id)}
                        onSelect={(on) => toggle(item.id, on)}
                        onSave={(row) => save(item, row)}
                        onStatus={(statusId) => void setStatus([item.id], statusId)}
                        onDuplicate={() => void duplicate([item.id])}
                        onDelete={() => setConfirmDelete([item.id])}
                      />
                    ))}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>

          {/* Phone: compact cards with the status at hand */}
          <div className="space-y-3 md:hidden">
            {groups.map((g) => (
              <section key={g.key} className="space-y-2" aria-label={g.label || undefined}>
                {g.label ? <h3 className="text-xs font-semibold text-muted-foreground">{g.label}</h3> : null}
                <ul className="space-y-2">
                  {g.items.map((item) => {
                    const status = statusOf(settings, item.statusId);
                    return (
                      <li key={item.id} className={cn("rounded-xl border bg-card p-3", status.kind === "purchased" && "bg-success/5", status.kind === "excluded" && "opacity-60")}>
                        <div className="flex items-start gap-2.5">
                          <input type="checkbox" aria-label={`Select ${item.name}`} checked={selected.includes(item.id)} onChange={(e) => toggle(item.id, e.target.checked)} className="mt-1 size-4" />
                          <div className="min-w-0 flex-1">
                            <p className={cn("font-medium", status.kind === "purchased" && "text-muted-foreground line-through")}>
                              <span className="mr-1.5 text-xs text-muted-foreground tabular-nums">{item.serial}.</span>
                              {item.name}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {[f.quantity && item.quantityMilli !== null ? `${formatQuantity(item.quantityMilli)} ${f.unit ? unitLabel(settings, item.unitId, item.unitOther) : ""}`.trim() : "", f.rate && item.ratePaise !== null ? `@ ${formatINR(item.ratePaise)}` : "", f.place ? (item.place ?? "") : ""].filter(Boolean).join(" · ")}
                            </p>
                            {f.notes && item.notes ? <p className="mt-0.5 text-xs">{item.notes}</p> : null}
                          </div>
                          <p className="font-semibold tabular-nums">{formatINR(item.totalPaise)}</p>
                        </div>
                        <div className="mt-2 flex items-center gap-1 border-t pt-2">
                          {f.status ? <StatusPicker settings={settings} value={item.statusId} label={item.name} compact onChange={(s) => void setStatus([item.id], s)} /> : null}
                          <span className="ml-auto" />
                          <Button type="button" size="icon-sm" variant="ghost" aria-label={`Edit ${item.name}`} onClick={() => { setEditing(item); setBulkOpen(true); }}>
                            <Pencil />
                          </Button>
                          <Button type="button" size="icon-sm" variant="ghost" aria-label={`Duplicate ${item.name}`} onClick={() => void duplicate([item.id])}>
                            <CopyPlus />
                          </Button>
                          <Button type="button" size="icon-sm" variant="ghost" aria-label={`Delete ${item.name}`} onClick={() => setConfirmDelete([item.id])}>
                            <Trash2 />
                          </Button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        </>
      )}

      <datalist id="grocery-places-table">
        {[...new Set([...settings.places, ...places])].map((p) => (
          <option key={p} value={p} />
        ))}
      </datalist>
      <GroceryBulkDialog open={bulkOpen} onOpenChange={setBulkOpen} month={month} settings={settings} places={places} editing={editing} actions={actions} onItems={setItems} />
      <CopyFromMonthDialog open={copyOpen} onOpenChange={setCopyOpen} month={month} actions={actions} settings={settings} onItems={setItems} />
      <ConfirmDialog
        open={confirmDelete !== null}
        onOpenChange={(open) => !open && setConfirmDelete(null)}
        title={confirmDelete && confirmDelete.length > 1 ? `Delete ${confirmDelete.length} items?` : "Delete this item?"}
        description="They are removed from this month's list."
        confirmLabel="Delete"
        onConfirm={async () => {
          const ids = confirmDelete ?? [];
          const r = await actions.remove({ ids, month });
          if (!r.ok) return r.error;
          setItems(r.items);
          setSelected((s) => s.filter((x) => !ids.includes(x)));
          toast.success(ids.length === 1 ? "Item deleted." : `${ids.length} items deleted.`);
          return null;
        }}
      />
    </div>
  );
}

/** One item in the table. Its fields can be changed in place; the change is saved when you leave the row. */
function EditableRow({
  item,
  settings,
  selected,
  onSelect,
  onSave,
  onStatus,
  onDuplicate,
  onDelete,
}: {
  item: GroceryItem;
  settings: GrocerySettings;
  selected: boolean;
  onSelect: (on: boolean) => void;
  onSave: (row: GroceryInput) => Promise<boolean>;
  onStatus: (statusId: string) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const [row, setRow] = useState(() => inputOf(item));
  const f = settings.fields;
  const status = statusOf(settings, item.statusId);
  const dirty = JSON.stringify(row) !== JSON.stringify(inputOf(item));
  const worked = totalIsWorkedOut(row);
  const cell = "h-8 rounded-md border border-transparent bg-transparent px-1.5 text-sm outline-none hover:border-input focus:border-ring focus:bg-background";

  function leave(e: FocusEvent<HTMLTableRowElement>) {
    if (e.currentTarget.contains(e.relatedTarget as Node | null) || !dirty) return;
    void onSave(row).then((ok) => !ok && setRow(inputOf(item)));
  }

  return (
    <tr onBlur={leave} className={cn("border-t align-middle", status.kind === "purchased" && "bg-success/5", status.kind === "excluded" && "opacity-60", dirty && "bg-primary/5")}>
      <td className="px-2 py-1">
        <input type="checkbox" aria-label={`Select ${item.name}`} checked={selected} onChange={(e) => onSelect(e.target.checked)} className="size-4" />
      </td>
      <td className="px-2 py-1 text-xs text-muted-foreground tabular-nums">{item.serial}</td>
      <td className="px-1 py-1">
        <input aria-label={`Item ${item.serial}: name`} value={row.name} onChange={(e) => setRow({ ...row, name: e.target.value })} className={cn(cell, "w-full min-w-32", status.kind === "purchased" && "text-muted-foreground line-through")} />
      </td>
      {f.quantity ? (
        <td className="px-1 py-1">
          <span className="flex items-center gap-1">
            <input aria-label={`Item ${item.serial}: quantity`} inputMode="decimal" value={row.quantity} onChange={(e) => setRow({ ...row, quantity: e.target.value })} className={cn(cell, "w-14 text-right tabular-nums")} />
            {f.unit ? <UnitPicker settings={settings} value={row.unitId} other={row.unitOther} label={`Item ${item.serial}`} compact onChange={(unitId, unitOther) => setRow({ ...row, unitId, unitOther })} /> : null}
          </span>
        </td>
      ) : null}
      {f.rate ? (
        <td className="px-1 py-1">
          <input aria-label={`Item ${item.serial}: rate`} inputMode="decimal" value={row.rate} onChange={(e) => setRow({ ...row, rate: e.target.value })} className={cn(cell, "w-20 text-right tabular-nums")} />
        </td>
      ) : null}
      <td className="px-1 py-1 text-right">
        <input aria-label={`Item ${item.serial}: total`} inputMode="decimal" readOnly={worked} title={worked ? "Quantity × rate" : undefined} value={worked ? liveTotal(row) : row.total} onChange={(e) => setRow({ ...row, total: e.target.value })} className={cn(cell, "w-24 text-right font-semibold tabular-nums")} />
      </td>
      {f.notes ? (
        <td className="px-1 py-1">
          <input aria-label={`Item ${item.serial}: notes`} value={row.notes} onChange={(e) => setRow({ ...row, notes: e.target.value })} className={cn(cell, "w-full min-w-28")} />
        </td>
      ) : null}
      {f.place ? (
        <td className="px-1 py-1">
          <input aria-label={`Item ${item.serial}: place of purchase`} list="grocery-places-table" value={row.place} onChange={(e) => setRow({ ...row, place: e.target.value })} className={cn(cell, "w-full min-w-28")} />
        </td>
      ) : null}
      {f.status ? (
        <td className="px-1 py-1">
          <StatusPicker settings={settings} value={item.statusId} label={`Item ${item.serial}`} compact onChange={onStatus} />
        </td>
      ) : null}
      <td className="px-1 py-1 whitespace-nowrap">
        <Button type="button" size="icon-sm" variant="ghost" aria-label={`Duplicate ${item.name}`} title="Duplicate" onClick={onDuplicate}>
          <CopyPlus />
        </Button>
        <Button type="button" size="icon-sm" variant="ghost" aria-label={`Delete ${item.name}`} title="Delete" onClick={onDelete}>
          <Trash2 />
        </Button>
      </td>
    </tr>
  );
}

/** Copy items from another month's list (the previous month to begin with) to this one, as still to buy. */
function CopyFromMonthDialog({ open, onOpenChange, month, settings, actions, onItems }: { open: boolean; onOpenChange: (open: boolean) => void; month: string; settings: GrocerySettings; actions: GroceryActions; onItems: (items: GroceryItem[]) => void }) {
  const [from, setFrom] = useState(() => shiftMonth(month, -1));
  // Null means every item of that month is picked.
  const [picked, setPicked] = useState<string[] | null>(null);
  const [saving, setSaving] = useState(false);
  const query = useQuery({
    queryKey: ["grocery-month", from],
    enabled: open,
    staleTime: 0,
    queryFn: async () => {
      const r = await actions.list({ month: from });
      if (!r.ok) throw new Error(r.error);
      return r.items;
    },
  });
  const list = query.data ?? null;
  const chosen = picked ?? list?.map((i) => i.id) ?? [];

  async function copy() {
    setSaving(true);
    const r = await actions.copy({ ids: chosen, toMonth: month, month });
    setSaving(false);
    if (!r.ok) return toast.error(r.error);
    onItems(r.items);
    toast.success(`${r.copied} item${r.copied === 1 ? "" : "s"} copied to ${monthName(month)}.`);
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Copy items to {monthName(month)}</DialogTitle>
          <DialogDescription>Choose a month and the items to copy. Copies start as {settings.statuses.find((s) => s.id === settings.defaultStatusId)?.name ?? "pending"}.</DialogDescription>
        </DialogHeader>
        <MonthPicker
          value={from}
          ariaLabel="Copy from month"
          className="w-48"
          onChange={(m) => {
            if (!m) return;
            setFrom(m);
            setPicked(null);
          }}
        />
        {query.isError ? (
          <p className="text-sm text-destructive">{query.error.message}</p>
        ) : list === null ? (
          <Loader2 className="mx-auto size-5 animate-spin text-muted-foreground" aria-label="Loading" />
        ) : list.length === 0 ? (
          <p className="text-sm text-muted-foreground">{monthName(from)} has no items.</p>
        ) : (
          <ul className="max-h-72 space-y-1 overflow-y-auto rounded-xl border p-2">
            <li>
              <label className="flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" checked={chosen.length === list.length} onChange={(e) => setPicked(e.target.checked ? null : [])} className="size-4" />
                All {list.length} items
              </label>
            </li>
            {list.map((i) => (
              <li key={i.id}>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={chosen.includes(i.id)} onChange={(e) => setPicked(e.target.checked ? [...chosen, i.id] : chosen.filter((x) => x !== i.id))} className="size-4" />
                  <span className="flex-1 truncate">{i.name}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">{formatINR(i.totalPaise)}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
        <DialogFooter>
          <Button type="button" onClick={() => void copy()} disabled={saving || chosen.length === 0}>
            {saving ? <Loader2 className="animate-spin" /> : null}
            Copy {chosen.length || ""} item{chosen.length === 1 ? "" : "s"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
