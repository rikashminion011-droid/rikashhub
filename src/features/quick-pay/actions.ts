"use server";

import { syncScrollReminders } from "@/features/less-scroll/server/service";
import { LIFE_SCHEMAS } from "@/features/life/settings-registry";
import { noteReached, saveTransactionTo } from "@/features/savings/server/service";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { readOthers, writeOthers } from "@/lib/others";
import { ExpenseError, ensureUserSetup } from "@/features/expenses/server/service";
import { METHOD_KINDS, type MethodKind } from "@/features/expenses/types";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";
import { toPaise } from "@/lib/finance";
import { RateLimiter } from "@/lib/security/rate-limit";
import { istDateOf, istInstant } from "./datetime";
import { parseTxFilters } from "./filters";
import { MAX_IMPORT_ROWS, banksNeeded, planImport, type ImportRow } from "./import/plan";
import {
  createBulk,
  createEntry,
  createTransfer,
  listForExport,
  deleteEntry,
  getBalances,
  getDayTotals,
  getPeriodTotals,
  getEntry,
  importEntries,
  listCreditChoices,
  listEntryIds,
  patchEntry,
  setOpeningBalance,
  updateEntry,
  updateTransfer,
} from "./server/entries";
import { syncQuickEntryUnbilled } from "@/features/credit-portal/server/service";
import { autoAllocateDebit } from "@/features/credit-history/server/service";
import { syncCreditedBy } from "@/features/debt/server/service";
import { syncQuickEntryPurchase } from "@/features/shopping/server/service";
import { clearBulkDraft, getBulkDraft, saveBulkDraft } from "./server/bulk-draft";
import { assignReasonToCategory, getSettings, resetSettingsSection, saveSettingsSection, setCategoryKeywords } from "./server/prefs";
import { SECTION_SCHEMAS, SETTINGS_SCOPES, SETTINGS_SECTIONS, type QuickPaySettingsData, type SettingsSection } from "./settings-model";
import type { EntryPatch } from "./server/entries";
import type { TxRow, TxTotals } from "./types";
import {
  addBank,
  addMainCategory,
  addSubBank,
  addSubCategory,
  getBankTree,
  getCategoryTree,
  getQuickPayOptions,
  removeBank,
  removeCategory,
  renameBank,
  renameCategory,
} from "./server/settings";
import type { BalancesData, BankTreeNode, CategoryTreeNode, EntryDetails, QuickPayOptions, QuickPayResult, RecentCredit } from "./types";
import {
  MAX_BULK_ROWS,
  parseOpeningBalance,
  validateBulk,
  validateQuickPayInput,
  validateTransfer,
  type BulkRowErrors,
  type BulkRowInput,
} from "./validation";

/**
 * Server actions for Quick Pay. Each one confirms who is signed in, validates the input again on
 * the server, does the work through the service layer, and returns fresh data.
 */

const writeLimiter = new RateLimiter(120, 60_000);
const GENERIC_ERROR = "Something went wrong and nothing was saved. Please try again.";

async function context() {
  const user = await requireUser();
  if (!writeLimiter.check(user.id).allowed) throw new ExpenseError("You are doing that too quickly. Wait a moment and try again.");
  const db = getPrisma();
  await ensureUserSetup(db, user);
  return { user, db };
}

function failure(error: unknown, label: string): { ok: false; error: string } {
  if (error instanceof ExpenseError) return { ok: false, error: error.message };
  // Let sign-in redirects from requireUser() through.
  if (error instanceof Error && String((error as { digest?: unknown }).digest ?? "").startsWith("NEXT_REDIRECT")) throw error;
  console.error(`[quick-pay] ${label} failed`, error);
  return { ok: false, error: GENERIC_ERROR };
}

const refresh = () => {
  revalidatePath("/quick-pay", "layout");
};

const id = z.uuid();
const name = z.string().trim().min(1, "Enter a name.").max(60, "Use at most 60 characters.");

// ───────────────────────── Entries ─────────────────────────

const shareSchema = z.object({ partyId: id, method: z.enum(["PERCENT", "FIXED"]), value: z.string().max(20) });

