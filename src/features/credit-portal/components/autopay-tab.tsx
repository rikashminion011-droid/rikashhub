"use client";

import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DatePicker } from "@/components/shared/date-picker";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { formatINR } from "@/lib/finance";
import { cn } from "@/lib/utils";
import type { addAutopayAction, deleteAutopayAction, updateAutopayAction } from "../actions";
import type { AutopayData, AutopayOwner, AutopayRow } from "../server/autopay";

/** "2026-11-15" as "15th of every month": an autopay goes out on the same day each month. */
const everyMonth = (date: string) => {
  const day = Number(date.slice(8, 10));
  const end = day % 100 >= 11 && day % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][day % 10] ?? "th");
  return `${day}${end} of every month`;
};

const PAGES: { owner: AutopayOwner; key: "my" | "office"; label: string }[] = [
  { owner: "MY", key: "my", label: "My Autopay" },
  { owner: "OFFICE", key: "office", label: "Office Autopay" },
];

/**
 * Auto Pay: two pages, My Autopay and Office Autopay, each its own table of Autopay Date, Reason and Autopay Amount with the Total.
 * "Add Autopay" adds a dated amount to the page that is open; the pencil on a row changes it.
 */
export function AutopayTab({ portalId, data, owner, baseHref, today, actions }: { portalId: string; data: AutopayData; owner: AutopayOwner; baseHref: string; today: string; actions: { add: typeof addAutopayAction; update: typeof updateAutopayAction; remove: typeof deleteAutopayAction } }) {
  const page = PAGES.find((p) => p.owner === owner) ?? PAGES[0]!;
  const table = data[page.key];
  return (
    <section className="space-y-4" aria-label="Auto Pay">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Auto Pay pages" className="inline-flex rounded-lg border bg-muted p-0.5">
          {PAGES.map((p) => (
            <Link key={p.key} href={`${baseHref}&owner=${p.owner}`} aria-current={p.owner === page.owner ? "page" : undefined} className={cn("rounded-md px-4 py-1.5 text-sm font-medium", p.owner === page.owner ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground")}>
              {p.label} <span className="ml-1 text-xs text-muted-foreground tabular-nums">{formatINR(data[p.key].totalPaise)}</span>
            </Link>
          ))}
        </nav>
        <AddAutopay key={page.owner} portalId={portalId} owner={page.owner} label={page.label} today={today} add={actions.add} />
      </div>

      <div className="table-wrap-cards overflow-x-auto rounded-xl border bg-card">
        <table className="table-cards w-full min-w-[28rem] text-sm">
          <thead className="border-b bg-muted/50 text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="px-3 py-2.5 text-left font-medium">Autopay Date</th>
              <th scope="col" className="px-3 py-2.5 text-left font-medium">Reason</th>
              <th scope="col" className="px-3 py-2.5 text-right font-medium">Autopay Amount</th>
              <th scope="col" className="w-20 px-2 py-2.5">
                <span className="sr-only">Edit or remove</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {table.rows.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-3 py-8 text-center text-muted-foreground">
                  Nothing in {page.label} yet.
                </td>
              </tr>
            ) : (
              table.rows.map((r) => <Row key={r.id} row={r} update={actions.update} remove={actions.remove} />)
            )}
          </tbody>
          <tfoot>
            <tr className="border-t font-semibold">
              <td className="px-3 py-2.5">Total</td>
              <td />
              <td className="px-3 py-2.5 text-right tabular-nums" data-label="Amount">{formatINR(table.totalPaise)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}

function Row({ row, update, remove }: { row: AutopayRow; update: typeof updateAutopayAction; remove: typeof deleteAutopayAction }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  return (
    <tr>
      <td className="px-3 py-2.5 whitespace-nowrap">{everyMonth(row.date)}</td>
      <td className="px-3 py-2.5 break-words" data-label="Reason">{row.reason || <span className="text-muted-foreground">–</span>}</td>
      <td className="px-3 py-2.5 text-right font-medium tabular-nums" data-label="Amount">{formatINR(row.amountPaise)}</td>
      <td className="px-2 py-1.5 text-right whitespace-nowrap" data-actions>
        <Dialog open={editing} onOpenChange={setEditing}>
          <DialogTrigger render={<button type="button" aria-label={`Edit ${row.reason || "this autopay"}`} className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground" />}>
            <Pencil className="size-4" />
          </DialogTrigger>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Edit autopay</DialogTitle>
            </DialogHeader>
            <AutopayFields
              start={{ date: row.date, amount: String(row.amountPaise / 100), reason: row.reason }}
              save={(v) => update({ id: row.id, ...v })}
              onSaved={() => {
                toast.success("Autopay updated.");
                setEditing(false);
                router.refresh();
              }}
            />
          </DialogContent>
        </Dialog>
        <button
          type="button"
          aria-label="Remove this autopay"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const r = await remove({ id: row.id });
            setBusy(false);
            if (!r.ok) return void toast.error(r.error);
            router.refresh();
          }}
          className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-destructive disabled:opacity-50"
        >
          <Trash2 className="size-4" />
        </button>
      </td>
    </tr>
  );
}

function AddAutopay({ portalId, owner, label, today, add }: { portalId: string; owner: AutopayOwner; label: string; today: string; add: typeof addAutopayAction }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button type="button" />}>
        <Plus /> Add Autopay
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add to {label}</DialogTitle>
        </DialogHeader>
        <AutopayFields
          start={{ date: today, amount: "", reason: "" }}
          save={(v) => add({ portalId, owner, ...v })}
          onSaved={() => {
            toast.success(`Added to ${label}.`);
            setOpen(false);
            router.refresh();
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

type AutopayValues = { date: string; amount: string; reason: string };

/** The boxes of Add Autopay and Edit autopay, with Save. They start again from `start` each time the pop-up opens. */
function AutopayFields({ start, save, onSaved }: { start: AutopayValues; save: (values: AutopayValues) => ReturnType<typeof addAutopayAction>; onSaved: () => void }) {
  const [values, setValues] = useState(start);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (change: Partial<AutopayValues>) => setValues((v) => ({ ...v, ...change }));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    setError(null);
    setSaving(true);
    const r = await save(values);
    setSaving(false);
    if (!r.ok) return setError(r.error);
    onSaved();
  }

  return (
    <form onSubmit={submit} noValidate className="contents">
      <div className="space-y-3">
        <div className="space-y-1">
          <span className="text-xs font-medium text-muted-foreground">Autopay Date</span>
          <DatePicker value={values.date} onChange={(date) => set({ date })} ariaLabel="Autopay date" className="w-full" />
          <span className="block text-xs text-muted-foreground">Goes out on the {everyMonth(values.date)}.</span>
        </div>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted-foreground">Reason</span>
          <Input value={values.reason} onChange={(e) => set({ reason: e.target.value })} maxLength={200} autoComplete="off" placeholder="What is it for? e.g. Netflix" className="h-10 text-base sm:text-sm" />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted-foreground">Autopay Amount</span>
          <Input value={values.amount} onChange={(e) => set({ amount: e.target.value })} inputMode="decimal" autoComplete="off" placeholder="0" className="h-10 text-base tabular-nums sm:text-sm" />
        </label>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
      </div>
      <DialogFooter>
        <Button type="submit" disabled={saving}>
          {saving ? <Loader2 className="animate-spin" /> : null} Save
        </Button>
      </DialogFooter>
    </form>
  );
}
