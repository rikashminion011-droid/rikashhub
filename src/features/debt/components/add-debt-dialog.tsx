"use client";

import { Loader2, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DatePicker, TimePicker } from "@/components/shared/date-picker";
import { SearchSelect } from "@/components/shared/search-select";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { istDateOf, istTimeOf } from "@/features/quick-pay/datetime";
import { cn } from "@/lib/utils";
import type { addDebtEntriesAction } from "../actions";

interface Row {
  key: number;
  reason: string;
  amount: string;
  date: string;
  time: string;
  categoryId: string;
}

/** A new row starts on this moment; the next rows keep the date, time and category of the one above. */
const blank = (key: number, like?: Row): Row => {
  const now = new Date();
  return { key, reason: "", amount: "", date: like?.date ?? istDateOf(now), time: like?.time ?? istTimeOf(now), categoryId: like?.categoryId ?? "" };
};

/**
 * Add Debt: a pop-up of Reason, Amount, date and time, and Category rows for one recipient. Add row gives another line; Save adds every row to that
 * person's debt, so it shows in their total and in the transactions behind it.
 */
export function AddDebtDialog({ partyId, name, categories, add }: { partyId: string; name: string; categories: { id: string; name: string }[]; add: typeof addDebtEntriesAction }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [next, setNext] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const update = (key: number, patch: Partial<Row>) => {
    setError(null);
    setRows((list) => list.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  };

  async function save() {
    setError(null);
    setSaving(true);
    const result = await add({ partyId, rows: rows.map((r) => ({ reason: r.reason, amount: r.amount, date: r.date, time: r.time, categoryId: r.categoryId || null })) });
    setSaving(false);
    if (!result.ok) return setError(result.error);
    toast.success(`Debt added to ${name}.`);
    setRows([]);
    setOpen(false);
    router.refresh();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(on) => {
        setOpen(on);
        // Opened with nothing typed: one row, on this moment.
        if (on && rows.every((r) => r.reason === "" && r.amount === "")) {
          setRows([blank(next)]);
          setNext((n) => n + 1);
        }
      }}
    >
      <DialogTrigger render={<Button type="button" />}>
        <Plus /> Add Debt
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Add Debt · {name}</DialogTitle>
          <DialogDescription>Each row is added to {name}&apos;s debt and shows in their total. Use a minus amount (-500) to take away from it.</DialogDescription>
        </DialogHeader>
        <div className="max-h-[60vh] space-y-3 overflow-y-auto">
          {rows.map((r) => (
            <div key={r.key} className="grid grid-cols-[minmax(0,1fr)_7rem_2.25rem] items-center gap-2 rounded-lg border p-2 sm:grid-cols-[minmax(0,1fr)_8rem_2.25rem]">
              <Input value={r.reason} onChange={(e) => update(r.key, { reason: e.target.value })} aria-label="Reason" placeholder="Reason" maxLength={200} className="h-10 text-base sm:text-sm" />
              <Input value={r.amount} onChange={(e) => update(r.key, { amount: e.target.value })} aria-label="Amount" /* the number pad on an iPhone has no minus key */ inputMode="text" placeholder="0" className={cn("h-10 text-right text-base tabular-nums sm:text-sm", /^\s*₹?\s*[-−–]/.test(r.amount) && "text-success")} />
              <button type="button" aria-label="Remove row" disabled={rows.length === 1} onClick={() => setRows((list) => list.filter((x) => x.key !== r.key))} className="flex size-9 items-center justify-center rounded-md text-muted-foreground hover:bg-muted disabled:opacity-40">
                <Trash2 className="size-4" />
              </button>
              <div className="col-span-3 grid grid-cols-2 gap-2 sm:grid-cols-[13rem_8rem_minmax(0,1fr)]">
                <DatePicker value={r.date} ariaLabel="Date" className="col-span-2 h-10 w-full sm:col-span-1" onChange={(date) => update(r.key, { date })} />
                <TimePicker value={r.time} ariaLabel="Time" className="h-10 w-full" onChange={(time) => update(r.key, { time })} />
                <SearchSelect aria-label="Category" value={r.categoryId} onChange={(e) => update(r.key, { categoryId: e.target.value })} className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm">
                  <option value="">No category</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </SearchSelect>
              </div>
            </div>
          ))}
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="w-fit"
          onClick={() => {
            setRows((list) => [...list, blank(next, list.at(-1))]);
            setNext((n) => n + 1);
          }}
        >
          <Plus /> Add row
        </Button>
        {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
        <DialogFooter>
          <Button type="button" onClick={save} disabled={saving}>
            {saving ? <Loader2 className="animate-spin" /> : null} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