const entrySchema = z.object({
  requestId: id,
  /** When set, the entry with this id is updated instead of a new one being created. */
  entryId: id.nullable(),
  amount: z.string().max(20),
  type: z.enum(["DEBIT", "CREDIT"]),
  reason: z.string().max(1000),
  accountId: id.nullable(),
  categoryId: id.nullable(),
  split: z.object({ enabled: z.boolean(), kind: z.enum(["SPLIT", "DEBT"]).optional(), shares: z.array(shareSchema).max(30).optional() }),
  /** Credits added to this debit. */
  creditIds: z.array(id).max(50).optional(),
  /** True unless the credit was chosen by hand: a new debit then goes to the default or latest credit (Credit History). */
  creditAuto: z.boolean().optional(),
  /** The Shopping Records platform of this Debit (Shopping Portals). */
  shoppingPlatformId: id.nullable().optional(),
  /** For a Credit: the person who credited it (null or left out is Others). */
  creditedById: id.nullable().optional(),
  /** The My Savings category it goes to (Save to). */
  saveToGoalId: id.nullable().optional(),
  /** What was typed beside an Others choice. */
  others: z.object({ category: z.string().max(200).optional(), bank: z.string().max(200).optional(), creditedBy: z.string().max(200).optional() }).optional(),
  /** When editing: a new date (YYYY-MM-DD) and time (HH:mm) in India time. */
  date: z.string().max(10).optional(),
  time: z.string().max(5).optional(),
});

/**
 * Keeps everything an entry feeds in step with it: its Shopping Records purchase (Shopping Portals), the payment a Credit
 * records against the person who credited it, and the Unbilled row when the bank is one of your credit portals.
 */
async function syncShopping(
  db: ReturnType<typeof getPrisma>,
  userId: string,
  transactionId: string,
  value: { type: "DEBIT" | "CREDIT"; accountId: string; shoppingPlatformId?: string | null; creditedById?: string | null; reason: string; amountPaise: number },
) {
  const row = await db.transaction.findFirst({ where: { id: transactionId, userId }, select: { occurredAt: true } });
  if (!row?.occurredAt) return;
  const entry = { occurredAt: row.occurredAt, reason: value.reason, amountPaise: value.amountPaise };
  await syncQuickEntryPurchase(db, userId, transactionId, value.type === "DEBIT" ? (value.shoppingPlatformId ?? null) : null, entry);
  await syncCreditedBy(db, userId, transactionId, value.type === "CREDIT" ? (value.creditedById ?? null) : null, entry);
  await syncQuickEntryUnbilled(db, userId, transactionId, { accountId: value.accountId, kind: value.type, ...entry });
  revalidatePath("/shopping", "layout");
  revalidatePath("/credit-cards", "layout");
  revalidatePath("/debt", "layout");
}

/** Save to: a Credit (adds) or Debit (takes away) given to a My Savings category counts for it alone. A failure here never loses the entry. */
async function syncSavings(db: ReturnType<typeof getPrisma>, userId: string, transactionId: string, goalId: string | null) {
  try {
    if (await saveTransactionTo(db, userId, transactionId, goalId)) {
      revalidatePath("/savings", "layout");
      if (goalId) await noteReached(db, userId, (await getSettings(db, userId)).savings.rules, goalId, istDateOf(new Date()));
    }
  } catch (error) {
    console.error("[savings] could not save the entry to the saving", error);
  }
}

