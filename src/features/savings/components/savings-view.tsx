"use client";

import { ChevronDown, Pencil, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ChoiceControl } from "@/components/shared/choice-control";
import { DatePicker } from "@/components/shared/date-picker";
import { ConfirmDialog } from "@/components/shared/option-dialogs";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { formatDay } from "@/features/life/dates";
import { labelOf, offered } from "@/features/life/labels";
import { Field, Stat, selectClass } from "@/features/life/components/fields";
import { LabelDot } from "@/features/life/components/label-list-editor";
import type { LifeResult } from "@/features/life/result";
import { formatINR, paiseToDecimalString, parseAmountInput } from "@/lib/finance/money";
import { cn } from "@/lib/utils";
import { GOAL_STATUSES, GOAL_STATUS_LABEL, goalContributions, goalSummary, type GoalRecord, type GoalStatus, type SavingsSettings } from "../model";
import type { SavingsData } from "../server/service";

type Act = (raw: unknown) => Promise<LifeResult<{ data: SavingsData }>>;
export interface SavingsActions {
  save: Act;
  status: Act;
  remove: Act;
  reorder: Act;
  entry: Act;
  removeEntry: Act;
  mark: Act;
}

type Filter = "active" | "done" | "all";

export function SavingsView({ today, settings, initial, actions }: { today: string; settings: SavingsSettings; initial: SavingsData; actions: SavingsActions }) {
  const [data, setData] = useState(initial);
  const [filter, setFilter] = useState<Filter>("active");
  const [editing, setEditing] = useState<GoalRecord | "new" | null>(null);
  const contributions = useMemo(() => goalContributions(data.goals, data.entries, data.txs, settings.rules), [data, settings.rules]);

  async function run(act: Act, raw: unknown, ok?: string): Promise<string | null> {
    const result = await act(raw);
    if (!result.ok) {
      toast.error(result.error);
      return result.error;
    }
    setData(result.data);
    if (ok) toast.success(ok);
    return null;
  }

  const shown = data.goals.filter((g) => (filter === "active" ? g.status === "ACTIVE" || g.status === "PAUSED" : filter === "done" ? g.status === "COMPLETED" || (settings.showArchived && g.status === "ARCHIVED") : settings.showArchived || g.status !== "ARCHIVED"));
  const totals = data.goals
    .filter((g) => g.status !== "ARCHIVED")
    .reduce(
      (t, g) => {
        const s = goalSummary(g, contributions.get(g.id) ?? [], today);
        return { saved: t.saved + s.savedPaise, target: t.target + g.targetPaise };
      },
      { saved: 0, target: 0 },
    );

  return (
    <>
      <PageHeader
        title="My Savings"
        actions={
          <Button onClick={() => setEditing("new")}>
            <Plus /> New goal
          </Button>
        }
      />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Stat label="Saved towards goals" value={formatINR(totals.saved)} />
        <Stat label="Total of targets" value={formatINR(totals.target)} />
        <Stat label="Still to save" value={formatINR(Math.max(0, totals.target - totals.saved))} />
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <ChoiceControl<Filter> label="Show goals" value={filter} onChange={setFilter} choices={[{ value: "active", label: "Active" }, { value: "done", label: "Completed" }, { value: "all", label: "All" }]} />
      </div>
      {shown.length === 0 ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">{data.goals.length === 0 ? "No goals yet. Add one (Bike, Emergency Fund, Rental Deposit…) and link a bank account to count its money automatically." : "No goals here."}</p>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((g) => (
            <GoalCard key={g.id} goal={g} data={data} settings={settings} today={today} contributions={contributions.get(g.id) ?? []} run={run} actions={actions} onEdit={() => setEditing(g)} />
          ))}
        </ul>
      )}
      <GoalDialog key={editing === "new" ? "new" : (editing?.id ?? "none")} open={editing !== null} goal={editing === "new" ? null : editing} today={today} settings={settings} accounts={data.accounts} onOpenChange={(o) => !o && setEditing(null)} onSave={async (raw) => {
        const err = await run(actions.save, raw, "Goal saved.");
        if (!err) setEditing(null);
        return err;
      }} />
    </>
  );
}


