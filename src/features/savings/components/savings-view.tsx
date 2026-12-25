"use client";

import { ArrowDownRight, ArrowUpRight, ChevronDown, Landmark, Minus, PiggyBank, Plus, Settings2, Sparkles, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { DatePicker } from "@/components/shared/date-picker";
import { ConfirmDialog } from "@/components/shared/option-dialogs";
import { PageHeader } from "@/components/shared/page-header";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { formatDay, monthOf } from "@/features/life/dates";
import { labelOf } from "@/features/life/labels";
import type { LifeResult } from "@/features/life/result";
import { formatINR, parseAmountInput } from "@/lib/finance/money";
import { cn } from "@/lib/utils";
import { categoryGoal, goalContributions, goalSummary, type Contribution, type GoalRecord, type GoalSummary, type SavingsSettings } from "../model";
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

const SETTINGS_HREF = "/quick-pay/settings?page=savings";
const OTHER_COLOR = "#64748b";

/** One bar on the page: a savings category (with its goal, once Settings has saved one) or an older goal without a category. */
interface Row {
  key: string;
  name: string;
  color: string;
  goal: GoalRecord | null;
  summary: GoalSummary;
  contributions: Contribution[];
  /** A goal made before categories carried goals: it can be deleted here. */
  legacy: boolean;
}

const EMPTY_SUMMARY: GoalSummary = { savedPaise: 0, addedPaise: 0, spentPaise: 0, balancePaise: 0, remainingPaise: 0, percent: 0, daysLeft: null, monthlyNeededPaise: null, reached: false };

/** Whether the person asked for less motion. */
function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const q = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(q.matches);
    update();
    q.addEventListener("change", update);
    return () => q.removeEventListener("change", update);
  }, []);
  return reduced;
}

/** True one frame after the page is shown, so the bars grow from empty to their amount. */
function useShown() {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(id);
  }, []);
  return shown;
}

/** A number that counts up (or down) smoothly to `value`. */
function useCountUp(value: number, duration = 1100) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    if (reduced) {
      from.current = value;
      const id = requestAnimationFrame(() => setShown(value));
      return () => cancelAnimationFrame(id);
    }
    const start = performance.now();
    const begin = from.current;
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const v = Math.round(begin + (value - begin) * eased);
      setShown(v);
      from.current = v;
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, duration, reduced]);
  return shown;
}

const Money = ({ paise, className }: { paise: number; className?: string }) => <span className={cn("tabular-nums", className)}>{formatINR(useCountUp(paise))}</span>;