export async function saveEntryAction(raw: unknown): Promise<QuickPayResult<{ id: string; updated: boolean; duplicate: boolean; amountPaise: number }>> {
  try {
    const parsed = entrySchema.safeParse(raw);
    if (!parsed.success) return { ok: false, error: "That form could not be read. Reload the page and try again." };
    const { requestId, entryId, date, time, creditAuto, saveToGoalId, ...input } = parsed.data;

    const checked = validateQuickPayInput(input);
    if (!checked.ok) {
      const [first] = Object.values(checked.errors);
      return { ok: false, error: first ?? "Check the form and try again.", fieldErrors: checked.errors as Record<string, string> };
    }

    const { user, db } = await context();
    if (checked.value.shoppingPlatformId) {
      const platform = await db.shoppingPlatform.findFirst({ where: { id: checked.value.shoppingPlatformId, userId: user.id, deletedAt: null }, select: { id: true } });
      if (!platform) return { ok: false, error: "That shopping platform no longer exists. Choose another." };
    }
    if (checked.value.creditedById) {
      const person = await db.expenseParty.findFirst({ where: { id: checked.value.creditedById, userId: user.id, deletedAt: null }, select: { id: true } });
      if (!person) return { ok: false, error: "The person who credited this no longer exists. Choose again." };
    }
    if (entryId) {
      let occurredAt: Date | undefined;
      if (date) {
        try {
          occurredAt = istInstant(date, time || "00:00");
        } catch {
          return { ok: false, error: "Enter a valid date and time." };
        }
        if (occurredAt.getTime() > Date.now() + 5 * 60_000) return { ok: false, error: "The date and time cannot be in the future." };
      }
      await updateEntry(db, user.id, entryId, checked.value, occurredAt);
      await syncShopping(db, user.id, entryId, checked.value);
      await syncSavings(db, user.id, entryId, saveToGoalId ?? null);
      refresh();
      return { ok: true, id: entryId, updated: true, duplicate: false, amountPaise: checked.value.amountPaise };
    }
    // A new entry can be dated on a day other than today: it then appears under that day in Transaction History.
    let when: Date | undefined;
    if (date) {
      try {
        when = istInstant(date, time || "00:00");
      } catch {
        return { ok: false, error: "Enter a valid date and time." };
      }
      if (when.getTime() > Date.now() + 5 * 60_000) return { ok: false, error: "The date and time cannot be in the future." };
    }
    const saved = await createEntry(db, user.id, requestId, checked.value, when);
    await syncShopping(db, user.id, saved.id, checked.value);
    if (!saved.duplicate) await syncSavings(db, user.id, saved.id, saveToGoalId ?? null);
    // A new debit with no credit chosen goes to the default (or latest) credit source. A failure here never loses the entry.
    if (!saved.duplicate && checked.value.type === "DEBIT" && checked.value.creditIds.length === 0 && creditAuto !== false) {
      await autoAllocateDebit(db, user.id, saved.id).catch((error) => console.error("[credit-history] could not allocate the debit", error));
      revalidatePath("/credit-history", "layout");
    }
    refresh();
    return { ok: true, id: saved.id, updated: false, duplicate: saved.duplicate, amountPaise: checked.value.amountPaise };
  } catch (error) {
    return failure(error, "save entry");
  }
}

export async function deleteEntryAction(raw: unknown): Promise<QuickPayResult> {
  try {
    const parsed = z.object({ id }).safeParse(raw);
    if (!parsed.success) return { ok: false, error: "That entry could not be found." };
    const { user, db } = await context();
    await deleteEntry(db, user.id, parsed.data.id);
    refresh();
    return { ok: true };
  } catch (error) {
    return failure(error, "delete entry");
  }
}

export async function getEntryAction(raw: unknown): Promise<QuickPayResult<{ entry: EntryDetails }>> {
  try {
    // `transfers`: the Edit pop-up can open a self transfer too; Quick Entry asks without it.
    const parsed = z.object({ id, transfers: z.boolean().optional() }).safeParse(raw);
    if (!parsed.success) return { ok: false, error: "That entry could not be found." };
    const user = await requireUser();
    const entry = await getEntry(getPrisma(), user.id, parsed.data.id, { transfers: parsed.data.transfers ?? false });
    return entry ? { ok: true, entry } : { ok: false, error: "That entry no longer exists." };
  } catch (error) {
    return failure(error, "load entry");
  }
}

export async function getEntryIdsAction(): Promise<QuickPayResult<{ ids: string[] }>> {
  try {
    const user = await requireUser();
    return { ok: true, ids: await listEntryIds(getPrisma(), user.id) };
  } catch (error) {
    return failure(error, "list entries");
  }
}

/** The Credits Added choices, as chosen in Settings (which transactions, and how many). */
export async function getRecentCreditsAction(): Promise<QuickPayResult<{ credits: RecentCredit[] }>> {
  try {
    const user = await requireUser();
    const db = getPrisma();
    const { credits } = await getSettings(db, user.id);
    return { ok: true, credits: await listCreditChoices(db, user.id, credits.source, credits.listSize) };
  } catch (error) {
    return failure(error, "load credits");
  }
}

const patchSchema = z.object({
  id,
  reason: z.string().max(1000).optional(),
  categoryId: id.nullable().optional(),
  split: z.object({ kind: z.enum(["SPLIT", "DEBT"]), shares: z.array(shareSchema).min(1).max(30) }).nullable().optional(),
});

/** Changes one field of a saved entry in place (Reason, category or split) and returns the row as the table shows it. */
export async function patchEntryAction(raw: unknown): Promise<QuickPayResult<{ row: TxRow }>> {
  try {
    const parsed = patchSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, error: "That change could not be read." };
    const { id: entryId, ...patch } = parsed.data;
    const { user, db } = await context();
    const row = await patchEntry(db, user.id, entryId, patch as EntryPatch);
    refresh();
    return { ok: true, row };
  } catch (error) {
    return failure(error, "patch entry");
  }
}