function GoalCard({ goal, data, settings, today, contributions, run, actions, onEdit }: { goal: GoalRecord; data: SavingsData; settings: SavingsSettings; today: string; contributions: ReturnType<typeof goalContributions> extends Map<string, infer C> ? C : never; run: (a: Act, raw: unknown, ok?: string) => Promise<string | null>; actions: SavingsActions; onEdit: () => void }) {
  const [open, setOpen] = useState(false);
  const [money, setMoney] = useState<"CONTRIBUTION" | "WITHDRAWAL" | null>(null);
  const [confirm, setConfirm] = useState(false);
  const s = goalSummary(goal, contributions, today);
  const category = labelOf(settings.categories, goal.categoryId);
  const account = data.accounts.find((a) => a.id === goal.accountId);
  const m = settings.metrics;
  const excluded = data.entries.filter((e) => e.goalId === goal.id && e.kind === "EXCLUDE");

  return (
    <li className={cn("flex flex-col gap-3 rounded-2xl border bg-card p-4 shadow-sm", goal.status !== "ACTIVE" && "opacity-80")}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-semibold">{goal.name}</p>
          <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            {category ? (
              <>
                <LabelDot color={category.color} /> {category.name}
              </>
            ) : null}
            {account ? <span>· {account.name}{goal.allocationPercent < 100 ? ` (${goal.allocationPercent}%)` : ""}</span> : null}
          </p>
        </div>
        <select aria-label={`Status of ${goal.name}`} value={goal.status} onChange={(e) => void run(actions.status, { goalId: goal.id, status: e.target.value as GoalStatus })} className="h-8 rounded-lg border border-input bg-background px-1.5 text-sm">
          {GOAL_STATUSES.map((st) => (
            <option key={st} value={st}>
              {GOAL_STATUS_LABEL[st]}
            </option>
          ))}
        </select>
      </div>
      <div>
        <div className="h-2.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={Math.min(100, s.percent)} aria-valuemin={0} aria-valuemax={100} aria-label={`${goal.name} progress`}>
          <div className={cn("h-full rounded-full", s.reached ? "bg-emerald-500" : "bg-primary")} style={{ width: `${Math.min(100, s.percent)}%` }} />
        </div>
        <p className="mt-1 flex justify-between text-sm tabular-nums">
          <span className="font-semibold">{formatINR(s.savedPaise)}</span>
          <span className="text-muted-foreground">of {formatINR(goal.targetPaise)}</span>
        </p>
      </div>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
        {m.remaining ? <Metric k="Remaining" v={formatINR(s.remainingPaise)} /> : null}
        {m.percent ? <Metric k="Progress" v={`${s.percent}%`} /> : null}
        {m.monthlyNeeded && s.monthlyNeededPaise !== null ? <Metric k="Needed / month" v={formatINR(s.monthlyNeededPaise)} /> : null}
        {m.daysLeft && s.daysLeft !== null ? <Metric k="Days left" v={String(s.daysLeft)} /> : null}
        {m.targetDate && goal.targetDate ? <Metric k="Target date" v={formatDay(goal.targetDate)} /> : null}
      </dl>
      <div className="flex flex-wrap gap-1.5">
        <Button size="sm" onClick={() => setMoney("CONTRIBUTION")}>
          <Plus /> Add money
        </Button>
        <Button size="sm" variant="outline" onClick={() => setMoney("WITHDRAWAL")}>
          Withdraw
        </Button>
        <Button size="icon-sm" variant="ghost" aria-label={`Edit ${goal.name}`} onClick={onEdit}>
          <Pencil />
        </Button>
        <Button size="icon-sm" variant="ghost" aria-label={`Delete ${goal.name}`} onClick={() => setConfirm(true)}>
          <Trash2 />
        </Button>
        <Button size="sm" variant="ghost" className="ml-auto" aria-expanded={open} onClick={() => setOpen(!open)}>
          History <ChevronDown className={cn("transition-transform", open && "rotate-180")} />
        </Button>
      </div>
      {open ? (
        <ul className="max-h-72 divide-y overflow-y-auto rounded-xl border text-sm">
          {contributions.length === 0 ? <li className="p-3 text-muted-foreground">Nothing saved yet.</li> : null}
          {contributions.map((c) => (
            <li key={`${c.source}-${c.id}`} className="flex items-center gap-2 px-3 py-1.5">
              <div className="min-w-0 flex-1">
                <p className={cn("font-medium tabular-nums", c.amountPaise < 0 && "text-destructive")}>{formatINR(c.amountPaise)}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {formatDay(c.date)} · {c.source === "auto" ? `Automatic${c.fullPaise && c.fullPaise !== c.amountPaise ? ` (share of ${formatINR(c.fullPaise)})` : ""}` : c.source === "assigned" ? "Given to this goal" : c.source === "opening" ? "Saved before" : c.source === "withdrawal" ? "Withdrawal" : "Added by you"}
                  {c.note && c.source !== "opening" ? ` · ${c.note}` : ""}
                </p>
              </div>
              {c.source === "auto" ? (
                <>
                  <Button size="sm" variant="ghost" title="Count the whole amount for this goal only" onClick={() => void run(actions.mark, { goalId: goal.id, transactionId: c.transactionId, mark: "ASSIGN" }, "Given wholly to this goal.")}>
                    Only here
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => void run(actions.mark, { goalId: goal.id, transactionId: c.transactionId, mark: "EXCLUDE" }, "Left out of this goal.")}>
                    Leave out
                  </Button>
                </>
              ) : c.source === "assigned" ? (
                <Button size="sm" variant="ghost" onClick={() => void run(actions.mark, { goalId: goal.id, transactionId: c.transactionId, mark: "RESET" })}>
                  Undo
                </Button>
              ) : c.source !== "opening" ? (
                <Button size="icon-sm" variant="ghost" aria-label="Delete this entry" onClick={() => void run(actions.removeEntry, { entryId: c.id })}>
                  <Trash2 />
                </Button>
              ) : null}
            </li>
          ))}
          {excluded.map((e) => {
            const tx = data.txs.find((t) => t.id === e.transactionId);
            return (
              <li key={e.id} className="flex items-center gap-2 bg-muted/40 px-3 py-1.5 text-muted-foreground">
                <p className="min-w-0 flex-1 truncate text-xs">
                  Left out: {tx ? `${formatINR(tx.amountPaise)} on ${formatDay(tx.date)}${tx.text ? ` · ${tx.text}` : ""}` : "a transaction that was deleted"}
                </p>
                <Button size="sm" variant="ghost" onClick={() => void run(actions.mark, { goalId: goal.id, transactionId: e.transactionId, mark: "RESET" })}>
                  Put back
                </Button>
              </li>
            );
          })}
        </ul>
      ) : null}
      <MoneyDialog kind={money} goalName={goal.name} today={today} onOpenChange={(o) => !o && setMoney(null)} onSave={async (amount, date, note) => {
        const err = await run(actions.entry, { goalId: goal.id, kind: money, amount, date, note }, money === "WITHDRAWAL" ? "Withdrawal saved." : "Money added.");
        if (!err) setMoney(null);
        return err;
      }} />
      <ConfirmDialog open={confirm} onOpenChange={setConfirm} title={`Delete ${goal.name}?`} description="The goal and its manual entries are removed. Your transactions are not changed." confirmLabel="Delete" onConfirm={() => run(actions.remove, { goalId: goal.id }, "Goal deleted.")} />
    </li>
  );
}

