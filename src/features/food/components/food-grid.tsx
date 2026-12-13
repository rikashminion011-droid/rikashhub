"use client";

import { ChoiceControl } from "@/components/shared/choice-control";
import { Loader2, MoreVertical, Pencil, Search, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { DateRangePicker } from "@/components/shared/date-picker";
import { ConfirmDialog } from "@/components/shared/option-dialogs";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ColumnFilter } from "@/features/quick-pay/components/column-filter";
import { formatClock, formatLongDate } from "@/features/quick-pay/date-format";
import { cn } from "@/lib/utils";
import type { FoodGridActions } from "../actions";
import { formatRupeesPlain, type GridDay, type GridEntry } from "../grid";
import { MAX_NOTES_LENGTH, MEALS, MEAL_LABEL, NIL_NOTES, type Meal } from "../pricing";

/**
 * Date | Tiffin | Lunch | Dinner | Total. Each meal shows what was had with its amount under it. A meal that was not eaten
 * shows a bold Nil. Each entry can be edited or deleted from its three-dot menu. Only the date is shown, not the time.
 */
export function FoodGrid({ days, totalPaise, actions, nilLabel = "Nil" }: { days: GridDay[]; totalPaise: number; actions: FoodGridActions; /** Your word for a meal not eaten (Settings › Food). */ nilLabel?: string }) {
  const router = useRouter();
  const [editing, setEditing] = useState<GridEntry | null>(null);
  const [deleting, setDeleting] = useState<GridEntry | null>(null);
  // Universal search, a date range and a choice of items for each meal column. They only narrow what is shown here.
  const [q, setQ] = useState("");
  const [range, setRange] = useState<{ from: string; to: string }>({ from: "", to: "" });
  const [picked, setPicked] = useState<Record<Meal, string[]>>({ TIFFIN: [], LUNCH: [], DINNER: [] });
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

  const options = useMemo(() => {
    const out = { TIFFIN: new Set<string>(), LUNCH: new Set<string>(), DINNER: new Set<string>() } as Record<Meal, Set<string>>;
    for (const d of days) for (const m of MEALS) for (const e of d.cells[m]) out[m].add(e.notes);
    return Object.fromEntries(MEALS.map((m) => [m, [...out[m]].sort((a, b) => a.localeCompare(b)).map((v) => ({ value: v, label: v === "Nil" ? nilLabel : v }))])) as Record<Meal, { value: string; label: string }[]>;
  }, [days, nilLabel]);

  const shownDays = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return days.filter((d) => {
      if (range.from && d.date < range.from) return false;
      if (range.to && d.date > range.to) return false;
      for (const m of MEALS) if (picked[m].length > 0 && !d.cells[m].some((e) => picked[m].includes(e.notes))) return false;
      if (!needle) return true;
      const text = [formatLongDate(d.date), d.date, ...MEALS.flatMap((m) => d.cells[m].map((e) => (e.nil ? nilLabel : e.notes)))].join(" ").toLowerCase();
      return text.includes(needle);
    });
  }, [days, q, range, picked, nilLabel]);
  const shownTotal = shownDays.reduce((s, d) => s + d.totalPaise, 0);
  const narrowed = q.trim() !== "" || range.from !== "" || range.to !== "" || MEALS.some((m) => picked[m].length > 0);

  if (days.length === 0) {
    return <p className="rounded-xl border border-dashed py-12 text-center text-sm text-muted-foreground">No meals recorded for this period. Save one from Quick Entry (Food Entry) or use Add Bulk.</p>;
  }

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search meals" aria-label="Search all meals" className="h-10 w-full rounded-lg border border-input bg-background pr-3 pl-9 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:text-sm" />
        </div>
        {narrowed ? (
          <>
            <p className="text-sm text-muted-foreground tabular-nums">
              Showing {shownDays.length} of {days.length} days
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setQ("");
                setRange({ from: "", to: "" });
                setPicked({ TIFFIN: [], LUNCH: [], DINNER: [] });
              }}
            >
              <X /> Clear
            </Button>
          </>
        ) : null}
      </div>
      {/* Phones: one card a day with its Tiffin, Lunch and Dinner and the day's total, instead of the wide table. */}
      <div className="space-y-3 md:hidden">
        {shownDays.length === 0 ? <p className="rounded-xl border border-dashed py-10 text-center text-sm text-muted-foreground">Nothing matches the search and filters.</p> : null}
        <ul className="space-y-3" aria-label="Meals by day">
          {shownDays.map((day) => (
            <li key={day.date} className="overflow-hidden rounded-xl border bg-card">
              <div className="flex items-center justify-between gap-2 border-b bg-muted/40 px-3 py-2">
                <p className="font-medium">{formatLongDate(day.date)}</p>
                <p className="font-semibold tabular-nums" aria-label={`Total for the day ${formatRupeesPlain(day.totalPaise)}`}>
                  {formatRupeesPlain(day.totalPaise)}
                </p>
              </div>
              <dl className="divide-y">
                {MEALS.map((meal) => (
                  <div key={meal} className="grid grid-cols-[4.5rem_1fr] gap-2 px-3 py-2 text-sm">
                    <dt className="pt-0.5 text-xs font-medium text-muted-foreground">{MEAL_LABEL[meal]}</dt>
                    <dd className="min-w-0">
                      <MealEntries entries={day.cells[meal]} nilLabel={nilLabel} onEdit={setEditing} onDelete={setDeleting} inline />
                    </dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
        <div className="flex items-center justify-between rounded-xl border bg-muted/30 px-3 py-2.5 font-semibold">
          <span>Total</span>
          <span className="tabular-nums">{formatRupeesPlain(narrowed ? shownTotal : totalPaise)}</span>
        </div>
      </div>

      <div className="hidden overflow-x-auto rounded-xl border bg-card md:block">
        <table className="w-full min-w-[44rem] text-sm">
          <thead className="border-b bg-muted/50 text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="px-3 py-2.5 text-left font-medium">
                <span className="inline-flex items-center gap-1">
                  Date <DateRangePicker iconOnly from={range.from} to={range.to} max={today} ariaLabel="Filter dates" className="size-6 rounded border-0 bg-transparent [&_svg]:size-3.5" onChange={(r) => setRange({ from: r.from, to: r.to })} />
                </span>
              </th>
              {MEALS.map((m) => (
                <th key={m} scope="col" className="px-3 py-2.5 text-left font-medium">
                  <span className="inline-flex items-center gap-1">
                    {MEAL_LABEL[m]} <ColumnFilter label={MEAL_LABEL[m]} options={options[m]} selected={picked[m]} onApply={(v) => setPicked((p) => ({ ...p, [m]: v }))} />
                  </span>
                </th>
              ))}
              <th scope="col" className="px-3 py-2.5 text-right font-medium">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {shownDays.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-10 text-center text-muted-foreground">
                  Nothing matches the search and filters.
                </td>
              </tr>
            ) : null}
            {shownDays.map((day) => (
              <tr key={day.date} className="align-top hover:bg-muted/30">
                <td className="px-3 py-2.5 font-medium whitespace-nowrap">{formatLongDate(day.date)}</td>
                {MEALS.map((meal) => (
                  <td key={meal} className="px-3 py-2">
                    <MealEntries entries={day.cells[meal]} nilLabel={nilLabel} onEdit={setEditing} onDelete={setDeleting} />
                  </td>
                ))}
                <td className="px-3 py-2.5 text-right font-semibold whitespace-nowrap tabular-nums">{formatRupeesPlain(day.totalPaise)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t bg-muted/30 font-semibold">
              <td className="px-3 py-2.5" colSpan={4}>
                Total
              </td>
              <td className="px-3 py-2.5 text-right tabular-nums">{formatRupeesPlain(narrowed ? shownTotal : totalPaise)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      <EditDialog entry={editing} nilLabel={nilLabel} onClose={() => setEditing(null)} updateEntry={actions.updateEntry} onSaved={() => router.refresh()} />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete this meal?"
        description={deleting ? `${MEAL_LABEL[deleting.meal]} · ${deleting.notes}. The totals are worked out again.` : ""}
        confirmLabel="Delete"
        onConfirm={async () => {
          if (!deleting) return null;
          const r = await actions.deleteEntry({ id: deleting.id });
          if (!r.ok) return r.error;
          toast.success("Meal deleted. Totals updated.");
          router.refresh();
          return null;
        }}
      />
    </>
  );
}

/** One meal's entries: what was had with its amount, a bold Nil for a meal not eaten, and an Edit / Delete menu on each. */
function MealEntries({ entries, nilLabel, onEdit, onDelete, inline }: { entries: GridEntry[]; nilLabel: string; onEdit: (e: GridEntry) => void; onDelete: (e: GridEntry) => void; inline?: boolean }) {
  if (entries.length === 0) return <span className="text-muted-foreground">—</span>;
  return (
    <ul className={inline ? "space-y-1" : "space-y-1.5"}>
      {entries.map((entry) => (
        <li key={entry.id} className="flex items-start justify-between gap-1">
          <div className={cn("min-w-0", inline && "flex flex-1 items-baseline justify-between gap-2")}>
            <p className={cn("break-words", entry.nil && "text-base font-extrabold text-foreground")} title={entry.auto ? "Nil by default (Settings › Food)" : undefined}>
              {entry.nil ? nilLabel : entry.notes}
            </p>
            {entry.nil ? null : <p className="shrink-0 text-xs text-muted-foreground tabular-nums">{formatRupeesPlain(entry.amountPaise)}</p>}
          </div>
          {entry.auto ? null : (
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${entry.nil ? nilLabel : entry.notes}`} className="-my-1 size-7 shrink-0 text-muted-foreground" />}>
              <MoreVertical />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-36">
              <DropdownMenuItem onClick={() => onEdit(entry)}>
                <Pencil /> Edit
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onDelete(entry)} className="text-destructive focus:text-destructive">
                <Trash2 /> Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          )}
        </li>
      ))}
    </ul>
  );
}

function EditDialog({ entry, nilLabel, onClose, updateEntry, onSaved }: { entry: GridEntry | null; nilLabel: string; onClose: () => void; updateEntry: FoodGridActions["updateEntry"]; onSaved: () => void }) {
  return (
    <Dialog open={entry !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">{entry ? <EditBody key={entry.id} entry={entry} nilLabel={nilLabel} onClose={onClose} updateEntry={updateEntry} onSaved={onSaved} /> : null}</DialogContent>
    </Dialog>
  );
}

function EditBody({ entry, nilLabel, onClose, updateEntry, onSaved }: { entry: GridEntry; nilLabel: string; onClose: () => void; updateEntry: FoodGridActions["updateEntry"]; onSaved: () => void }) {
  const [meal, setMeal] = useState<Meal>(entry.meal);
  const [nil, setNil] = useState(entry.nil);
  const [notes, setNotes] = useState(entry.nil ? "" : entry.notes);
  // Left empty, the amount is worked out again from your Customize prices.
  const [amount, setAmount] = useState(entry.nil ? "" : (entry.amountPaise / 100).toFixed(2).replace(/\.00$/, ""));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setSaving(true);
    setError(null);
    const r = await updateEntry({ id: entry.id, meal, notes: nil ? NIL_NOTES : notes, ...(nil || amount.trim() === "" ? {} : { amount }) });
    setSaving(false);
    if (!r.ok) return setError(r.error);
    toast.success("Meal updated.");
    onSaved();
    onClose();
  }

  const when = new Date(entry.occurredAt);
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      className="space-y-3"
    >
      <DialogHeader>
        <DialogTitle>Edit meal</DialogTitle>
        <DialogDescription>
          {formatLongDate(when.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }))}, {formatClock(when.toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }))}
        </DialogDescription>
      </DialogHeader>
      <div className="grid grid-cols-[1fr_auto] items-end gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="fe-meal">Meal</Label>
          <ChoiceControl label="Meal" choices={MEALS.map((m) => ({ value: m, label: MEAL_LABEL[m] }))} value={meal} onChange={(m) => setMeal(m)} />
        </div>
        <label className="flex h-10 cursor-pointer items-center gap-2 text-sm font-semibold">
          <Checkbox checked={nil} onCheckedChange={(next) => setNil(next === true)} aria-label={`${nilLabel}: no meal was eaten`} />
          {nilLabel}
        </label>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="fe-notes">Notes</Label>
        <Input id="fe-notes" maxLength={MAX_NOTES_LENGTH} disabled={nil} value={nil ? nilLabel : notes} onChange={(e) => setNotes(e.target.value)} className="h-10 text-base sm:text-sm" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="fe-amount">Amount (leave empty to use your prices)</Label>
        <Input id="fe-amount" inputMode="decimal" disabled={nil} placeholder="0" value={nil ? "0" : amount} onChange={(e) => setAmount(e.target.value)} className="h-10 text-right text-base tabular-nums sm:text-sm" />
      </div>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving}>
          {saving ? <Loader2 className="animate-spin" /> : null} Save
        </Button>
      </DialogFooter>
    </form>
  );
}