/** Changes who credited a Credit entry (null is Others), right in the Transaction History table. */
export async function setCreditedByAction(raw: unknown): Promise<QuickPayResult> {
  try {
    const parsed = z.object({ id, creditedById: id.nullable(), otherDetail: z.string().max(200).optional() }).safeParse(raw);
    if (!parsed.success) return { ok: false, error: "That change could not be read." };
    const { user, db } = await context();
    const tx = await db.transaction.findFirst({ where: { id: parsed.data.id, userId: user.id, deletedAt: null, quickPay: true, type: "INCOME" }, select: { occurredAt: true, amount: true, description: true, details: true, notes: true } });
    if (!tx?.occurredAt) return { ok: false, error: "Only a Credit can have a Credited By." };
    // Others keeps the name typed beside it ("Others – Local Vegetable Shop"); a person clears it.
    if (parsed.data.otherDetail !== undefined || parsed.data.creditedById) {
      const others = { ...readOthers(tx.notes), creditedBy: parsed.data.creditedById ? undefined : parsed.data.otherDetail };
      await db.transaction.update({ where: { id: parsed.data.id }, data: { notes: writeOthers(others) } });
    }
    await syncCreditedBy(db, user.id, parsed.data.id, parsed.data.creditedById, { occurredAt: tx.occurredAt, amountPaise: toPaise(tx.amount.toString()), reason: tx.description ?? tx.details ?? "" });
    refresh();
    revalidatePath("/debt", "layout");
    revalidatePath("/monthly-due", "layout");
    return { ok: true };
  } catch (error) {
    return failure(error, "set credited by");
  }
}

/** Debit and credit totals for a period, for the header above the tabs. */
export async function getPeriodTotalsAction(raw: unknown): Promise<QuickPayResult<{ totals: TxTotals }>> {
  try {
    const parsed = z.object({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).safeParse(raw);
    if (!parsed.success) return { ok: false, error: "Choose a valid period." };
    const user = await requireUser();
    return { ok: true, totals: await getPeriodTotals(getPrisma(), user.id, parsed.data.from, parsed.data.to) };
  } catch (error) {
    return failure(error, "period totals");
  }
}

/** Debit and credit totals for one day, for the Today's Summary calendar. */
export async function getDayTotalsAction(raw: unknown): Promise<QuickPayResult<{ totals: TxTotals }>> {
  try {
    const parsed = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).safeParse(raw);
    if (!parsed.success) return { ok: false, error: "Choose a valid date." };
    const user = await requireUser();
    return { ok: true, totals: await getDayTotals(getPrisma(), user.id, parsed.data.date) };
  } catch (error) {
    return failure(error, "day totals");
  }
}

export async function getOptionsAction(): Promise<QuickPayResult<{ options: QuickPayOptions }>> {
  try {
    const { user, db } = await context();
    return { ok: true, options: await getQuickPayOptions(db, user.id) };
  } catch (error) {
    return failure(error, "load options");
  }
}

/** The options as Transaction History (its edit pop-up and Add Bulk) uses them: its own settings, following Quick Entry where none were set. */
export async function getGpayOptionsAction(): Promise<QuickPayResult<{ options: QuickPayOptions }>> {
  try {
    const { user, db } = await context();
    return { ok: true, options: await getQuickPayOptions(db, user.id, "gpay") };
  } catch (error) {
    return failure(error, "load options");
  }
}

// ───────────────────────── Self transfer and the period list ─────────────────────────

const transferSchema = z.object({ requestId: id, entryId: id.optional(), fromId: id.nullable(), toId: id.nullable(), amount: z.string().max(20), reason: z.string().max(1000), date: z.string().max(10).optional(), time: z.string().max(5).optional() });

/**
 * Moves money from one bank to another. Both balances change and it shows once in Transaction History.
 * With `entryId` the saved entry is changed into (or stays) a self transfer instead: the Edit pop-up's Self Transfer choice.
 */