const Metric = ({ k, v }: { k: string; v: string }) => (
  <div className="flex justify-between gap-2">
    <dt className="text-muted-foreground">{k}</dt>
    <dd className="font-medium tabular-nums">{v}</dd>
  </div>
);

function MoneyDialog({ kind, goalName, today, onOpenChange, onSave }: { kind: "CONTRIBUTION" | "WITHDRAWAL" | null; goalName: string; today: string; onOpenChange: (o: boolean) => void; onSave: (amount: number, date: string, note: string | null) => Promise<string | null> }) {
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={kind !== null} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const paise = parseAmountInput(amount);
            if (!paise || paise <= 0) return setError("Enter an amount.");
            setBusy(true);
            const err = await onSave(paise, date, note.trim() || null);
            setBusy(false);
            setError(err);
            if (!err) setAmount("");
          }}
        >
          <DialogHeader>
            <DialogTitle>{kind === "WITHDRAWAL" ? "Withdraw from" : "Add money to"} {goalName}</DialogTitle>
            <DialogDescription>{kind === "WITHDRAWAL" ? "Money taken out of this goal." : "Money saved for this goal outside the linked account."}</DialogDescription>
          </DialogHeader>
          <Input autoFocus inputMode="decimal" aria-label="Amount" placeholder="Amount" value={amount} onChange={(e) => setAmount(e.target.value)} className="text-base" />
          <DatePicker value={date} onChange={setDate} ariaLabel="Date" />
          <Input aria-label="Note" placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} className="text-base sm:text-sm" />
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button type="submit" disabled={busy}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function GoalDialog({ open, goal, today, settings, accounts, onOpenChange, onSave }: { open: boolean; goal: GoalRecord | null; today: string; settings: SavingsSettings; accounts: SavingsData["accounts"]; onOpenChange: (o: boolean) => void; onSave: (raw: unknown) => Promise<string | null> }) {
  const [name, setName] = useState(goal?.name ?? "");
  const [categoryId, setCategoryId] = useState(goal?.categoryId ?? "");
  const [target, setTarget] = useState(goal ? paiseToDecimalString(goal.targetPaise) : "");
  const [opening, setOpening] = useState(goal && goal.openingPaise ? paiseToDecimalString(goal.openingPaise) : "");
  const [startDate, setStartDate] = useState(goal?.startDate ?? today);
  const [targetDate, setTargetDate] = useState(goal?.targetDate ?? "");
  const [accountId, setAccountId] = useState(goal?.accountId ?? "");
  const [share, setShare] = useState(String(goal?.allocationPercent ?? 100));
  const [notes, setNotes] = useState(goal?.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const t = parseAmountInput(target);
            if (!t || t <= 0) return setError("Enter the target amount.");
            const o = opening.trim() ? parseAmountInput(opening) : 0;
            if (o === null) return setError("The amount saved before is not a number.");
            setBusy(true);
            const err = await onSave({ goalId: goal?.id ?? null, goal: { name, categoryId: categoryId || null, target: t, opening: o, startDate, targetDate: targetDate || null, accountId: accountId || null, allocationPercent: Number(share) || 0, notes: notes || null } });
            setBusy(false);
            setError(err);
          }}
        >
          <DialogHeader>
            <DialogTitle>{goal ? "Edit goal" : "New savings goal"}</DialogTitle>
            <DialogDescription>Link a bank account to count the money that comes into it automatically.</DialogDescription>
          </DialogHeader>
          <Field label="Goal name">
            <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Bike" className="text-base sm:text-sm" />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Category">
              <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={selectClass}>
                <option value="">None</option>
                {offered(settings.categories, categoryId).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Target amount">
              <Input inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} className="text-base sm:text-sm" />
            </Field>
            <Field label="Start date">
              <DatePicker value={startDate} onChange={setStartDate} ariaLabel="Start date" />
            </Field>
            <Field label="Target date (optional)">
              <DatePicker value={targetDate} onChange={setTargetDate} ariaLabel="Target date" clearable />
            </Field>
            <Field label="Linked bank account">
              <select value={accountId} onChange={(e) => setAccountId(e.target.value)} className={selectClass}>
                <option value="">None (manual only)</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Share of that money (%)">
              <Input inputMode="decimal" value={share} disabled={!accountId} onChange={(e) => setShare(e.target.value)} className="text-base sm:text-sm" />
            </Field>
            <Field label="Saved before (optional)">
              <Input inputMode="decimal" value={opening} onChange={(e) => setOpening(e.target.value)} className="text-base sm:text-sm" />
            </Field>
          </div>
          <Field label="Notes">
            <Input value={notes} onChange={(e) => setNotes(e.target.value)} className="text-base sm:text-sm" />
          </Field>
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button type="submit" disabled={busy}>
              {goal ? "Save changes" : "Add goal"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

