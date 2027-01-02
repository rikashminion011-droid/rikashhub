"use client";

import { ChevronDown, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { DatePicker } from "@/components/shared/date-picker";
import { ConfirmDialog } from "@/components/shared/option-dialogs";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { deleteItemAction, saveItemAction } from "@/features/hub/actions";
import type { HubData, HubRow } from "@/features/hub/model";
import { Empty, Field, Stat } from "@/features/life/components/fields";
import { formatDay } from "@/features/life/dates";
import { emiPlan } from "@/features/quick-pay/emi";
import { formatINR } from "@/lib/finance";
import { parseAmountInput } from "@/lib/finance/money";
import { cn } from "@/lib/utils";

type Emi = HubRow<"emi">;
const rupees = (paise: number) => String(paise / 100);

/** EMI: each one with what is paid and left; opening it lists EMI 1, EMI 2… with their dates and amounts, each to tick when paid. */
export function EmiTab({ initial, portalId, today }: { initial: Emi[]; portalId: string; today: string }) {
  const [all, setAll] = useState(initial);
  const [editing, setEditing] = useState<Emi | "new" | null>(null);
  const [deleting, setDeleting] = useState<Emi | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const rows = all.filter((e) => e.data.portalId === portalId).map((e) => ({ e, plan: emiPlan(e.data) }));
  const save = async (id: string | null, data: HubData<"emi">) => {
    const r = await saveItemAction({ show: ["emi"], kind: "emi", id, data }).catch(() => ({ ok: false as const, error: "Not saved. Check your connection and try again." }));
    if (!r.ok) return r.error;
    setAll(r.items as Emi[]);
    return null;
  };
  const running = rows.filter((r) => r.plan.next);
  return (
    <section className="space-y-4" aria-label="EMI">
      <div className="flex flex-wrap items-center gap-3">
        <p className="mr-auto text-sm text-muted-foreground">Settings › Notifications decides how many days before each EMI you are reminded.</p>
        <Button type="button" onClick={() => setEditing("new")}>
          <Plus /> Add EMI
        </Button>
      </div>
      {rows.length ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <Stat label="Each month now" value={formatINR(running.reduce((s, r) => s + r.plan.next!.totalPaise, 0))} />
          <Stat label="Still to pay" value={formatINR(rows.reduce((s, r) => s + r.plan.leftPaise, 0))} />
          <Stat label="Running EMIs" value={running.length} />
        </div>
      ) : (
        <Empty>No EMI on this card yet. Add one to see every month&apos;s date and amount.</Empty>
      )}
      <ul className="space-y-3">
        {rows.map(({ e, plan }) => {
          const shown = open === e.id;
          const paid = e.data.paid.length;
          return (
            <li key={e.id} className="rounded-2xl border bg-card">
              <div className="flex items-start gap-1 p-3">
                <button type="button" aria-expanded={shown} onClick={() => setOpen(shown ? null : e.id)} className="flex min-w-0 flex-1 items-start gap-2 text-left">
                  <ChevronDown className={cn("mt-0.5 size-4 shrink-0 transition-transform", !shown && "-rotate-90")} aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold break-words">{e.data.name}</span>
                    <span className="block text-xs text-muted-foreground">
                      {formatINR(e.data.amountPaise)} over {e.data.months} months · {e.data.interest}% a year · GST {e.data.gst}% on interest
                    </span>
                    <span className="mt-1 block text-sm">
                      {plan.next ? (
                        <>
                          EMI {plan.next.number}: <span className="font-semibold tabular-nums">{formatINR(plan.next.totalPaise)}</span> on {formatDay(plan.next.date)}
                          {plan.next.date < today ? <span className="ml-1 font-medium text-destructive">overdue</span> : null}
                        </>
                      ) : (
                        <span className="font-semibold text-success">All paid</span>
                      )}
                    </span>
                    <span className="mt-2 block h-2 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${paid} of ${e.data.months} paid`}>
                      <span className="block h-full rounded-full bg-primary" style={{ width: `${(paid / e.data.months) * 100}%` }} />
                    </span>
                    <span className="mt-1 block text-xs text-muted-foreground tabular-nums">
                      {paid} of {e.data.months} paid · {formatINR(plan.leftPaise)} left
                    </span>
                  </span>
                </button>
                <Button type="button" size="icon-sm" variant="ghost" aria-label={`Change ${e.data.name}`} onClick={() => setEditing(e)}>
                  <Pencil />
                </Button>
                <Button type="button" size="icon-sm" variant="ghost" aria-label={`Delete ${e.data.name}`} onClick={() => setDeleting(e)}>
                  <Trash2 />
                </Button>
              </div>
              {shown ? (
                <div className="border-t p-3">
                  <p className="mb-2 text-xs text-muted-foreground">
                    In all {formatINR(plan.totalPaise)}: {formatINR(plan.interestPaise)} interest and {formatINR(plan.gstPaise)} GST on top of the amount.
                  </p>
                  <div className="table-wrap-cards overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="text-xs text-muted-foreground">
                        <tr className="border-b">
                          <th scope="col" className="py-1.5 pr-2 text-left font-medium">Paid</th>
                          <th scope="col" className="py-1.5 pr-2 text-left font-medium">EMI</th>
                          <th scope="col" className="py-1.5 pr-2 text-left font-medium">Date</th>
                          <th scope="col" className="hidden py-1.5 pr-2 text-right font-medium sm:table-cell">Interest</th>
                          <th scope="col" className="hidden py-1.5 pr-2 text-right font-medium sm:table-cell">GST</th>
                          <th scope="col" className="py-1.5 text-right font-medium">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {plan.months.map((m) => (
                          <tr key={m.number} className={m.paid ? "text-muted-foreground" : undefined}>
                            <td className="py-1.5 pr-2">
                              <Checkbox
                                aria-label={`EMI ${m.number} is paid`}
                                checked={m.paid}
                                onCheckedChange={async (v) => {
                                  const error = await save(e.id, { ...e.data, paid: v === true ? [...e.data.paid, m.number].sort((a, b) => a - b) : e.data.paid.filter((n) => n !== m.number) });
                                  if (error) toast.error(error);
                                }}
                              />
                            </td>
                            <td className="py-1.5 pr-2 font-medium whitespace-nowrap">EMI {m.number}</td>
                            <td className={cn("py-1.5 pr-2 whitespace-nowrap", !m.paid && m.date < today && "text-destructive")}>{formatDay(m.date)}</td>
                            <td className="hidden py-1.5 pr-2 text-right tabular-nums sm:table-cell">{formatINR(m.interestPaise)}</td>
                            <td className="hidden py-1.5 pr-2 text-right tabular-nums sm:table-cell">{formatINR(m.gstPaise)}</td>
                            <td className="py-1.5 text-right font-medium tabular-nums">{formatINR(m.totalPaise)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      {editing ? (
        <EmiDialog
          emi={editing === "new" ? null : editing}
          portalId={portalId}
          today={today}
          onClose={() => setEditing(null)}
          onSave={async (d) => {
            const error = await save(editing === "new" ? null : editing.id, d);
            if (!error) toast.success("EMI saved.");
            return error;
          }}
        />
      ) : null}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete ${deleting?.data.name ?? ""}?`}
        description="Its months and what was ticked as paid are deleted too."
        confirmLabel="Delete"
        onConfirm={async () => {
          const r = await deleteItemAction({ show: ["emi"], id: deleting!.id });
          if (!r.ok) return r.error;
          setAll(r.items as Emi[]);
          toast.success("EMI deleted.");
          return null;
        }}
      />
    </section>
  );
}

function EmiDialog({ emi, portalId, today, onClose, onSave }: { emi: Emi | null; portalId: string; today: string; onClose: () => void; onSave: (d: HubData<"emi">) => Promise<string | null> }) {
  const d = emi?.data;
  const [name, setName] = useState(d?.name ?? "");
  const [amount, setAmount] = useState(d ? rupees(d.amountPaise) : "");
  const [months, setMonths] = useState(String(d?.months ?? 6));
  const [interest, setInterest] = useState(String(d?.interest ?? 15));
  const [gst, setGst] = useState(String(d?.gst ?? 18));
  const [monthly, setMonthly] = useState(d?.monthlyPaise ? rupees(d.monthlyPaise) : "");
  const [firstDate, setFirstDate] = useState(d?.firstDate ?? today);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const n = Math.round(Number(months));
  const amountPaise = parseAmountInput(amount) ?? 0;
  const draft: HubData<"emi"> = { name, amountPaise, months: n, interest: Number(interest), gst: Number(gst), monthlyPaise: parseAmountInput(monthly) || null, firstDate, portalId, paid: (d?.paid ?? []).filter((m) => m <= n) };
  const plan = amountPaise > 0 && n >= 1 && n <= 120 && draft.interest >= 0 && draft.interest <= 100 && draft.gst >= 0 && draft.gst <= 100 ? emiPlan(draft) : null;
  const text = "text-base tabular-nums sm:text-sm";
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <form
          noValidate
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!name.trim()) return setError("Write what the EMI is for.");
            if (!plan) return setError("Check the amount, months, interest and GST.");
            setBusy(true);
            const err = await onSave(draft);
            setBusy(false);
            if (err) setError(err);
            else onClose();
          }}
        >
          <DialogHeader>
            <DialogTitle>{emi ? "Change the EMI" : "Add EMI"}</DialogTitle>
            <DialogDescription>Interest is on what is still owed each month; GST is on the interest.</DialogDescription>
          </DialogHeader>
          <Field label="For what">
            <Input value={name} maxLength={120} placeholder="Phone, laptop…" onChange={(e) => setName(e.target.value)} className="text-base sm:text-sm" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Amount (₹)">
              <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className={text} />
            </Field>
            <Field label="Months">
              <Input inputMode="numeric" value={months} onChange={(e) => setMonths(e.target.value)} className={text} />
            </Field>
            <Field label="Interest, % a year">
              <Input inputMode="decimal" value={interest} onChange={(e) => setInterest(e.target.value)} className={text} />
            </Field>
            <Field label="GST on interest, %">
              <Input inputMode="decimal" value={gst} onChange={(e) => setGst(e.target.value)} className={text} />
            </Field>
            <Field label="First EMI date">
              <DatePicker value={firstDate} onChange={setFirstDate} ariaLabel="First EMI date" />
            </Field>
            <Field label="Bank's monthly amount, if known">
              <Input inputMode="decimal" placeholder={plan ? rupees(plan.monthlyPaise) : ""} value={monthly} onChange={(e) => setMonthly(e.target.value)} className={text} />
            </Field>
          </div>
          {plan ? (
            <p className="rounded-lg bg-muted/60 px-3 py-2 text-sm tabular-nums">
              First EMI {formatINR(plan.months[0]!.totalPaise)}, last on {formatDay(plan.months.at(-1)!.date)}. In all {formatINR(plan.totalPaise)}, which is {formatINR(plan.totalPaise - amountPaise)} more than the amount.
            </p>
          ) : null}
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button type="submit" disabled={busy}>
              {emi ? "Save changes" : "Add EMI"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
