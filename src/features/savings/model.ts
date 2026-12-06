import { z } from "zod";
import { label, labelListSchema } from "@/features/life/labels";

/**
 * My Savings. A goal's saved amount = what was saved before it was added + manual contributions − withdrawals + its share of
 * the money that came into its linked bank account (credits and transfers in, as Settings says). That share is worked out each
 * time from the transactions themselves, so editing or deleting a transaction changes the goal too, and nothing is stored twice.
 * A transaction can be given wholly to one goal (ASSIGN) or left out of a goal (EXCLUDE).
 */

export const GOAL_STATUSES = ["ACTIVE", "PAUSED", "COMPLETED", "ARCHIVED"] as const;
export type GoalStatus = (typeof GOAL_STATUSES)[number];
export const GOAL_STATUS_LABEL: Record<GoalStatus, string> = { ACTIVE: "Active", PAUSED: "Paused", COMPLETED: "Completed", ARCHIVED: "Archived" };

export const ENTRY_KINDS = ["CONTRIBUTION", "WITHDRAWAL", "ASSIGN", "EXCLUDE"] as const;
export type EntryKind = (typeof ENTRY_KINDS)[number];

export const SAVINGS_METRICS = ["saved", "remaining", "percent", "monthlyNeeded", "daysLeft", "targetDate"] as const;
export type SavingsMetric = (typeof SAVINGS_METRICS)[number];
export const SAVINGS_METRIC_LABEL: Record<SavingsMetric, string> = { saved: "Saved", remaining: "Remaining", percent: "Progress %", monthlyNeeded: "Needed per month", daysLeft: "Days left", targetDate: "Target date" };

export const savingsSchema = z.object({
  categories: labelListSchema([label("emergency", "Emergency Fund", "#dc2626"), label("bike", "Bike", "#2563eb"), label("house", "Rental Deposit", "#d97706"), label("travel", "Travel", "#059669"), label("education", "Education", "#7c3aed"), label("other", "Other", "#64748b")]),
  /** Which money into a linked account counts for its goals. */
  rules: z
    .object({
      credits: z.boolean().default(true),
      transfers: z.boolean().default(true),
      /** When not empty, only transactions whose reason or details contain one of these words count. */
      keywords: z.array(z.string().trim().min(1).max(60)).max(50).default([]),
    })
    .default({ credits: true, transfers: true, keywords: [] }),
  metrics: z.record(z.enum(SAVINGS_METRICS), z.boolean()).default({ saved: true, remaining: true, percent: true, monthlyNeeded: true, daysLeft: true, targetDate: true }),
  showArchived: z.boolean().default(false),
});
export type SavingsSettings = z.infer<typeof savingsSchema>;

export interface GoalRecord {
  id: string;
  name: string;
  categoryId: string | null;
  targetPaise: number;
  openingPaise: number;
  startDate: string;
  targetDate: string | null;
  accountId: string | null;
  allocationPercent: number;
  status: GoalStatus;
  notes: string | null;
}

export interface GoalEntry {
  id: string;
  goalId: string;
  kind: EntryKind;
  amountPaise: number;
  date: string;
  transactionId: string | null;
  note: string | null;
}

/** Money that came into an account. */
export interface IncomingTx {
  id: string;
  date: string;
  amountPaise: number;
  toAccountId: string;
  kind: "credit" | "transfer";
  text: string;
}

export interface Contribution {
  /** The entry id for manual ones, the transaction id for automatic ones. */
  id: string;
  date: string;
  amountPaise: number;
  source: "opening" | "manual" | "withdrawal" | "auto" | "assigned";
  transactionId: string | null;
  note: string | null;
  /** For automatic ones: the whole transaction amount, of which this goal gets amountPaise. */
  fullPaise?: number;
}

/** Whether an incoming transaction is the kind Settings says counts. */
export function txCounts(tx: IncomingTx, rules: SavingsSettings["rules"]): boolean {
  if (tx.kind === "credit" && !rules.credits) return false;
  if (tx.kind === "transfer" && !rules.transfers) return false;
  if (rules.keywords.length === 0) return true;
  const text = tx.text.toLowerCase();
  return rules.keywords.some((k) => text.includes(k.toLowerCase()));
}

/**
 * Every contribution of each goal, newest first. A transaction ASSIGNed to a goal counts wholly for that goal and for no other
 * (whatever account it came into); otherwise each active or completed goal linked to its account, started by its date, gets its
 * allocation percent of it, unless that goal EXCLUDEs it.
 */