export async function saveTransferAction(raw: unknown): Promise<QuickPayResult<{ id: string; duplicate: boolean; amountPaise: number }>> {
  try {
    const parsed = transferSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, error: "That transfer could not be read. Reload the page and try again." };
    const { requestId, entryId, date, time, ...input } = parsed.data;
    const checked = validateTransfer(input);
    if (!checked.ok) {
      const [first] = Object.values(checked.errors);
      return { ok: false, error: first ?? "Check the transfer and try again.", fieldErrors: checked.errors as Record<string, string> };
    }
    // A transfer made from a row of the Add Bulk sheet keeps that row's date and time.
    let occurredAt: Date | undefined;
    if (date) {
      try {
        occurredAt = istInstant(date, time || "00:00");
      } catch {
        return { ok: false, error: "Enter a valid date and time." };
      }
      if (occurredAt.getTime() > Date.now() + 5 * 60_000) return { ok: false, error: "The date and time cannot be in the future." };
    }
    const { user, db } = await context();
    if (entryId) {
      await updateTransfer(db, user.id, entryId, checked.value, occurredAt);
      // A transfer is not saved to any My Savings category, and has no shopping record, payment or Unbilled row any more.
      await syncSavings(db, user.id, entryId, null);
      revalidatePath("/shopping", "layout");
      revalidatePath("/credit-cards", "layout");
      revalidatePath("/debt", "layout");
      revalidatePath("/credit-history", "layout");
      refresh();
      return { ok: true, id: entryId, duplicate: false, amountPaise: checked.value.amountPaise };
    }
    const saved = await createTransfer(db, user.id, requestId, checked.value, occurredAt);
    refresh();
    return { ok: true, id: saved.id, duplicate: saved.duplicate, amountPaise: checked.value.amountPaise };
  } catch (error) {
    return failure(error, "save transfer");
  }
}

const periodSchema = z.object({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) });

/** Every transaction in a period (newest first) with its debit and credit totals, for the Transactions tab. */
export async function listPeriodAction(raw: unknown): Promise<QuickPayResult<{ rows: TxRow[]; totals: TxTotals; truncated: boolean }>> {
  try {
    const parsed = periodSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, error: "Choose a valid period." };
    const user = await requireUser();
    const filters = parseTxFilters({ from: parsed.data.from, to: parsed.data.to });
    const result = await listForExport(getPrisma(), user.id, filters, 500);
    return { ok: true, ...result };
  } catch (error) {
    return failure(error, "list period");
  }
}

// ───────────────────────── Bulk ─────────────────────────

const bulkSchema = z.object({
  requestId: id,
  rows: z
    .array(
      z.object({
        key: z.string().min(1).max(40),
        date: z.string().max(10),
        time: z.string().max(5),
        debit: z.string().max(20),
        credit: z.string().max(20),
        reason: z.string().max(1000),
        accountId: id.nullable(),
        categoryId: id.nullable(),
        shares: z.array(shareSchema).max(30),
        transfer: z.object({ fromId: id, toId: id }).nullable().optional(),
        creditedById: id.nullable().optional(),
        creditedByOther: z.string().max(200).optional(),
        categoryOther: z.string().max(200).optional(),
        bankOther: z.string().max(200).optional(),
        creditIds: z.array(id).max(50).optional(),
        splitKind: z.enum(["SPLIT", "DEBT"]).nullable().optional(),
      }),
    )
    .max(MAX_BULK_ROWS + 200),
});

export async function saveBulkAction(
  raw: unknown,
): Promise<QuickPayResult<{ count: number; duplicate: boolean }> | { ok: false; error: string; rowErrors: Record<string, BulkRowErrors> }> {
  try {
    const parsed = bulkSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, error: "That sheet could not be read. Reload the page and try again." };

    const checked = validateBulk(parsed.data.rows as BulkRowInput[], new Date());
    if (!checked.ok) return { ok: false, error: checked.message, rowErrors: checked.errors };

    const { user, db } = await context();
    const saved = await createBulk(db, user.id, parsed.data.requestId, checked.rows);
    refresh();
    return { ok: true, count: saved.count, duplicate: saved.duplicate };
  } catch (error) {
    return failure(error, "save bulk");
  }
}

// ───────────────────────── Add Bulk draft ─────────────────────────

export interface BulkDraftActions {
  load: typeof loadBulkDraftAction;
  save: typeof saveBulkDraftAction;
  clear: typeof clearBulkDraftAction;
}

/** The saved Add Bulk draft, if there is one. */
export async function loadBulkDraftAction(): Promise<QuickPayResult<{ draft: { rows: unknown[]; savedAt: number; count: number } | null }>> {
  try {
    const user = await requireUser();
    return { ok: true, draft: await getBulkDraft(getPrisma(), user.id) };
  } catch (error) {
    return failure(error, "load draft");
  }
}

