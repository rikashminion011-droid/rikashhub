import { z } from "zod";
import { label, labelListSchema } from "@/features/life/labels";

/**
 * My Savings. Each savings category in Settings (Dental, Food, Education…) is a goal: its target amount, the date to save it
 * by and the bank account its money sits in are set right there in the one Settings list. A goal's saved amount = what was
 * saved before + manual contributions + the money that came into its linked bank account + credits Quick Entry's Save to gave it;
 * debits (Save to debits, money out of the account, withdrawals) are money spent for the goal and count as achieved too, without
 * counting money twice (see goalSummary). That is worked out
 * each time from the transactions themselves, so editing or deleting a transaction changes the goal too, and nothing is stored
 * twice. A transaction can be given wholly to one goal (ASSIGN) or left out of a goal (EXCLUDE).
 *
 * When one bank account is linked to several goals, its money is not split by guesswork: only what Save to gives a goal counts
 * for it (unless the goals' shares add up to 100% or less, as goals made before categories carried them).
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
      /** Money of the linked account counts by itself. Off: only what was given to the goal (Save to, or added here). */
      auto: z.boolean().default(false),
      credits: z.boolean().default(true),
      transfers: z.boolean().default(true),
      /** Debits (and transfers out) of the account take money off its goal. */
      debits: z.boolean().default(true),
      /** When not empty, only transactions whose reason or details contain one of these words count. */
      keywords: z.array(z.string().trim().min(1).max(60)).max(50).default([]),
    })
    .default({ auto: false, credits: true, transfers: true, debits: true, keywords: [] }),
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

/** Money that came into or went out of an account. */
export interface MoneyTx {
  id: string;
  date: string;
  amountPaise: number;
  /** The account it went out of (debits and transfers), or null. */
  fromAccountId: string | null;
  /** The account it came into (credits and transfers), or null. */
  toAccountId: string | null;
  kind: "credit" | "debit" | "transfer";
  text: string;
}

export interface Contribution {
  /** The entry id for manual ones, the transaction id for automatic ones. */
  id: string;
  date: string;
  amountPaise: number;
  source: "opening" | "manual" | "withdrawal" | "auto" | "assigned";
  /** "in" adds to the goal, "out" takes from it. */
  direction: "in" | "out";
  transactionId: string | null;
  note: string | null;
  /** For automatic ones: the whole transaction amount, of which this goal gets amountPaise. */
  fullPaise?: number;
}

/** Whether a transaction is the kind Settings says counts, for money going this way. */
export function txCounts(tx: MoneyTx, rules: SavingsSettings["rules"], direction: "in" | "out" = "in"): boolean {
  if (tx.kind === "credit" && (direction === "out" || !rules.credits)) return false;
  if (tx.kind === "debit" && (direction === "in" || !rules.debits)) return false;
  if (tx.kind === "transfer" && (direction === "in" ? !rules.transfers : !rules.debits)) return false;
  if (rules.keywords.length === 0) return true;
  const text = tx.text.toLowerCase();
  return rules.keywords.some((k) => text.includes(k.toLowerCase()));
}

const counting = (g: GoalRecord) => g.status !== "PAUSED" && g.status !== "ARCHIVED";

/**
 * Every contribution of each goal, newest first. A transaction ASSIGNed to a goal (Save to) counts wholly for that goal and for
 * no other, whatever account it touched: a credit or transfer adds, a debit takes away. Otherwise a goal linked to the account
 * gets its share of what came in (+) and went out (−) since its start date, unless it EXCLUDEs it, and only while the shares of
 * the goals on that account add up to 100% or less.
 */
