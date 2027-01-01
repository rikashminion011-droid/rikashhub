import type { OthersDetail } from "@/lib/others";
import type { MethodKind } from "@/features/expenses/types";
import type { BalanceGroup } from "./balances";
import type { KeywordEntry } from "./keywords";
import type { QuickPaySettingsData } from "./settings-model";
import type { SplitKind } from "./shares";
import type { EntryType } from "./validation";

/** Shapes shared by the server and the browser. */

/** A bank you can pick in Quick Entry: always a leaf ("GPay → HDFC", or "Cash" when it has no accounts). */
export interface BankOption {
  id: string;
  /** "GPay → HDFC" */
  label: string;
  mainName: string;
  /** The id of the main file it is under (itself for a main file without accounts). */
  mainId?: string;
  name: string;
}

/** A category you can pick: a main ("Food") or a sub-category ("Food → Dosa"). */
export interface CategoryOption {
  id: string;
  label: string;
  mainName: string;
  name: string;
  isSub: boolean;
}

export interface PersonOption {
  id: string;
  name: string;
}

/** One person's part of a shared transaction. */
export interface ShareDetail {
  partyId: string;
  name: string;
  /** Their share as a percentage of the amount. */
  percent: number;
  sharePaise: number;
}

export interface QuickPayOptions {
  banks: BankOption[];
  /** Categories for a Debit (money out). A Credit has its own, separate list: `creditCategories`. */
  categories: CategoryOption[];
  /** Categories for a Credit (money in). */
  creditCategories: CategoryOption[];
  persons: PersonOption[];
  /** Reasons typed on more than two entries, most used first: offered as suggestions in the Reason box. */
  frequentReasons: string[];
  /** Memory categories (when on): each reason as keywordKey writes it, with the categories it has had, the latest first. */
  reasonMemory?: Record<string, string[]>;
  /** Shopping platforms, for the Shopping Portals option. */
  shoppingPlatforms: { id: string; name: string }[];
  /** My Savings goals, for the Save to option of a Credit. */
  savingsGoals?: { id: string; name: string }[];
  /** Words that pick a category from the Reason. */
  keywords: KeywordEntry[];
  /** Field labels, defaults, Split and Credits Added settings. */
  settings: QuickPaySettingsData;
}

export interface BankTreeNode {
  id: string;
  name: string;
  kind: MethodKind;
  accounts: { id: string; name: string }[];
}

export interface CategoryTreeNode {
  id: string;
  name: string;
  keywords: string[];
  subs: { id: string; name: string; keywords: string[] }[];
}

/** One saved Quick Pay entry, ready to load into the form. */
export interface EntryDetails {
  id: string;
  type: EntryType;
  amountPaise: number;
  reason: string;
  accountId: string;
  categoryId: string | null;
  /** Split or Debt when shared with people, otherwise null. */
  splitKind: SplitKind | null;
  /** The people it is shared with, each with their share. */
  shares: ShareDetail[];
  /** Credits added to this debit, newest first. */
  creditIds: string[];
  /** The shopping platform it is filed under (Shopping Portals), or null. */
  shoppingPlatformId: string | null;
  /** For a Credit: the person who credited it, or null for Others. */
  creditedById: string | null;
  /** For a Credit: the My Savings goal it was saved to, or null. */
  saveToGoalId?: string | null;
  /** What was typed beside an Others choice (category, bank, credited by). */
  others?: OthersDetail;
  /** Set when the entry is a self transfer: the bank the money left (also `accountId`) and the bank it went to. */
  transfer?: { fromId: string; toId: string } | null;
  /** ISO instant */
  occurredAt: string;
}

export interface TxRow {
  id: string;
  /** ISO instant */
  occurredAt: string;
  type: EntryType;
  amountPaise: number;
  reason: string;
  /** What an imported statement said ("Paid to Indian Railways"); empty for entries you typed. */
  details: string;
  /** "GPay → Canara" (used in exports and search). */
  bank: string;
  /** Just "Canara": what the table shows. */
  bankName: string;
  bankId: string | null;
  category: string;
  categoryId: string | null;
  /** Set for a self transfer: the bank the money left and the bank it went to. Such a row is neither a debit nor a credit. */
  transfer: { from: string; to: string } | null;
  /** Split or Debt when shared with people, otherwise null. */
  splitKind: SplitKind | null;
  /** The people it is shared with, each with their share. */
  shares: ShareDetail[];
  /** Total of the credits added to this debit, in paise (0 when none). */
  linkedCreditsPaise: number;
  /** For a Credit: who credited it (empty for Others). */
  creditedBy: string;
  creditedById: string | null;
  /** For a Credit left as Others: the name typed beside it (shown as "Others – …"). */
  creditedByOther?: string;
}

export interface TxTotals {
  debitPaise: number;
  creditPaise: number;
  count: number;
}

/** One day's transactions and totals, sent with the Quick Entry page so its Transactions tab has them already. */
export interface DayList {
  /** YYYY-MM-DD, India time. */
  date: string;
  rows: TxRow[];
  totals: TxTotals;
  truncated: boolean;
}

export interface RecentCredit {
  id: string;
  /** CREDIT for money in; DEBIT appears when Credits Added is set to show recent transactions. */
  type: EntryType;
  amountPaise: number;
  reason: string;
  occurredAt: string;
  /** Credit History: what is left of a credit (credit - debits linked to it). Only for credits. */
  remainingPaise?: number;
  /** The default credit source. */
  isDefault?: boolean;
  /** The latest credit. */
  isLatest?: boolean;
}

export interface BalancesData {
  groups: BalanceGroup[];
  totalCurrentPaise: number;
}

export type QuickPayResult<T = object> = ({ ok: true } & T) | { ok: false; error: string; fieldErrors?: Record<string, string> };