/** Keeps the sheet as the draft (an empty sheet clears it). */
export async function saveBulkDraftAction(raw: unknown): Promise<QuickPayResult<{ count: number; savedAt: number }>> {
  try {
    const parsed = z.object({ rows: z.array(z.record(z.string(), z.unknown())).max(MAX_BULK_ROWS + 200) }).safeParse(raw);
    if (!parsed.success) return { ok: false, error: "That draft could not be read." };
    const { user, db } = await context();
    return { ok: true, ...(await saveBulkDraft(db, user.id, parsed.data.rows)) };
  } catch (error) {
    return failure(error, "save draft");
  }
}

export async function clearBulkDraftAction(): Promise<QuickPayResult> {
  try {
    const { user, db } = await context();
    await clearBulkDraft(db, user.id);
    return { ok: true };
  } catch (error) {
    return failure(error, "clear draft");
  }
}

// ───────────────────────── Balances ─────────────────────────

export async function getBalancesAction(): Promise<QuickPayResult<{ balances: BalancesData }>> {
  try {
    const { user, db } = await context();
    return { ok: true, balances: await getBalances(db, user.id) };
  } catch (error) {
    return failure(error, "load balances");
  }
}

export async function setOpeningBalanceAction(raw: unknown): Promise<QuickPayResult<{ balances: BalancesData }>> {
  try {
    const parsed = z.object({ accountId: id, amount: z.string().max(20), date: z.string().max(10).optional(), time: z.string().max(5).optional() }).safeParse(raw);
    if (!parsed.success) return { ok: false, error: "That balance could not be read." };
    const openingPaise = parseOpeningBalance(parsed.data.amount);
    if (openingPaise === null) return { ok: false, error: "Enter a valid amount, for example 2000 or -500.", fieldErrors: { amount: "Invalid amount" } };

    let openingAt: Date | null = null;
    if (parsed.data.date) {
      try {
        openingAt = istInstant(parsed.data.date, parsed.data.time || "00:00");
      } catch {
        return { ok: false, error: "Enter a valid date and time.", fieldErrors: { date: "Invalid date or time" } };
      }
      if (Number.isNaN(openingAt.getTime())) return { ok: false, error: "Enter a valid date and time." };
    }

    const { user, db } = await context();
    await setOpeningBalance(db, user.id, { accountId: parsed.data.accountId, openingPaise, openingAt });
    refresh();
    return { ok: true, balances: await getBalances(db, user.id) };
  } catch (error) {
    return failure(error, "set opening balance");
  }
}

// ───────────────────────── Import ─────────────────────────

const importSchema = z.object({
  rows: z
    .array(
      z.object({
        id: z.string().max(40),
        kind: z.enum(["DEBIT", "CREDIT", "SELF_TRANSFER"]),
        occurredAt: z.string().max(40),
        amountPaise: z.number(),
        reason: z.string().max(400),
        bank: z.string().max(120),
        toBank: z.string().max(120).nullable(),
      }),
    )
    .max(MAX_IMPORT_ROWS),
  bankMap: z.record(z.string().max(120), z.string().nullable()),
  includeSelfTransfers: z.boolean(),
});

export interface ImportResult {
  imported: number;
  duplicates: number;
  skipped: number;
  invalid: { id: string; reason: string; why: string }[];
}

/**
 * Saves the rows of a previewed statement as GPay transactions. The server makes the plan again from the rows and the
 * chosen banks, so it never relies on what the browser worked out. Payments already imported are skipped, not doubled.
 */
export async function importGpayAction(raw: unknown): Promise<QuickPayResult<{ result: ImportResult }>> {
  try {
    const parsed = importSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, error: "That import could not be read. Upload the file again." };
    const { rows, bankMap, includeSelfTransfers } = parsed.data;
    if (rows.length === 0) return { ok: false, error: "There is nothing to import." };
    for (const name of banksNeeded(rows as ImportRow[], includeSelfTransfers)) {
      if (!(name in bankMap)) return { ok: false, error: `Choose a bank for ${name}, or skip it.` };
    }

    const plan = planImport(rows as ImportRow[], { bankMap, includeSelfTransfers }, new Set());
    const { user, db } = await context();
    const saved = await importEntries(db, user.id, plan.entries);
    refresh();
    return {
      ok: true,
      result: {
        imported: saved.imported,
        duplicates: saved.duplicates + plan.counts.duplicate,
        skipped: plan.counts.skipped,
        invalid: plan.statuses.flatMap((s, i) => (s.state === "invalid" ? [{ id: rows[i]!.id, reason: rows[i]!.reason, why: s.why }] : [])),
      },
    };
  } catch (error) {
    return failure(error, "import");
  }
}

// ───────────────────────── Settings: labels, split, credits, keywords ─────────────────────────