export function SavingsView({ today, settings, initial, actions }: { today: string; settings: SavingsSettings; initial: SavingsData; actions: SavingsActions }) {
  const [data, setData] = useState(initial);
  const [money, setMoney] = useState<{ row: Row; kind: "CONTRIBUTION" | "WITHDRAWAL" } | null>(null);
  const [removing, setRemoving] = useState<Row | null>(null);
  const [historyFor, setHistoryFor] = useState<string>("all");
  const shown = useShown();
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

  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    const anchors = new Set<string>();
    for (const c of settings.categories) {
      const goal = categoryGoal(data.goals, c.id) ?? null;
      if (goal) anchors.add(goal.id);
      if (!c.enabled) continue;
      const list = goal ? (contributions.get(goal.id) ?? []) : [];
      out.push({ key: c.id, name: c.name, color: c.color, goal, summary: goal ? goalSummary(goal, list, today) : EMPTY_SUMMARY, contributions: list, legacy: false });
    }
    for (const g of data.goals) {
      if (anchors.has(g.id) || g.status === "ARCHIVED") continue;
      const category = labelOf(settings.categories, g.categoryId);
      if (category && !category.enabled) continue;
      const list = contributions.get(g.id) ?? [];
      out.push({ key: g.id, name: g.name, color: category?.color ?? OTHER_COLOR, goal: g, summary: goalSummary(g, list, today), contributions: list, legacy: true });
    }
    return out;
  }, [settings.categories, data.goals, contributions, today]);

  const totals = rows.reduce((t, r) => ({ saved: t.saved + r.summary.savedPaise, target: t.target + (r.goal?.targetPaise ?? 0) }), { saved: 0, target: 0 });
  const thisMonth = monthOf(today);
  const monthIn = rows.reduce((s, r) => s + r.contributions.filter((c) => monthOf(c.date) === thisMonth && c.amountPaise > 0).reduce((a, c) => a + c.amountPaise, 0), 0);
  const monthOut = rows.reduce((s, r) => s - r.contributions.filter((c) => monthOf(c.date) === thisMonth && c.amountPaise < 0).reduce((a, c) => a + c.amountPaise, 0), 0);
  const overallPercent = totals.target > 0 ? Math.max(0, Math.min(100, (totals.saved / totals.target) * 100)) : 0;
  const reachedCount = rows.filter((r) => r.summary.reached).length;

  const history = useMemo(
    () =>
      rows
        .filter((r) => historyFor === "all" || r.key === historyFor)
        .flatMap((r) => r.contributions.map((c) => ({ row: r, c })))
        .sort((a, b) => (a.c.date === b.c.date ? 0 : a.c.date < b.c.date ? 1 : -1)),
    [rows, historyFor],
  );

  return (
    <>
      <PageHeader
        title="My Savings"
        actions={
          <Link href={SETTINGS_HREF} className={cn(buttonVariants({ variant: "outline" }))}>
            <Settings2 /> Savings settings
          </Link>
        }
      />

      {/* Overall: everything saved across the categories. */}
      <section className="relative mb-5 overflow-hidden rounded-3xl border bg-gradient-to-br from-primary/10 via-card to-emerald-500/10 p-5 shadow-sm animate-in fade-in slide-in-from-bottom-2 duration-500 sm:p-6">
        <div aria-hidden className="pointer-events-none absolute -top-16 -right-16 size-48 rounded-full bg-primary/10 blur-3xl" />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
              <PiggyBank className="size-4" aria-hidden /> Overall saved
            </p>
            <p className={cn("mt-1 text-3xl font-bold tracking-tight sm:text-4xl", totals.saved < 0 && "text-destructive")}>
              <Money paise={totals.saved} />
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              of <span className="font-medium text-foreground tabular-nums">{formatINR(totals.target)}</span> across {rows.length} {rows.length === 1 ? "saving" : "savings"}
            </p>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center sm:gap-3">
            <MiniStat label="Still to save" value={formatINR(Math.max(0, totals.target - totals.saved))} />
            <MiniStat label="This month" value={`+${formatINR(monthIn)}`} hint={monthOut > 0 ? `${formatINR(monthOut)} spent` : undefined} tone={monthIn > 0 ? "up" : undefined} />
            <MiniStat label="Goals reached" value={`${reachedCount} / ${rows.filter((r) => (r.goal?.targetPaise ?? 0) > 0).length}`} />
          </div>
        </div>
        {/* One bar made of every category's colour, each as wide as its share of all the targets. */}
        <div className="relative mt-5">
          <div className="flex h-4 overflow-hidden rounded-full bg-muted/80" role="progressbar" aria-label="Overall progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(overallPercent)}>
            {totals.target > 0
              ? rows.map((r, i) => {
                  const w = Math.max(0, r.summary.savedPaise) / totals.target;
                  return <div key={r.key} title={`${r.name}: ${formatINR(r.summary.savedPaise)}`} className="h-full transition-[width] duration-[1400ms] ease-out first:rounded-l-full" style={{ width: shown ? `${Math.min(100, w * 100)}%` : "0%", backgroundColor: r.color, transitionDelay: `${150 + i * 80}ms` }} />;
                })
              : null}
          </div>
          <p className="mt-1.5 text-right text-xs font-medium text-muted-foreground tabular-nums">{Math.round(overallPercent)}%</p>
        </div>
      </section>

      {rows.length === 0 ? (
        <div className="rounded-2xl border border-dashed p-10 text-center">
          <PiggyBank className="mx-auto mb-2 size-8 text-muted-foreground" aria-hidden />
          <p className="text-sm text-muted-foreground">No savings yet. Add your categories (Dental, Food, Education…) with a goal amount, a date and a bank account in Savings settings.</p>
          <Link href={SETTINGS_HREF} className={cn(buttonVariants({ size: "sm" }), "mt-3")}>
            Open Savings settings
          </Link>
        </div>
      ) : (
        <ul className="space-y-3">
          {rows.map((r, i) => (
            <SavingBar
              key={r.key}
              row={r}
              index={i}
              shown={shown}
              settings={settings}
              account={data.accounts.find((a) => a.id === r.goal?.accountId)?.name ?? null}
              historyOpen={historyFor === r.key}
              onHistory={() => setHistoryFor(historyFor === r.key ? "all" : r.key)}
              onMoney={(kind) => setMoney({ row: r, kind })}
              onRemove={() => setRemoving(r)}
            />
          ))}
        </ul>
      )}

      {/* History: every time money was added to or taken from a saving. */}
      {rows.length > 0 ? (
        <section className="mt-6 rounded-2xl border bg-card p-4 shadow-sm sm:p-5" aria-label="Savings history">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">History</h2>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Show the history of">
              <Chip active={historyFor === "all"} onClick={() => setHistoryFor("all")}>
                All
              </Chip>
              {rows.map((r) => (
                <Chip key={r.key} active={historyFor === r.key} color={r.color} onClick={() => setHistoryFor(r.key)}>
                  {r.name}
                </Chip>
              ))}
            </div>
          </div>
          {history.length === 0 ? (
            <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">Nothing added or taken out yet. Credits into a linked bank account, Save to in Quick Entry, and money you add here all show up here.</p>
          ) : (
            <ul className="max-h-[32rem] divide-y overflow-y-auto rounded-xl border">
              {history.slice(0, 300).map(({ row, c }, i) => (
                <HistoryRow key={`${row.key}-${c.source}-${c.id}`} row={row} c={c} index={i} run={run} actions={actions} />
              ))}
            </ul>
          )}
          {history.length > 300 ? <p className="mt-2 text-xs text-muted-foreground">Showing the latest 300 of {history.length}.</p> : null}
        </section>
      ) : null}

      <MoneyDialog
        key={money ? `${money.row.key}-${money.kind}` : "none"}
        kind={money?.kind ?? null}
        goalName={money?.row.name ?? ""}
        today={today}
        onOpenChange={(o) => !o && setMoney(null)}
        onSave={async (amount, date, note) => {
          if (!money?.row.goal) return "Save this category in Savings settings first.";
          const err = await run(actions.entry, { goalId: money.row.goal.id, kind: money.kind, amount, date, note }, money.kind === "WITHDRAWAL" ? "Withdrawal saved." : "Money added.");
          if (!err) setMoney(null);
          return err;
        }}
      />
      <ConfirmDialog open={removing !== null} onOpenChange={(o) => !o && setRemoving(null)} title={`Delete ${removing?.name ?? "this goal"}?`} description="The goal and its manual entries are removed. Your transactions are not changed." confirmLabel="Delete" onConfirm={async () => {
        const err = removing?.goal ? await run(actions.remove, { goalId: removing.goal.id }, "Goal deleted.") : null;
        if (!err) setRemoving(null);
        return err;
      }} />
    </>
  );
}