export function goalContributions(goals: readonly GoalRecord[], entries: readonly GoalEntry[], txs: readonly MoneyTx[], rules: SavingsSettings["rules"]): Map<string, Contribution[]> {
  const out = new Map<string, Contribution[]>(goals.map((g) => [g.id, []]));
  const assigned = new Map<string, string>();
  const excluded = new Set<string>();
  for (const e of entries) {
    if (e.kind === "ASSIGN" && e.transactionId) assigned.set(e.transactionId, e.goalId);
    if (e.kind === "EXCLUDE" && e.transactionId) excluded.add(`${e.goalId}:${e.transactionId}`);
  }
  for (const g of goals) {
    if (g.openingPaise > 0) out.get(g.id)!.push({ id: `opening-${g.id}`, date: g.startDate, amountPaise: g.openingPaise, source: "opening", direction: "in", transactionId: null, note: "Saved before" });
  }
  for (const e of entries) {
    const list = out.get(e.goalId);
    if (!list) continue;
    if (e.kind === "CONTRIBUTION") list.push({ id: e.id, date: e.date, amountPaise: e.amountPaise, source: "manual", direction: "in", transactionId: null, note: e.note });
    if (e.kind === "WITHDRAWAL") list.push({ id: e.id, date: e.date, amountPaise: -e.amountPaise, source: "withdrawal", direction: "out", transactionId: null, note: e.note });
  }
  // Accounts whose goals' shares add up to more than 100% would count a rupee twice: those count only through Save to.
  const shared = new Map<string, number>();
  for (const g of goals) if (g.accountId && counting(g)) shared.set(g.accountId, (shared.get(g.accountId) ?? 0) + g.allocationPercent);
  const automatic = (accountId: string) => rules.auto && (shared.get(accountId) ?? 0) <= 100;

  for (const tx of txs) {
    const owner = assigned.get(tx.id);
    if (owner) {
      const direction = tx.kind === "debit" ? "out" : "in";
      out.get(owner)?.push({ id: tx.id, date: tx.date, amountPaise: direction === "out" ? -tx.amountPaise : tx.amountPaise, source: "assigned", direction, transactionId: tx.id, note: tx.text || null, fullPaise: tx.amountPaise });
      continue;
    }
    for (const g of goals) {
      if (!g.accountId || !counting(g) || !automatic(g.accountId) || tx.date < g.startDate || excluded.has(`${g.id}:${tx.id}`)) continue;
      const direction = tx.toAccountId === g.accountId ? "in" : tx.fromAccountId === g.accountId ? "out" : null;
      // A transfer between two accounts of the same goal changes nothing.
      if (!direction || (tx.toAccountId === g.accountId && tx.fromAccountId === g.accountId) || !txCounts(tx, rules, direction)) continue;
      const share = Math.round((tx.amountPaise * g.allocationPercent) / 100);
      if (share > 0) out.get(g.id)!.push({ id: tx.id, date: tx.date, amountPaise: direction === "out" ? -share : share, source: "auto", direction, transactionId: tx.id, note: tx.text || null, fullPaise: tx.amountPaise });
    }
  }
  for (const list of out.values()) list.sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? 1 : -1));
  return out;
}

export interface GoalSummary {
  /** How much of the goal is achieved: what was added or what was spent on it, whichever is more (see goalSummary). */
  savedPaise: number;
  /** Money added: credits, Save to credits, money added here, saved before. */
  addedPaise: number;
  /** Money spent for it: debits, Save to debits, withdrawals. */
  spentPaise: number;
  /** Added − spent: what is still kept aside (below 0 when more was spent than added). */
  balancePaise: number;
  remainingPaise: number;
  /** 0–100+, one decimal. */
  percent: number;
  daysLeft: number | null;
  /** Per month from today to the target date, rounded up; null with no target date. */
  monthlyNeededPaise: number | null;
  reached: boolean;
}

const dayNumber = (date: string) => Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)) / 86_400_000;

/**
 * A credit adds to the goal; a debit is money spent for the goal, so it counts as achieved too. Money that was added and then
 * spent is the same money, so it is not counted twice: achieved = the larger of added and spent. With a ₹3,000 goal, ₹2,000
 * credited = ₹2,000 achieved; ₹2,000 debited = ₹2,000 achieved; ₹2,000 credited then ₹2,000 spent = still ₹2,000 achieved.
 */
export function goalSummary(goal: Pick<GoalRecord, "targetPaise" | "targetDate">, contributions: readonly Contribution[], today: string): GoalSummary {
  const addedPaise = contributions.reduce((s, c) => s + Math.max(0, c.amountPaise), 0);
  const spentPaise = contributions.reduce((s, c) => s + Math.max(0, -c.amountPaise), 0);
  const savedPaise = Math.max(addedPaise, spentPaise);
  const remainingPaise = Math.max(0, goal.targetPaise - savedPaise);
  const percent = goal.targetPaise > 0 ? Math.round((savedPaise / goal.targetPaise) * 1000) / 10 : 0;
  const daysLeft = goal.targetDate ? Math.max(0, dayNumber(goal.targetDate) - dayNumber(today)) : null;
  let monthlyNeededPaise: number | null = null;
  if (daysLeft !== null) monthlyNeededPaise = remainingPaise === 0 ? 0 : daysLeft === 0 ? remainingPaise : Math.ceil(remainingPaise / Math.max(1, daysLeft / 30.4375));
  return { savedPaise, addedPaise, spentPaise, balancePaise: addedPaise - spentPaise, remainingPaise, percent, daysLeft, monthlyNeededPaise, reached: savedPaise >= goal.targetPaise && goal.targetPaise > 0 };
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

/** One row of the Settings list: a category with its goal (target, date to save by, linked bank account). */
export const categoryGoalSchema = z.object({
  categoryId: z.string().min(1).max(40),
  name: z.string().trim().min(1).max(60),
  enabled: z.boolean(),
  /** Paise; 0 means no target yet. */
  target: z.number().int().min(0).max(1_000_000_000_00),
  targetDate: z.iso.date().nullable(),
  accountId: z.uuid().nullable(),
});
export type CategoryGoalInput = z.infer<typeof categoryGoalSchema>;

/** What the Settings list shows for each category's goal. */
export interface CategoryGoalSetting {
  target: number;
  targetDate: string | null;
  accountId: string | null;
}

/** The goal that stands for a category: the first one made for it (older goals may share a category). */
export function categoryGoal<T extends Pick<GoalRecord, "categoryId">>(goals: readonly T[], categoryId: string): T | undefined {
  return goals.find((g) => g.categoryId === categoryId);
}