/** Check-ins and the wind-down reminder follow the Less Scrolling settings as soon as they are saved. */
async function followScroll(db: Awaited<ReturnType<typeof context>>["db"], userId: string, section: SettingsSection, settings: QuickPaySettingsData) {
  if (section === "scroll") await syncScrollReminders(db, userId, settings.scroll);
}

/** Saves one section of the settings ("fields", "split" or "credits"). The server checks it again and returns what is saved. */
export async function saveSettingsAction(raw: unknown): Promise<QuickPayResult<{ settings: QuickPaySettingsData }>> {
  try {
    const parsed = z.object({ section: z.enum(SETTINGS_SECTIONS), value: z.unknown(), scope: z.enum(SETTINGS_SCOPES).optional() }).safeParse(raw);
    if (!parsed.success) return { ok: false, error: "Those settings could not be read." };
    const section = parsed.data.section as SettingsSection;
    const checked = SECTION_SCHEMAS[section].safeParse(parsed.data.value);
    if (!checked.success) return { ok: false, error: checked.error.issues[0]?.message ?? "Check the settings and try again." };
    const { user, db } = await context();
    const settings = await saveSettingsSection(db, user.id, section, checked.data, parsed.data.scope ?? "quick-entry");
    await followScroll(db, user.id, section, settings);
    refresh();
    // General (theme, logo, clock format, footer) and the category names of every page are read by the whole app.
    if (section === "general" || section in LIFE_SCHEMAS) revalidatePath("/", "layout");
    return { ok: true, settings };
  } catch (error) {
    return failure(error, "save settings");
  }
}

export async function resetSettingsAction(raw: unknown): Promise<QuickPayResult<{ settings: QuickPaySettingsData }>> {
  try {
    const parsed = z.object({ section: z.enum(SETTINGS_SECTIONS), scope: z.enum(SETTINGS_SCOPES).optional() }).safeParse(raw);
    if (!parsed.success) return { ok: false, error: "That section could not be found." };
    const { user, db } = await context();
    const settings = await resetSettingsSection(db, user.id, parsed.data.section, parsed.data.scope ?? "quick-entry");
    await followScroll(db, user.id, parsed.data.section, settings);
    refresh();
    if (parsed.data.section === "general" || parsed.data.section in LIFE_SCHEMAS) revalidatePath("/", "layout");
    return { ok: true, settings };
  } catch (error) {
    return failure(error, "reset settings");
  }
}

/** Sets the keywords of one category (replacing its list) and returns the refreshed category tree. */
export async function setKeywordsAction(raw: unknown): Promise<QuickPayResult<{ tree: CategoryTreeNode[] }>> {
  const parsed = z.object({ categoryId: id, keywords: z.array(z.string().max(80)).max(200), kind: categoryKind }).safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Those keywords could not be read." };
  return categoryTree((db, uid) => setCategoryKeywords(db, uid, { categoryId: parsed.data.categoryId, keywords: parsed.data.keywords }), "set keywords", parsed.data.kind);
}

// ───────────────────────── Settings: banks and categories ─────────────────────────

type BankTreeResult = QuickPayResult<{ tree: BankTreeNode[] }>;
type CategoryTreeResult = QuickPayResult<{ tree: CategoryTreeNode[] }>;

async function bankTree(run: (db: ReturnType<typeof getPrisma>, userId: string) => Promise<unknown>, label: string): Promise<BankTreeResult> {
  try {
    const { user, db } = await context();
    await run(db, user.id);
    refresh();
    return { ok: true, tree: await getBankTree(db, user.id) };
  } catch (error) {
    return failure(error, label);
  }
}

const categoryKind = z.enum(["DEBIT", "CREDIT"]).optional();

async function categoryTree(run: (db: ReturnType<typeof getPrisma>, userId: string) => Promise<unknown>, label: string, kind: "DEBIT" | "CREDIT" = "DEBIT"): Promise<CategoryTreeResult> {
  try {
    const { user, db } = await context();
    await run(db, user.id);
    refresh();
    return { ok: true, tree: await getCategoryTree(db, user.id, kind) };
  } catch (error) {
    return failure(error, label);
  }
}

/**
 * "Put this reason under a category": picks an existing category (or makes a new one) and makes the reason choose it from now on.
 * Returns the category so the form can select it straight away.
 */