function MiniStat({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "up" | "down" }) {
  return (
    <div className="rounded-xl border bg-background/70 px-2.5 py-2 backdrop-blur-sm">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className={cn("text-sm font-semibold tabular-nums", tone === "up" && "text-emerald-600 dark:text-emerald-400", tone === "down" && "text-destructive")}>{value}</p>
      {hint ? <p className="text-[11px] text-amber-700 tabular-nums dark:text-amber-400">{hint}</p> : null}
    </div>
  );
}

function Chip({ active, color, onClick, children }: { active: boolean; color?: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={active} onClick={onClick} className={cn("flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors", active ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-muted")}>
      {color ? <span aria-hidden className="size-2 rounded-full ring-1 ring-background" style={{ backgroundColor: color }} /> : null}
      {children}
    </button>
  );
}

function SavingBar({ row, index, shown, settings, account, historyOpen, onHistory, onMoney, onRemove }: { row: Row; index: number; shown: boolean; settings: SavingsSettings; account: string | null; historyOpen: boolean; onHistory: () => void; onMoney: (kind: "CONTRIBUTION" | "WITHDRAWAL") => void; onRemove: () => void }) {
  const { goal, summary: s } = row;
  const target = goal?.targetPaise ?? 0;
  const pct = target > 0 ? Math.max(0, Math.min(100, s.percent)) : 0;
  const m = settings.metrics;
  const overdue = goal?.targetDate && s.daysLeft === 0 && !s.reached;

  return (
    <li className="group rounded-2xl border bg-card p-4 shadow-sm transition-shadow hover:shadow-md animate-in fade-in slide-in-from-bottom-3 fill-mode-both" style={{ animationDelay: `${index * 70}ms`, animationDuration: "500ms" }}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span aria-hidden className="size-3 shrink-0 rounded-full ring-4" style={{ backgroundColor: row.color, ["--tw-ring-color" as string]: `${row.color}33` }} />
        <p className="min-w-0 flex-1 truncate font-semibold">{row.name}</p>
        {s.reached ? (
          <span className="flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 animate-in zoom-in duration-500">
            <Sparkles className="size-3" aria-hidden /> Goal reached
          </span>
        ) : null}
        <p className="text-sm tabular-nums">
          <Money paise={s.savedPaise} className={cn("font-semibold", s.savedPaise < 0 && "text-destructive")} />
          <span className="text-muted-foreground"> / {target > 0 ? formatINR(target) : "no target"}</span>
        </p>
      </div>

      {/* The bar: total target, and how much of it is collected. */}
      <div className="mt-3 flex items-center gap-3">
        <div className="relative h-3.5 flex-1 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={`${row.name} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
          <div className="relative h-full overflow-hidden rounded-full transition-[width] duration-[1200ms] ease-[cubic-bezier(.22,1,.36,1)]" style={{ width: shown ? `${pct}%` : "0%", background: `linear-gradient(90deg, ${row.color}b3, ${row.color})`, transitionDelay: `${200 + index * 90}ms` }}>
            {pct > 0 ? <span aria-hidden className="savings-shimmer absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/45 to-transparent" /> : null}
          </div>
        </div>
        {m.percent ? <span className="w-12 shrink-0 text-right text-sm font-semibold tabular-nums">{target > 0 ? `${Math.round(s.percent)}%` : "–"}</span> : null}
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span>
          Added <b className="font-medium text-emerald-700 tabular-nums dark:text-emerald-400">{formatINR(s.addedPaise)}</b>
        </span>
        {s.spentPaise > 0 ? (
          <>
            <span>
              Spent <b className="font-medium text-amber-700 tabular-nums dark:text-amber-400">{formatINR(s.spentPaise)}</b>
            </span>
            <span>
              Balance <b className={cn("font-medium tabular-nums", s.balancePaise < 0 ? "text-destructive" : "text-foreground")}>{formatINR(s.balancePaise)}</b>
            </span>
          </>
        ) : null}
        {m.remaining && target > 0 ? (
          <span>
            Remaining <b className="font-medium text-foreground tabular-nums">{formatINR(s.remainingPaise)}</b>
          </span>
        ) : null}
        {m.targetDate && goal?.targetDate ? (
          <span className={cn(overdue && "text-destructive")}>
            Save by <b className="font-medium text-foreground">{formatDay(goal.targetDate)}</b>
          </span>
        ) : null}
        {m.daysLeft && s.daysLeft !== null && !s.reached ? <span className={cn(overdue && "font-medium text-destructive")}>{s.daysLeft === 0 ? "Date reached" : `${s.daysLeft} days left`}</span> : null}
        {m.monthlyNeeded && s.monthlyNeededPaise !== null && !s.reached && target > 0 ? (
          <span>
            Needed / month <b className="font-medium text-foreground tabular-nums">{formatINR(s.monthlyNeededPaise)}</b>
          </span>
        ) : null}
        {account ? (
          <span className="flex items-center gap-1">
            <Landmark className="size-3" aria-hidden /> {account}
          </span>
        ) : null}
        {!goal ? (
          <Link href={SETTINGS_HREF} className="font-medium text-primary underline-offset-4 hover:underline">
            Set a goal amount and bank account
          </Link>
        ) : null}
      </div>

      {goal ? (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <Button size="sm" variant="outline" onClick={() => onMoney("CONTRIBUTION")}>
            <Plus /> Add
          </Button>
          <Button size="sm" variant="outline" onClick={() => onMoney("WITHDRAWAL")}>
            <Minus /> Withdraw
          </Button>
          {row.legacy ? (
            <Button size="icon-sm" variant="ghost" aria-label={`Delete ${row.name}`} onClick={onRemove}>
              <Trash2 />
            </Button>
          ) : null}
          <Button size="sm" variant="ghost" className="ml-auto" aria-pressed={historyOpen} onClick={onHistory}>
            {historyOpen ? "All history" : "History"} <ChevronDown className={cn("transition-transform", historyOpen && "rotate-180")} />
          </Button>
        </div>
      ) : null}
    </li>
  );
}

const SOURCE_LABEL: Record<Contribution["source"], string> = { auto: "Bank account", assigned: "Save to", opening: "Saved before", manual: "Added by you", withdrawal: "Spent / withdrawn by you" };

function HistoryRow({ row, c, index, run, actions }: { row: Row; c: Contribution; index: number; run: (a: Act, raw: unknown, ok?: string) => Promise<string | null>; actions: SavingsActions }) {
  const goalId = row.goal?.id;
  const up = c.amountPaise >= 0;
  return (
    <li className="flex items-center gap-3 px-3 py-2 text-sm animate-in fade-in slide-in-from-left-1 fill-mode-both" style={{ animationDelay: `${Math.min(index, 15) * 30}ms`, animationDuration: "350ms" }}>
      <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-full", up ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" : "bg-amber-500/15 text-amber-700 dark:text-amber-400")} aria-hidden>
        {up ? <ArrowUpRight className="size-4" /> : <ArrowDownRight className="size-4" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2">
          <span className={cn("font-semibold tabular-nums", up ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400")}>
            {up ? "+" : "Spent "}
            {formatINR(Math.abs(c.amountPaise))}
          </span>
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: row.color }} /> {row.name}
          </span>
        </p>
        <p className="truncate text-xs text-muted-foreground">
          {formatDay(c.date)} · {c.source === "auto" ? (up ? "Credited to the bank account" : "Spent from the bank account") : c.source === "assigned" ? (up ? "Added from Quick Entry (Save to)" : "Spent from Quick Entry (Save to)") : SOURCE_LABEL[c.source]}
          {c.fullPaise && c.fullPaise !== Math.abs(c.amountPaise) ? ` (share of ${formatINR(c.fullPaise)})` : ""}
          {c.note && c.source !== "opening" ? ` · ${c.note}` : ""}
        </p>
      </div>
      {goalId && c.source === "auto" ? (
        <Button size="sm" variant="ghost" title="Don't count this for this saving" onClick={() => void run(actions.mark, { goalId, transactionId: c.transactionId, mark: "EXCLUDE" }, "Left out of this saving.")}>
          Leave out
        </Button>
      ) : goalId && c.source === "assigned" ? (
        <Button size="sm" variant="ghost" title="Take it off this saving" onClick={() => void run(actions.mark, { goalId, transactionId: c.transactionId, mark: "RESET" }, "Taken off this saving.")}>
          Undo
        </Button>
      ) : c.source === "manual" || c.source === "withdrawal" ? (
        <Button size="icon-sm" variant="ghost" aria-label="Delete this entry" onClick={() => void run(actions.removeEntry, { entryId: c.id }, "Entry deleted.")}>
          <Trash2 />
        </Button>
      ) : null}
    </li>
  );
}

function MoneyDialog({ kind, goalName, today, onOpenChange, onSave }: { kind: "CONTRIBUTION" | "WITHDRAWAL" | null; goalName: string; today: string; onOpenChange: (o: boolean) => void; onSave: (amount: number, date: string, note: string | null) => Promise<string | null> }) {
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={kind !== null} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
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
            <DialogTitle>
              {kind === "WITHDRAWAL" ? "Withdraw from" : "Add money to"} {goalName}
            </DialogTitle>
            <DialogDescription>{kind === "WITHDRAWAL" ? "Money taken out of this saving." : "Money saved for this outside the linked bank account."}</DialogDescription>
          </DialogHeader>
          <Input autoFocus inputMode="decimal" aria-label="Amount" placeholder="Amount" value={amount} onChange={(e) => setAmount(e.target.value)} className="text-base" />
          <DatePicker value={date} onChange={setDate} ariaLabel="Date" />
          <Input aria-label="Note" placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} className="text-base sm:text-sm" />
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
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