export function goalContributions(goals: readonly GoalRecord[], entries: readonly GoalEntry[], txs: readonly IncomingTx[], rules: SavingsSettings["rules"]): Map<string, Contribution[]> {
  const out = new Map<string, Contribution[]>(goals.map((g) => [g.id, []]));
  const assigned = new Map<string, string>();
  const excluded = new Set<string>();
  for (const e of entries) {
    if (e.kind === "ASSIGN" && e.transactionId) assigned.set(e.transactionId, e.goalId);
    if (e.kind === "EXCLUDE" && e.transactionId) excluded.add(`${e.goalId}:${e.transactionId}`);
  }
  for (const g of goals) {
    if (g.openingPaise > 0) out.get(g.id)!.push({ id: `opening-${g.id}`, date: g.startDate, amountPaise: g.openingPaise, source: "opening", transactionId: null, note: "Saved before" });
  }
  for (const e of entries) {
    const list = out.get(e.goalId);
    if (!list) continue;
    if (e.kind === "CONTRIBUTION") list.push({ id: e.id, date: e.date, amountPaise: e.amountPaise, source: "manual", transactionId: null, note: e.note });
    if (e.kind === "WITHDRAWAL") list.push({ id: e.id, date: e.date, amountPaise: -e.amountPaise, source: "withdrawal", transactionId: null, note: e.note });
  }
  for (const tx of txs) {
    const owner = assigned.get(tx.id);
    if (owner) {
      out.get(owner)?.push({ id: tx.id, date: tx.date, amountPaise: tx.amountPaise, source: "assigned", transactionId: tx.id, note: tx.text || null, fullPaise: tx.amountPaise });
      continue;
    }
    if (!txCounts(tx, rules)) continue;
    for (const g of goals) {
      if (g.accountId !== tx.toAccountId || g.status === "PAUSED" || g.status === "ARCHIVED" || tx.date < g.startDate || excluded.has(`${g.id}:${tx.id}`)) continue;
      const share = Math.round((tx.amountPaise * g.allocationPercent) / 100);
      if (share > 0) out.get(g.id)!.push({ id: tx.id, date: tx.date, amountPaise: share, source: "auto", transactionId: tx.id, note: tx.text || null, fullPaise: tx.amountPaise });
    }
  }
  for (const list of out.values()) list.sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? 1 : -1));
  return out;
}

export interface GoalSummary {
  savedPaise: number;
  remainingPaise: number;
  /** 0–100+, one decimal. */
  percent: number;
  daysLeft: number | null;
  /** Per month from today to the target date, rounded up; null with no target date. */
  monthlyNeededPaise: number | null;
  reached: boolean;
}

const dayNumber = (date: string) => Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)) / 86_400_000;

export function goalSummary(goal: Pick<GoalRecord, "targetPaise" | "targetDate">, contributions: readonly Contribution[], today: string): GoalSummary {
  const savedPaise = contributions.reduce((s, c) => s + c.amountPaise, 0);
  const remainingPaise = Math.max(0, goal.targetPaise - savedPaise);
  const percent = goal.targetPaise > 0 ? Math.round((savedPaise / goal.targetPaise) * 1000) / 10 : 0;
  const daysLeft = goal.targetDate ? Math.max(0, dayNumber(goal.targetDate) - dayNumber(today)) : null;
  let monthlyNeededPaise: number | null = null;
  if (daysLeft !== null) monthlyNeededPaise = remainingPaise === 0 ? 0 : daysLeft === 0 ? remainingPaise : Math.ceil(remainingPaise / Math.max(1, daysLeft / 30.4375));
  return { savedPaise, remainingPaise, percent, daysLeft, monthlyNeededPaise, reached: savedPaise >= goal.targetPaise && goal.targetPaise > 0 };
}

/** Checks a goal typed in the form. */
export const goalInputSchema = z
  .object({
    name: z.string().trim().min(1, "Give the goal a name.").max(100),
    categoryId: z.string().max(40).nullable(),
    target: z.number().int().positive("Enter the target amount."),
    opening: z.number().int().min(0).default(0),
    startDate: z.iso.date(),
    targetDate: z.iso.date().nullable(),
    accountId: z.uuid().nullable(),
    allocationPercent: z.number().min(0).max(100).default(100),
    notes: z.string().max(1000).nullable(),
  })
  .refine((g) => !g.targetDate || g.targetDate >= g.startDate, { message: "The target date is before the start date.", path: ["targetDate"] });
export type GoalInput = z.infer<typeof goalInputSchema>;

/** The total share of an account's money given to its goals; above 100 means a rupee would be counted more than once. */
export function allocationOf(goals: readonly Pick<GoalRecord, "id" | "accountId" | "allocationPercent" | "status">[], accountId: string, exceptId?: string): number {
  return goals.filter((g) => g.accountId === accountId && g.id !== exceptId && g.status !== "ARCHIVED" && g.status !== "PAUSED").reduce((s, g) => s + g.allocationPercent, 0);
}