export async function assignReasonAction(raw: unknown): Promise<QuickPayResult<{ categoryId: string }>> {
  try {
    const p = z.object({ reason: z.string().trim().min(1, "Type a reason first.").max(200), kind: z.enum(["DEBIT", "CREDIT"]), categoryId: id.nullable(), newCategory: z.string().trim().max(60).optional() }).safeParse(raw);
    if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "That could not be read." };
    const { user, db } = await context();
    let categoryId = p.data.categoryId;
    if (p.data.newCategory) categoryId = await addMainCategory(db, user.id, { name: p.data.newCategory, kind: p.data.kind });
    if (!categoryId) return { ok: false, error: "Choose a category or type a new one." };
    await assignReasonToCategory(db, user.id, { reason: p.data.reason, categoryId });
    refresh();
    return { ok: true, categoryId };
  } catch (error) {
    return failure(error, "assign reason");
  }
}

const bad = (message: string) => ({ ok: false as const, error: message });
const kinds = METHOD_KINDS.map((k) => k.value) as [string, ...string[]];

export async function addBankAction(raw: unknown): Promise<BankTreeResult> {
  const p = z.object({ name, kind: z.enum(kinds) }).safeParse(raw);
  if (!p.success) return bad(p.error.issues[0]?.message ?? "Enter a name.");
  return bankTree((db, uid) => addBank(db, uid, { name: p.data.name, kind: p.data.kind as MethodKind }), "add bank");
}
export async function addSubBankAction(raw: unknown): Promise<BankTreeResult> {
  const p = z.object({ mainId: id, name }).safeParse(raw);
  if (!p.success) return bad(p.error.issues[0]?.message ?? "Enter a name.");
  return bankTree((db, uid) => addSubBank(db, uid, p.data), "add account");
}
export async function renameBankAction(raw: unknown): Promise<BankTreeResult> {
  const p = z.object({ id, name }).safeParse(raw);
  if (!p.success) return bad(p.error.issues[0]?.message ?? "Enter a name.");
  return bankTree((db, uid) => renameBank(db, uid, p.data), "rename bank");
}
export async function removeBankAction(raw: unknown): Promise<BankTreeResult> {
  const p = z.object({ id }).safeParse(raw);
  if (!p.success) return bad("That bank could not be found.");
  return bankTree((db, uid) => removeBank(db, uid, p.data), "remove bank");
}

export async function addCategoryAction(raw: unknown): Promise<CategoryTreeResult> {
  const p = z.object({ name, kind: categoryKind }).safeParse(raw);
  if (!p.success) return bad(p.error.issues[0]?.message ?? "Enter a name.");
  return categoryTree((db, uid) => addMainCategory(db, uid, p.data), "add category", p.data.kind);
}
export async function addSubCategoryAction(raw: unknown): Promise<CategoryTreeResult> {
  const p = z.object({ mainId: id, name }).safeParse(raw);
  if (!p.success) return bad(p.error.issues[0]?.message ?? "Enter a name.");
  return categoryTree((db, uid) => addSubCategory(db, uid, p.data), "add sub-category");
}
export async function renameCategoryAction(raw: unknown): Promise<CategoryTreeResult> {
  const p = z.object({ id, name, kind: categoryKind }).safeParse(raw);
  if (!p.success) return bad(p.error.issues[0]?.message ?? "Enter a name.");
  return categoryTree((db, uid) => renameCategory(db, uid, { id: p.data.id, name: p.data.name }), "rename category", p.data.kind);
}
export async function removeCategoryAction(raw: unknown): Promise<CategoryTreeResult> {
  const p = z.object({ id, kind: categoryKind }).safeParse(raw);
  if (!p.success) return bad("That category could not be found.");
  return categoryTree((db, uid) => removeCategory(db, uid, { id: p.data.id }), "remove category", p.data.kind);
}

/** The action set the Quick Pay screens use. Passed in as props so the components can also run against stand-ins. */
export interface QuickPayActions {
  saveEntry: typeof saveEntryAction;
  deleteEntry: typeof deleteEntryAction;
  getEntry: typeof getEntryAction;
  getRecentCredits: typeof getRecentCreditsAction;
  getOptions: typeof getOptionsAction;
  /** Lets the Through list open the Self Transfer pop-up. */
  saveTransfer?: typeof saveTransferAction;
}

/** What the "add here" boxes in the entry form call, so a category or person can be added without leaving the page. */
export interface QuickAddActions {
  /** Lets the Reason box put a reason under a category (not every host of the form offers it). */
  assignReason?: typeof assignReasonAction;
  addCategory: typeof addCategoryAction;
  addPerson: typeof import("@/features/users/actions").addPersonAction;
}
