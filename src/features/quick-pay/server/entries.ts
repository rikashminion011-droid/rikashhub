import { randomUUID } from "node:crypto";
import { isOthersName, readOthers, withOthersDetail, writeOthers } from "@/lib/others";
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { ExpenseError } from "@/features/expenses/server/service";
import { getCreditPreferences, usageOf } from "@/features/credit-history/server/service";
import { recomputeBalances, sinceOpening } from "@/lib/db/balances";
import { paiseToDecimalString, parseAmountInput, parseISODate, toPaise } from "@/lib/finance";
import { balancesAfter, buildBalanceGroups, currentBalance, type AccountBalanceInput, type Movement, type TxBalance } from "../balances";
import { istDateOf, istInstant, rangeToInstants } from "../datetime";
import { resolveShares, type ResolvedShare, type ShareInput, type SplitKind } from "../shares";
import type { CreditSource } from "../settings-model";
import type { PlannedEntry } from "../import/plan";
import { linkBulkToPortals } from "@/features/credit-portal/server/service";
import { creditedByOf } from "@/features/debt/server/service";
import { platformOfEntry } from "@/features/shopping/server/service";
import { PAGE_SIZE, effectiveRange, type TxFilters } from "../filters";
import type { BalancesData, EntryDetails, RecentCredit, ShareDetail, TxRow, TxTotals } from "../types";
import { MAX_REASON_LENGTH, type EntryType, type ValidBulkRow, type ValidQuickPay } from "../validation";

/** Saving, reading, editing and deleting Quick Pay entries (single and bulk), and the bank balances. Every query is scoped to `userId`. */

const arrow = (main: string | null | undefined, name: string) => (main ? `${main} → ${name}` : name);

/** Debit = an expense out of the bank; Credit = income into the bank. */
function typeFields(type: EntryType, accountId: string) {
  return type === "DEBIT"
    ? { type: "EXPENSE" as const, accountId, toAccountId: null }
    : { type: "INCOME" as const, accountId: null, toAccountId: accountId };
}

const typeOf = (t: { type: string }): EntryType => (t.type === "INCOME" ? "CREDIT" : "DEBIT");
const paiseOf = (amount: { toString(): string }) => toPaise(amount.toString());

// ───────────────────────── Checking what an entry points at ─────────────────────────

async function resolveBanks(tx: Prisma.TransactionClient, userId: string, ids: readonly string[]): Promise<void> {
  const unique = [...new Set(ids)];
  const accounts = await tx.account.findMany({
    where: { id: { in: unique }, userId, deletedAt: null },
    include: { children: { where: { deletedAt: null }, select: { id: true } } },
  });
  if (accounts.length !== unique.length) throw new ExpenseError("A selected bank no longer exists. Pick another.", "NOT_FOUND");
  const withAccounts = accounts.find((a) => a.children.length > 0);
  if (withAccounts) throw new ExpenseError(`Choose one of the accounts under ${withAccounts.name}.`);
}

/** A Debit and a Credit share one list of categories: either kind of category can be used on either kind of entry. */
async function resolveCategories(tx: Prisma.TransactionClient, userId: string, ids: readonly (string | null)[], entryType: EntryType = "DEBIT"): Promise<void> {
  void entryType;
  const unique = [...new Set(ids.filter((id): id is string => id !== null))];
  if (unique.length === 0) return;
  const found = await tx.transactionCategory.count({ where: { id: { in: unique }, userId, deletedAt: null, type: { in: ["EXPENSE", "INCOME"] } } });
  if (found !== unique.length) throw new ExpenseError("A selected category no longer exists. Pick another.", "NOT_FOUND");
}

async function resolvePersons(tx: Prisma.TransactionClient, userId: string, ids: readonly (string | null)[]): Promise<void> {
  const unique = [...new Set(ids.filter((id): id is string => id !== null))];
  if (unique.length === 0) return;
  const found = await tx.expenseParty.count({ where: { id: { in: unique }, userId, deletedAt: null } });
  if (found !== unique.length) throw new ExpenseError("A selected person no longer exists. Pick another.", "NOT_FOUND");
}

// ───────────────────────── Splits and credit links ─────────────────────────

const SELF_KEY = "personal";

/** Your own share of a split is kept under the person "Personal" (the one every account starts with). */
async function selfPartyId(tx: Prisma.TransactionClient, userId: string): Promise<string> {
  const existing = await tx.expenseParty.findUnique({ where: { userId_nameKey: { userId, nameKey: SELF_KEY } } });
  if (existing) {
    if (existing.deletedAt) await tx.expenseParty.update({ where: { id: existing.id }, data: { deletedAt: null } });
    return existing.id;
  }
  return (await tx.expenseParty.create({ data: { userId, name: "Personal", nameKey: SELF_KEY } })).id;
}

interface SplitWrite {
  kind: SplitKind;
  shares: readonly ResolvedShare[];
}

/**
 * Replaces the split rows of a transaction. Each chosen person gets their share; whatever is left is your own share,
 * saved under "Personal", so the rows always add up to the amount (the database checks this too).
 */
async function writeSplits(tx: Prisma.TransactionClient, userId: string, transactionId: string, amountPaise: number, split: SplitWrite | null): Promise<void> {
  await tx.transactionSplit.deleteMany({ where: { transactionId, userId } });
  const shares = split ? split.shares.filter((s) => s.sharePaise > 0) : [];
  await tx.transaction.update({ where: { id: transactionId }, data: { isSplit: shares.length > 0, splitKind: shares.length > 0 ? split!.kind : null } });
  if (!split || shares.length === 0) return;

  const self = await selfPartyId(tx, userId);
  // A share given to "Personal" is simply part of your own share.
  const people = shares.filter((s) => s.partyId !== self);
  const given = people.reduce((sum, s) => sum + s.sharePaise, 0);
  if (given > amountPaise) throw new ExpenseError("The shares add up to more than the amount.");
  const rest = amountPaise - given;

  for (const share of people) {
    await tx.transactionSplit.create({ data: { userId, transactionId, partyId: share.partyId, amount: paiseToDecimalString(share.sharePaise), percentage: String(share.percent) } });
  }
  if (rest > 0) {
    const restPercent = Math.round((rest / amountPaise) * 100 * 10_000) / 10_000;
    await tx.transactionSplit.create({ data: { userId, transactionId, partyId: self, amount: paiseToDecimalString(rest), percentage: String(restPercent) } });
  }
}

/** Replaces the credits added to a debit. Only your own saved credit entries can be added. */
async function writeCreditLinks(tx: Prisma.TransactionClient, userId: string, debitId: string, creditIds: readonly string[]): Promise<void> {
  await tx.transactionCreditLink.deleteMany({ where: { debitId, userId } });
  if (creditIds.length === 0) return;
  const found = await tx.transaction.count({ where: { id: { in: [...creditIds] }, userId, quickPay: true, deletedAt: null, type: "INCOME" } });
  if (found !== creditIds.length) throw new ExpenseError("A credit you added no longer exists. Pick again.", "NOT_FOUND");
  await tx.transactionCreditLink.createMany({ data: creditIds.map((creditId) => ({ userId, debitId, creditId })) });
}

// ───────────────────────── Single entry ─────────────────────────

/**
 * Saves one entry with the exact moment it happened. `requestId` makes it idempotent: the same
 * form sent twice (double click, retry) returns the first entry.
 */
export async function createEntry(
  db: PrismaClient,
  userId: string,
  requestId: string,
  entry: ValidQuickPay,
  occurredAt: Date = new Date(),
): Promise<{ id: string; duplicate: boolean }> {
  const dedupeKey = `quick-pay:${requestId}`;
  try {
    return await db.$transaction(async (tx) => {
      const already = await tx.transaction.findUnique({ where: { userId_dedupeKey: { userId, dedupeKey } }, select: { id: true } });
      if (already) return { id: already.id, duplicate: true };

      await resolveBanks(tx, userId, [entry.accountId]);
      await resolveCategories(tx, userId, [entry.categoryId], entry.type);
      await resolvePersons(tx, userId, entry.shares.map((x) => x.partyId));

      const amount = paiseToDecimalString(entry.amountPaise);
      const created = await tx.transaction.create({
        data: {
          userId,
          ...typeFields(entry.type, entry.accountId),
          amount,
          date: parseISODate(istDateOf(occurredAt)),
          occurredAt,
          description: entry.reason || null,
          categoryId: entry.categoryId,
          notes: writeOthers(entry.others),
          isSplit: false,
          quickPay: true,
          dedupeKey,
        },
        select: { id: true },
      });
      await writeSplits(tx, userId, created.id, entry.amountPaise, entry.splitKind ? { kind: entry.splitKind, shares: entry.shares } : null);
      await writeCreditLinks(tx, userId, created.id, entry.type === "DEBIT" ? entry.creditIds : []);
      await recomputeBalances(tx, userId, [entry.accountId]);
      await tx.auditLog.create({
        data: { userId, action: "quickpay.create", entity: "transaction", entityId: created.id, after: { type: entry.type, amountPaise: entry.amountPaise, accountId: entry.accountId } },
      });
      return { id: created.id, duplicate: false };
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      const winner = await db.transaction.findUnique({ where: { userId_dedupeKey: { userId, dedupeKey } }, select: { id: true } });
      if (winner) return { id: winner.id, duplicate: true };
    }
    throw error;
  }
}

/** Changes a saved entry. Its date and time stay as they were unless `occurredAt` is given. Balances of the old and new bank are recalculated. */
export async function updateEntry(db: PrismaClient, userId: string, id: string, entry: ValidQuickPay, occurredAt?: Date): Promise<void> {
  await db.$transaction(async (tx) => {
    // A self transfer can be turned back into a Debit or Credit from the Edit pop-up, so it is found here too.
    const existing = await tx.transaction.findFirst({ where: { id, userId, quickPay: true, deletedAt: null } });
    if (!existing) throw new ExpenseError("That entry no longer exists.", "NOT_FOUND");

    await resolveBanks(tx, userId, [entry.accountId]);
    await resolveCategories(tx, userId, [entry.categoryId], entry.type);
    await resolvePersons(tx, userId, entry.shares.map((x) => x.partyId));

    const amount = paiseToDecimalString(entry.amountPaise);
    await tx.transaction.update({
      where: { id },
      data: {
        ...typeFields(entry.type, entry.accountId),
        amount,
        description: entry.reason || null,
        categoryId: entry.categoryId,
        notes: writeOthers(entry.others),
        ...(occurredAt ? { occurredAt, date: parseISODate(istDateOf(occurredAt)) } : {}),
      },
    });
    await writeSplits(tx, userId, id, entry.amountPaise, entry.splitKind ? { kind: entry.splitKind, shares: entry.shares } : null);
    await writeCreditLinks(tx, userId, id, entry.type === "DEBIT" ? entry.creditIds : []);

    // Every bank it touched before (both, when it was a self transfer) and the bank it uses now.
    await recomputeBalances(tx, userId, [existing.accountId, existing.toAccountId, entry.accountId].filter((x): x is string => x !== null));
    await tx.auditLog.create({ data: { userId, action: "quickpay.update", entity: "transaction", entityId: id, after: { type: entry.type, amountPaise: entry.amountPaise, accountId: entry.accountId } } });
  });
}

/**
 * Turns a saved entry into a self transfer, or changes a saved transfer: the money leaves `fromId` and arrives in `toId`.
 * A transfer is neither a Debit nor a Credit, so what only those have goes: category, splits, credits added, the shopping
 * record, the Credited By payment and the credit-portal Unbilled row. Every bank it touched before and after is recalculated.
 */
export async function updateTransfer(
  db: PrismaClient,
  userId: string,
  id: string,
  input: { fromId: string; toId: string; amountPaise: number; reason: string },
  occurredAt?: Date,
): Promise<void> {
  if (input.fromId === input.toId) throw new ExpenseError("Choose two different banks.");
  await db.$transaction(async (tx) => {
    const existing = await tx.transaction.findFirst({ where: { id, userId, quickPay: true, deletedAt: null } });
    if (!existing) throw new ExpenseError("That entry no longer exists.", "NOT_FOUND");

    await resolveBanks(tx, userId, [input.fromId, input.toId]);
    await tx.transactionSplit.deleteMany({ where: { transactionId: id, userId } });
    await tx.transactionCreditLink.deleteMany({ where: { userId, OR: [{ debitId: id }, { creditId: id }] } });
    await tx.transaction.update({
      where: { id },
      data: {
        type: "TRANSFER",
        accountId: input.fromId,
        toAccountId: input.toId,
        amount: paiseToDecimalString(input.amountPaise),
        description: input.reason || null,
        categoryId: null,
        notes: null,
        isSplit: false,
        splitKind: null,
        ...(occurredAt ? { occurredAt, date: parseISODate(istDateOf(occurredAt)) } : {}),
      },
    });
    const now = new Date();
    await tx.shoppingPurchase.updateMany({ where: { userId, transactionId: id, deletedAt: null }, data: { deletedAt: now } });
    await tx.splitPayment.updateMany({ where: { userId, transactionId: id, deletedAt: null }, data: { deletedAt: now } });
    await tx.creditPortalEntry.updateMany({ where: { userId, transactionId: id, deletedAt: null }, data: { deletedAt: now, reconciledStatementId: null } });

    await recomputeBalances(tx, userId, [existing.accountId, existing.toAccountId, input.fromId, input.toId].filter((x): x is string => x !== null));
    await tx.auditLog.create({
      data: { userId, action: "quickpay.update", entity: "transaction", entityId: id, after: { type: "TRANSFER", amountPaise: input.amountPaise, fromId: input.fromId, toId: input.toId } },
    });
  });
}

/**
 * Moves money from one bank to another as a single transaction: the first bank goes down and the second goes up by the same
 * amount, and it appears once in Transaction History. `requestId` makes a double click save it once.
 */
export async function createTransfer(
  db: PrismaClient,
  userId: string,
  requestId: string,
  input: { fromId: string; toId: string; amountPaise: number; reason: string },
  occurredAt: Date = new Date(),
): Promise<{ id: string; duplicate: boolean }> {
  const dedupeKey = `quick-transfer:${requestId}`;
  if (input.fromId === input.toId) throw new ExpenseError("Choose two different banks.");
  try {
    return await db.$transaction(async (tx) => {
      const already = await tx.transaction.findUnique({ where: { userId_dedupeKey: { userId, dedupeKey } }, select: { id: true } });
      if (already) return { id: already.id, duplicate: true };

      await resolveBanks(tx, userId, [input.fromId, input.toId]);
      const created = await tx.transaction.create({
        data: {
          userId,
          type: "TRANSFER",
          accountId: input.fromId,
          toAccountId: input.toId,
          amount: paiseToDecimalString(input.amountPaise),
          date: parseISODate(istDateOf(occurredAt)),
          occurredAt,
          description: input.reason || null,
          isSplit: false,
          quickPay: true,
          dedupeKey,
        },
        select: { id: true },
      });
      await recomputeBalances(tx, userId, [input.fromId, input.toId]);
      await tx.auditLog.create({
        data: { userId, action: "quickpay.transfer", entity: "transaction", entityId: created.id, after: { amountPaise: input.amountPaise, fromId: input.fromId, toId: input.toId } },
      });
      return { id: created.id, duplicate: false };
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      const winner = await db.transaction.findUnique({ where: { userId_dedupeKey: { userId, dedupeKey } }, select: { id: true } });
      if (winner) return { id: winner.id, duplicate: true };
    }
    throw error;
  }
}

/** Deletes an entry (kept in the database, hidden everywhere) and recalculates its bank. */
export async function deleteEntry(db: PrismaClient, userId: string, id: string): Promise<void> {
  await db.$transaction(async (tx) => {
    const existing = await tx.transaction.findFirst({ where: { id, userId, quickPay: true, deletedAt: null } });
    if (!existing) throw new ExpenseError("That entry no longer exists.", "NOT_FOUND");
    await tx.transaction.update({ where: { id }, data: { deletedAt: new Date() } });
    // The shopping record this entry made goes with it.
    await tx.shoppingPurchase.updateMany({ where: { userId, transactionId: id, deletedAt: null }, data: { deletedAt: new Date() } });
    // So do the payment a Credit recorded (Credited By) and the Unbilled row a credit-portal bank made.
    await tx.splitPayment.updateMany({ where: { userId, transactionId: id, deletedAt: null }, data: { deletedAt: new Date() } });
    await tx.creditPortalEntry.updateMany({ where: { userId, transactionId: id, deletedAt: null }, data: { deletedAt: new Date(), reconciledStatementId: null } });
    // A self transfer touches two banks; both are recalculated.
    const accountIds = [existing.accountId, existing.toAccountId].filter((x): x is string => x !== null);
    if (accountIds.length > 0) await recomputeBalances(tx, userId, accountIds);
    await tx.auditLog.create({ data: { userId, action: "quickpay.delete", entity: "transaction", entityId: id } });
  });
}

// ───────────────────────── Bulk ─────────────────────────

/**
 * Saves every row of a bulk sheet as its own entry under its own date and time, all or nothing.
 * `requestId` makes a repeated submission save nothing a second time.
 */
export async function createBulk(
  db: PrismaClient,
  userId: string,
  requestId: string,
  rows: readonly ValidBulkRow[],
): Promise<{ count: number; duplicate: boolean }> {
  const keyOf = (row: ValidBulkRow) => `quick-pay-bulk:${requestId}:${row.key}`;
  try {
    return await db.$transaction(
      async (tx) => {
        const existing = await tx.transaction.count({ where: { userId, dedupeKey: { in: rows.map(keyOf) } } });
        if (existing > 0) {
          // This sheet was already saved (a retry or a double click): its draft must not linger either.
          await tx.bulkDraft.deleteMany({ where: { userId } });
          return { count: existing, duplicate: true };
        }

        await resolveBanks(tx, userId, rows.flatMap((r) => [r.accountId, ...(r.transfer ? [r.transfer.toId] : [])]));
        await resolveCategories(tx, userId, rows.filter((r) => r.type === "DEBIT").map((r) => r.categoryId), "DEBIT");
        await resolveCategories(tx, userId, rows.filter((r) => r.type === "CREDIT").map((r) => r.categoryId), "CREDIT");
        await resolvePersons(tx, userId, rows.flatMap((r) => r.shares.map((s) => s.partyId)));

        const ids = rows.map(() => randomUUID());
        // Stamped in sheet order, so rows on the same date and time stay in the order they were typed.
        const stamp = Date.now();
        await tx.transaction.createMany({
          data: rows.map((row, i) => ({
            id: ids[i]!,
            userId,
            createdAt: new Date(stamp + i),
            // A self transfer row moves money from one bank to another and counts as one transaction.
            ...(row.transfer ? { type: "TRANSFER" as const, accountId: row.accountId, toAccountId: row.transfer.toId } : typeFields(row.type, row.accountId)),
            amount: paiseToDecimalString(row.amountPaise),
            date: parseISODate(istDateOf(row.occurredAt)),
            occurredAt: row.occurredAt,
            description: row.reason || null,
            categoryId: row.categoryId,
            notes: writeOthers(row.others),
            isSplit: row.shares.length > 0,
            splitKind: row.shares.length > 0 ? (row.splitKind === "DEBT" ? "DEBT" : "SPLIT") : null,
            quickPay: true,
            dedupeKey: keyOf(row),
          })),
        });
        // Each split row gives its people their shares, and what is left stays with you under "Personal".
        const withPeople = rows.map((row, i) => ({ row, id: ids[i]! })).filter((x) => x.row.shares.length > 0);
        if (withPeople.length > 0) {
          const self = await selfPartyId(tx, userId);
          const data: Prisma.TransactionSplitCreateManyInput[] = [];
          for (const { row, id } of withPeople) {
            const people = row.shares.filter((s) => s.sharePaise > 0 && s.partyId !== self);
            const given = people.reduce((sum, s) => sum + s.sharePaise, 0);
            if (given > row.amountPaise) throw new ExpenseError("The shares add up to more than the amount.");
            for (const s of people) data.push({ userId, transactionId: id, partyId: s.partyId, amount: paiseToDecimalString(s.sharePaise), percentage: String(s.percent) });
            const rest = row.amountPaise - given;
            if (rest > 0) data.push({ userId, transactionId: id, partyId: self, amount: paiseToDecimalString(rest), percentage: String(Math.round((rest / row.amountPaise) * 100 * 10_000) / 10_000) });
          }
          await tx.transactionSplit.createMany({ data });
        }
        // A Debit row with a credit attached from Credit History links to it, as in Quick Entry.
        for (const { row, id } of rows.map((row, i) => ({ row, id: ids[i]! }))) {
          if (row.type === "DEBIT" && !row.transfer && row.creditIds && row.creditIds.length > 0) await writeCreditLinks(tx, userId, id, row.creditIds);
        }
        // A Credit row "Credited By" a person is a payment by that person (Debt Management).
        const credited = rows.map((row, i) => ({ row, id: ids[i]! })).filter((x) => x.row.type === "CREDIT" && !x.row.transfer && x.row.creditedById);
        if (credited.length > 0) {
          const people = [...new Set(credited.map((x) => x.row.creditedById!))];
          const found = await tx.expenseParty.count({ where: { id: { in: people }, userId, deletedAt: null, nameKey: { not: "personal" } } });
          if (found !== people.length) throw new ExpenseError("A person who credited a row no longer exists. Choose again.", "NOT_FOUND");
          await tx.splitPayment.createMany({ data: credited.map(({ row, id }) => ({ userId, partyId: row.creditedById!, transactionId: id, amount: paiseToDecimalString(row.amountPaise), paidAt: row.occurredAt, note: row.reason || "Credit" })) });
        }
        // Rows on a bank that is a credit portal are listed in that portal's Unbilled Transactions.
        await linkBulkToPortals(tx, userId, rows.map((row, i) => ({ row, id: ids[i]! })).filter((x) => !x.row.transfer).map((x) => ({ transactionId: x.id, accountId: x.row.accountId, kind: x.row.type, occurredAt: x.row.occurredAt, reason: x.row.reason, amountPaise: x.row.amountPaise })));
        await recomputeBalances(tx, userId, rows.flatMap((r) => [r.accountId, ...(r.transfer ? [r.transfer.toId] : [])]));
        await tx.auditLog.create({ data: { userId, action: "quickpay.bulk", entity: "transaction", after: { rows: rows.length } } });
        // The rows are saved, so they are no longer a draft. Cleared in the same transaction: either both happen or neither,
        // and no timing in the browser can bring the saved rows back into the draft.
        await tx.bulkDraft.deleteMany({ where: { userId } });
        return { count: rows.length, duplicate: false };
      },
      { timeout: 60_000, maxWait: 15_000 },
    );
  } catch (error) {
    if (isUniqueViolation(error)) {
      const count = await db.transaction.count({ where: { userId, dedupeKey: { in: rows.map(keyOf) } } });
      if (count > 0) return { count, duplicate: true };
    }
    throw error;
  }
}

// ───────────────────────── Reading ─────────────────────────

/** One saved entry. A self transfer is only returned when `transfers` is set (the Edit pop-up can show one; Quick Entry cannot). */
export async function getEntry(db: PrismaClient, userId: string, id: string, { transfers = false }: { transfers?: boolean } = {}): Promise<EntryDetails | null> {
  const row = await db.transaction.findFirst({
    where: { id, userId, quickPay: true, deletedAt: null, ...(transfers ? {} : { type: { not: "TRANSFER" as const } }) },
    include: { splits: { include: { party: { select: { name: true, nameKey: true } } }, orderBy: { createdAt: "asc" } }, creditLinksAsDebit: { select: { creditId: true } } },
  });
  if (!row || !row.occurredAt) return null;
  if (row.type === "TRANSFER") {
    if (!row.accountId || !row.toAccountId) return null;
    return {
      id: row.id,
      type: "DEBIT",
      amountPaise: paiseOf(row.amount),
      reason: row.description ?? "",
      accountId: row.accountId,
      categoryId: null,
      splitKind: null,
      shares: [],
      creditIds: [],
      shoppingPlatformId: null,
      creditedById: null,
      saveToGoalId: null,
      transfer: { fromId: row.accountId, toId: row.toAccountId },
      occurredAt: row.occurredAt.toISOString(),
    };
  }
  const shares = sharesOf(row.splits, paiseOf(row.amount));
  return {
    id: row.id,
    type: typeOf(row),
    amountPaise: paiseOf(row.amount),
    reason: row.description ?? "",
    accountId: (row.accountId ?? row.toAccountId)!,
    categoryId: row.categoryId,
    splitKind: kindOf(row, shares),
    shares,
    creditIds: row.creditLinksAsDebit.map((l) => l.creditId),
    shoppingPlatformId: await platformOfEntry(db, userId, row.id),
    creditedById: await creditedByOf(db, userId, row.id),
    saveToGoalId: (await db.savingsGoalEntry.findFirst({ where: { userId, transactionId: row.id, kind: "ASSIGN", deletedAt: null, goal: { deletedAt: null } }, select: { goalId: true } }))?.goalId ?? null,
    others: readOthers(row.notes),
    occurredAt: row.occurredAt.toISOString(),
  };
}

/** Ids of saved entries, newest first: what the Previous / Next switch walks through. */
export async function listEntryIds(db: PrismaClient, userId: string, limit = 500): Promise<string[]> {
  const rows = await db.transaction.findMany({
    where: { userId, quickPay: true, deletedAt: null },
    orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }, { id: "desc" }],
    take: limit,
    select: { id: true },
  });
  return rows.map((r) => r.id);
}

/**
 * What the "Credits Added" panel offers, newest first. `source` is a setting:
 *  recent_credits (money in), recent_transactions (anything), credit_values (each different credit amount once),
 *  last_transaction (only the latest).
 */
export async function listCreditChoices(db: PrismaClient, userId: string, source: CreditSource = "recent_credits", size = 10): Promise<RecentCredit[]> {
  const creditsOnly = source === "recent_credits" || source === "credit_values";
  const rows = await db.transaction.findMany({
    where: { userId, quickPay: true, deletedAt: null, ...(creditsOnly ? { type: "INCOME" as const } : {}) },
    orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }, { id: "desc" }],
    take: source === "last_transaction" ? 1 : source === "credit_values" ? 400 : size,
  });
  let mapped: RecentCredit[] = rows.map((r) => ({ id: r.id, type: typeOf(r), amountPaise: paiseOf(r.amount), reason: r.description ?? r.details ?? "", occurredAt: (r.occurredAt ?? r.createdAt).toISOString() }));
  // Credit History: each credit shows what is left of it, and which one is the default and which the latest.
  const creditIds = mapped.filter((m) => m.type === "CREDIT").map((m) => m.id);
  if (creditIds.length > 0) {
    const [usage, prefs, latest] = await Promise.all([
      usageOf(db, userId, creditIds),
      getCreditPreferences(db, userId),
      db.transaction.findFirst({ where: { userId, quickPay: true, deletedAt: null, type: "INCOME" }, orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }, { id: "desc" }], select: { id: true } }),
    ]);
    mapped = mapped.map((m) => (m.type === "CREDIT" ? { ...m, remainingPaise: m.amountPaise - (usage.get(m.id)?.usedPaise ?? 0), isDefault: m.id === prefs.defaultCreditId, isLatest: m.id === latest?.id } : m));
  }
  if (source === "credit_values") {
    const seen = new Set<number>();
    mapped = mapped.filter((m) => (seen.has(m.amountPaise) ? false : (seen.add(m.amountPaise), true))).slice(0, size);
  }
  return mapped;
}

/** The latest credits, for older callers. */
export const listRecentCredits = (db: PrismaClient, userId: string, limit = 10) => listCreditChoices(db, userId, "recent_credits", limit);

// ───────────────────────── Transaction History ─────────────────────────

const includeForRows = {
  account: { select: { name: true, parent: { select: { name: true } } } },
  toAccount: { select: { name: true, parent: { select: { name: true } } } },
  category: { select: { name: true, parent: { select: { name: true } } } },
  splits: { include: { party: { select: { name: true, nameKey: true } } }, orderBy: { createdAt: "asc" as const } },
  creditLinksAsDebit: { select: { credit: { select: { amount: true } } } },
} satisfies Prisma.TransactionInclude;

/**
 * The people a transaction is shared with, with their shares. Your own "Personal" remainder is not one of them (unless it
 * is the only row there is, as on older entries).
 */
function sharesOf<T extends { partyId: string; amount: { toString(): string }; percentage: { toString(): string } | null; party: { name: string; nameKey: string } }>(
  splits: readonly T[],
  txAmountPaise: number,
): ShareDetail[] {
  const people = splits.filter((s) => s.party.nameKey !== SELF_KEY);
  return (people.length > 0 ? people : splits).map((s) => ({
    partyId: s.partyId,
    name: s.party.name,
    percent: splitPercentOf(s, txAmountPaise),
    sharePaise: paiseOf(s.amount),
  }));
}

const kindOf = (row: { splitKind: string | null }, shares: readonly unknown[]): SplitKind | null =>
  shares.length === 0 ? null : row.splitKind === "DEBT" ? "DEBT" : "SPLIT";

function splitPercentOf(split: { amount: { toString(): string }; percentage: { toString(): string } | null }, txAmountPaise: number): number {
  if (split.percentage !== null) return Number(split.percentage.toString());
  return txAmountPaise > 0 ? Math.round((paiseOf(split.amount) / txAmountPaise) * 100 * 10_000) / 10_000 : 0;
}

export function buildWhere(userId: string, filters: Pick<TxFilters, "month" | "from" | "to" | "q"> & Partial<Pick<TxFilters, "banks" | "categories" | "people" | "types">>, creditedIds: readonly string[] | null = null): Prisma.TransactionWhereInput {
  const { from, to } = effectiveRange(filters);
  const bounds = rangeToInstants(from, to);
  const where: Prisma.TransactionWhereInput = { userId, quickPay: true, deletedAt: null };
  if (bounds.gte || bounds.lt) where.occurredAt = bounds;

  const q = filters.q.trim();
  if (q) {
    const has = { contains: q, mode: "insensitive" as const };
    where.OR = [
      { description: has },
      { details: has },
      { account: { is: { OR: [{ name: has }, { parent: { is: { name: has } } }] } } },
      { toAccount: { is: { OR: [{ name: has }, { parent: { is: { name: has } } }] } } },
      { category: { is: { OR: [{ name: has }, { parent: { is: { name: has } } }] } } },
      { splits: { some: { party: { name: has } } } },
    ];
  }

  // Several choices at once: a transaction matches a filter when it fits any one of the choices in it.
  const and: Prisma.TransactionWhereInput[] = [];
  if (filters.banks?.length) and.push({ OR: [{ accountId: { in: filters.banks } }, { toAccountId: { in: filters.banks } }] });
  if (filters.categories?.length) and.push({ OR: [{ categoryId: { in: filters.categories } }, { category: { is: { parentId: { in: filters.categories } } } }] });
  if (filters.people?.length) and.push({ splits: { some: { partyId: { in: filters.people } } } });
  // "Credited by": only the transactions those people credited (found beforehand, see creditedIdsFor).
  if (creditedIds) and.push({ id: { in: [...creditedIds] } });
  if (filters.types?.length) {
    const kinds = filters.types.map((t) => (t === "DEBIT" ? "EXPENSE" : t === "CREDIT" ? "INCOME" : "TRANSFER")) as ("EXPENSE" | "INCOME" | "TRANSFER")[];
    and.push({ type: { in: kinds } });
  }
  if (and.length > 0) where.AND = and;
  return where;
}

type RowWithRelations = Prisma.TransactionGetPayload<{ include: typeof includeForRows }>;

function toRow(row: RowWithRelations): TxRow {
  const bankAccount = row.account ?? row.toAccount;
  const amountPaise = paiseOf(row.amount);
  const nameOf = (a: { name: string; parent: { name: string } | null } | null) => (a ? arrow(a.parent?.name, a.name) : "");
  const transfer = row.type === "TRANSFER" ? { from: nameOf(row.account), to: nameOf(row.toAccount), fromShort: row.account?.name ?? "", toShort: row.toAccount?.name ?? "" } : null;
  const shares = sharesOf(row.splits, amountPaise);
  // An Others category or bank shows what was typed beside it: "Others – Local Vegetable Shop".
  const others = readOthers(row.notes);
  const bankDetail = bankAccount && (isOthersName(bankAccount.name) || isOthersName(bankAccount.parent?.name)) ? others.bank : undefined;
  const categoryDetail = row.category && isOthersName(row.category.name) ? others.category : undefined;
  return {
    id: row.id,
    occurredAt: (row.occurredAt ?? row.createdAt).toISOString(),
    type: typeOf(row),
    amountPaise,
    reason: row.description ?? "",
    details: row.details ?? "",
    bank: transfer ? `${transfer.from} → ${transfer.to}` : bankAccount ? withOthersDetail(arrow(bankAccount.parent?.name, bankAccount.name), bankDetail) : "",
    bankName: transfer ? `${transfer.fromShort} → ${transfer.toShort}` : withOthersDetail(bankAccount?.name ?? "", bankDetail),
    transfer: transfer ? { from: transfer.from, to: transfer.to } : null,
    bankId: row.accountId ?? row.toAccountId ?? null,
    category: row.category ? withOthersDetail(arrow(row.category.parent?.name, row.category.name), categoryDetail) : "",
    categoryId: row.categoryId,
    splitKind: kindOf(row, shares),
    shares,
    linkedCreditsPaise: row.creditLinksAsDebit.reduce((sum, l) => sum + paiseOf(l.credit.amount), 0),
    creditedBy: "",
    creditedById: null,
    creditedByOther: typeOf(row) === "CREDIT" ? (others.creditedBy ?? "") : "",
  };
}

/** The ids of the transactions credited by any of the chosen people, or null when that filter is not used. */
async function creditedIdsFor(db: PrismaClient, userId: string, filters: Pick<TxFilters, "by">): Promise<string[] | null> {
  if (!filters.by?.length) return null;
  const rows = await db.splitPayment.findMany({ where: { userId, deletedAt: null, partyId: { in: filters.by }, transactionId: { not: null } }, select: { transactionId: true } });
  return rows.map((r) => r.transactionId!).filter(Boolean);
}

/** Puts who credited each Credit on its row. */
async function withCreditedBy(db: PrismaClient, userId: string, rows: TxRow[]): Promise<TxRow[]> {
  const credits = rows.filter((r) => r.type === "CREDIT" && !r.transfer).map((r) => r.id);
  if (credits.length === 0) return rows;
  const payments = await db.splitPayment.findMany({ where: { userId, deletedAt: null, transactionId: { in: credits } }, select: { transactionId: true, partyId: true, party: { select: { name: true } } } });
  const by = new Map(payments.map((p) => [p.transactionId!, p]));
  return rows.map((r) => {
    const p = by.get(r.id);
    return p ? { ...r, creditedBy: p.party.name, creditedById: p.partyId } : r;
  });
}

/** How many debits and credits match every filter except the kind chosen: the numbers on the Credits and Debits buttons. */
async function typeCountsFor(db: PrismaClient, userId: string, filters: TxFilters, creditedIds: string[] | null): Promise<{ debit: number; credit: number }> {
  const groups = await db.transaction.groupBy({ by: ["type"], where: buildWhere(userId, { ...filters, types: [] }, creditedIds), _count: { _all: true } });
  const n = (type: string) => groups.find((g) => g.type === type)?._count._all ?? 0;
  return { debit: n("EXPENSE"), credit: n("INCOME") };
}

async function totalsFor(db: PrismaClient, where: Prisma.TransactionWhereInput): Promise<TxTotals> {
  const groups = await db.transaction.groupBy({ by: ["type"], where, _sum: { amount: true }, _count: { _all: true } });
  const sum = (type: string) => {
    const g = groups.find((x) => x.type === type);
    return g?._sum.amount ? paiseOf(g._sum.amount) : 0;
  };
  return { debitPaise: sum("EXPENSE"), creditPaise: sum("INCOME"), count: groups.reduce((n, g) => n + g._count._all, 0) };
}

/**
 * The matching transactions in the chosen order: by date, or by the amount in the Debit or Credit column. Sorted by amount, the
 * transactions with nothing in that column come after the ones that have an amount, by date. A self transfer shows in Debit.
 */
async function findOrdered(db: PrismaClient, where: Prisma.TransactionWhereInput, filters: Pick<TxFilters, "order" | "sort">, skip: number, take: number): Promise<RowWithRelations[]> {
  const byDate: Prisma.TransactionOrderByWithRelationInput[] = filters.order === "asc" ? [{ occurredAt: "asc" }, { createdAt: "asc" }, { id: "asc" }] : [{ occurredAt: "desc" }, { createdAt: "desc" }, { id: "desc" }];
  if (!filters.sort) return db.transaction.findMany({ where, include: includeForRows, orderBy: byDate, skip, take });

  const [column, direction] = filters.sort.split("-") as ["debit" | "credit", "asc" | "desc"];
  const inColumn: Prisma.TransactionWhereInput = { type: { in: column === "debit" ? ["EXPENSE", "TRANSFER"] : ["INCOME"] } };
  const withAmount: Prisma.TransactionWhereInput = { AND: [where, inColumn] };
  const count = await db.transaction.count({ where: withAmount });
  const first = skip < count ? await db.transaction.findMany({ where: withAmount, include: includeForRows, orderBy: [{ amount: direction }, ...byDate], skip, take }) : [];
  if (first.length === take) return first;
  const rest = await db.transaction.findMany({ where: { AND: [where, { NOT: inColumn }] }, include: includeForRows, orderBy: byDate, skip: Math.max(0, skip - count), take: take - first.length });
  return [...first, ...rest];
}

/** One page of the filtered transactions (newest first unless another order is chosen) and the totals for the whole filtered set. */
export async function listTransactions(
  db: PrismaClient,
  userId: string,
  filters: TxFilters,
  options: { pageSize?: number } = {},
): Promise<{ rows: TxRow[]; totals: TxTotals; page: number; pageCount: number; typeCounts: { debit: number; credit: number } }> {
  const size = options.pageSize ?? filters.size ?? PAGE_SIZE;
  const creditedIds = await creditedIdsFor(db, userId, filters);
  const where = buildWhere(userId, filters, creditedIds);
  const totals = await totalsFor(db, where);
  const pageCount = Math.max(1, Math.ceil(totals.count / size));
  const page = Math.min(filters.page, pageCount);

  const rows = await findOrdered(db, where, filters, (page - 1) * size, size);
  const [withCredited, typeCounts] = await Promise.all([withCreditedBy(db, userId, rows.map(toRow)), typeCountsFor(db, userId, filters, creditedIds)]);
  return { rows: withCredited, totals, page, pageCount, typeCounts };
}

/** Every transaction matching the filters (for export), in the same order as the list. */
export async function listForExport(db: PrismaClient, userId: string, filters: TxFilters, limit = 20_000): Promise<{ rows: TxRow[]; totals: TxTotals; truncated: boolean }> {
  const where = buildWhere(userId, filters, await creditedIdsFor(db, userId, filters));
  const totals = await totalsFor(db, where);
  const rows = await findOrdered(db, where, filters, 0, limit);
  return { rows: await withCreditedBy(db, userId, rows.map(toRow)), totals, truncated: totals.count > rows.length };
}

// ───────────────────────── Balances ─────────────────────────

export async function getBalances(db: PrismaClient, userId: string): Promise<BalancesData> {
  const accounts = await db.account.findMany({ where: { userId, deletedAt: null }, orderBy: [{ createdAt: "asc" }, { name: "asc" }] });
  const creditOf = new Map<string, number>();
  const debitOf = new Map<string, number>();
  // Each account counts only the entries from its own opening date and time onwards.
  await Promise.all(
    accounts.map(async (a) => {
      const since = sinceOpening(a.openingAt);
      const [credit, debit] = await Promise.all([
        db.transaction.aggregate({ where: { userId, deletedAt: null, type: { in: ["INCOME", "TRANSFER"] }, toAccountId: a.id, ...since }, _sum: { amount: true } }),
        db.transaction.aggregate({ where: { userId, deletedAt: null, type: { in: ["EXPENSE", "TRANSFER"] }, accountId: a.id, ...since }, _sum: { amount: true } }),
      ]);
      creditOf.set(a.id, credit._sum.amount ? paiseOf(credit._sum.amount) : 0);
      debitOf.set(a.id, debit._sum.amount ? paiseOf(debit._sum.amount) : 0);
    }),
  );

  const inputs: AccountBalanceInput[] = accounts.map((a) => ({
    id: a.id,
    name: a.name,
    kind: a.kind === "CREDIT_LINE" ? "CREDIT_LINE" : "ASSET",
    parentId: a.parentId,
    openingPaise: paiseOf(a.openingBalance),
    openingAt: a.openingAt ? a.openingAt.toISOString() : null,
    creditsPaise: creditOf.get(a.id) ?? 0,
    debitsPaise: debitOf.get(a.id) ?? 0,
  }));
  const groups = buildBalanceGroups(inputs);
  return { groups, totalCurrentPaise: groups.reduce((s, g) => s + g.total.currentPaise, 0) };
}

/**
 * The overall and bank balance right after each of these transactions, by transaction id. Every entry that moved money counts, from
 * any module, with the same rules as getBalances (entries up to an account's opening moment are already in its opening balance).
 */
export async function getTxBalances(db: PrismaClient, userId: string, ids: readonly string[]): Promise<Record<string, TxBalance>> {
  if (ids.length === 0) return {};
  const [accounts, rows] = await Promise.all([
    db.account.findMany({ where: { userId }, select: { id: true, kind: true, openingBalance: true, openingAt: true, deletedAt: true } }),
    db.transaction.findMany({
      where: { userId, deletedAt: null, type: { in: ["INCOME", "EXPENSE", "TRANSFER"] }, OR: [{ accountId: { not: null } }, { toAccountId: { not: null } }] },
      select: { id: true, type: true, accountId: true, toAccountId: true, amount: true, occurredAt: true, date: true, createdAt: true },
    }),
  ]);
  const moves = rows.map((r) => ({
    id: r.id,
    fromId: r.type === "INCOME" ? null : r.accountId,
    toId: r.type === "EXPENSE" ? null : r.toAccountId,
    amountPaise: paiseOf(r.amount),
    occurredAt: r.occurredAt,
    day: r.date.toISOString().slice(0, 10),
    // An entry without a time is placed at the start of its day.
    at: (r.occurredAt ?? istInstant(r.date.toISOString().slice(0, 10), "00:00")).getTime(),
    createdAt: r.createdAt.getTime(),
  }));
  // The order of Transaction History, newest first.
  moves.sort((a, b) => b.at - a.at || b.createdAt - a.createdAt || (a.id < b.id ? 1 : -1));

  const current = accounts.map((a) => {
    const openingDay = a.openingAt ? istDateOf(a.openingAt) : "";
    let creditsPaise = 0;
    let debitsPaise = 0;
    for (const m of moves) {
      if (m.fromId !== a.id && m.toId !== a.id) continue;
      // The same rule as sinceOpening.
      if (a.openingAt && !(m.occurredAt ? m.occurredAt > a.openingAt : m.day > openingDay)) continue;
      if (m.toId === a.id) creditsPaise += m.amountPaise;
      if (m.fromId === a.id) debitsPaise += m.amountPaise;
    }
    const kind = a.kind === "CREDIT_LINE" ? ("CREDIT_LINE" as const) : ("ASSET" as const);
    return { id: a.id, kind, counted: a.deletedAt === null, currentPaise: currentBalance({ openingPaise: paiseOf(a.openingBalance), creditsPaise, debitsPaise, kind }) };
  });
  const after = balancesAfter(current, moves satisfies Movement[]);
  return Object.fromEntries(ids.flatMap((id) => (after.has(id) ? [[id, after.get(id)!]] : [])));
}

/** Sets an account's opening balance (it may be negative) and recalculates its current balance. */
export async function setOpeningBalance(db: PrismaClient, userId: string, input: { accountId: string; openingPaise: number; openingAt?: Date | null }): Promise<void> {
  await db.$transaction(async (tx) => {
    const updated = await tx.account.updateMany({
      where: { id: input.accountId, userId, deletedAt: null },
      data: { openingBalance: paiseToDecimalString(input.openingPaise), openingAt: input.openingAt ?? null },
    });
    if (updated.count !== 1) throw new ExpenseError("That bank no longer exists.", "NOT_FOUND");
    await recomputeBalances(tx, userId, [input.accountId]);
    await tx.auditLog.create({ data: { userId, action: "quickpay.opening-balance", entity: "account", entityId: input.accountId, after: { openingPaise: input.openingPaise, openingAt: input.openingAt?.toISOString() ?? null } } });
  });
}

// ───────────────────────── Import ─────────────────────────

/**
 * Saves entries made from an imported statement. Each entry carries a unique key built from the payment's UPI
 * Transaction ID, so importing the same statement (or an overlapping one) again adds only what is new.
 * Everything is saved in one database transaction and the affected bank balances are recalculated from the records.
 */
export async function importEntries(db: PrismaClient, userId: string, entries: readonly PlannedEntry[]): Promise<{ imported: number; duplicates: number }> {
  if (entries.length === 0) return { imported: 0, duplicates: 0 };
  return db.$transaction(
    async (tx) => {
      await resolveBanks(tx, userId, entries.map((e) => e.accountId));

      const existing = new Set<string>();
      const keys = entries.map((e) => e.key);
      for (let i = 0; i < keys.length; i += 1000) {
        const found = await tx.transaction.findMany({ where: { userId, dedupeKey: { in: keys.slice(i, i + 1000) } }, select: { dedupeKey: true } });
        for (const f of found) if (f.dedupeKey) existing.add(f.dedupeKey);
      }
      const fresh = entries.filter((e) => !existing.has(e.key));
      if (fresh.length === 0) return { imported: 0, duplicates: entries.length };

      for (let i = 0; i < fresh.length; i += 500) {
        await tx.transaction.createMany({
          data: fresh.slice(i, i + 500).map((e) => ({
            userId,
            ...typeFields(e.type, e.accountId),
            amount: paiseToDecimalString(e.amountPaise),
            date: parseISODate(istDateOf(e.occurredAt)),
            occurredAt: e.occurredAt,
            description: null,
            details: e.details || null,
            categoryId: null,
            isSplit: false,
            quickPay: true,
            dedupeKey: e.key,
          })),
          // If the same statement is imported twice at the same moment, the database's unique key keeps one copy.
          skipDuplicates: true,
        });
      }
      await recomputeBalances(tx, userId, fresh.map((e) => e.accountId));
      await tx.auditLog.create({ data: { userId, action: "quickpay.import", entity: "transaction", after: { rows: fresh.length, duplicates: entries.length - fresh.length } } });
      return { imported: fresh.length, duplicates: entries.length - fresh.length };
    },
    { timeout: 120_000, maxWait: 15_000 },
  );
}

/** Which of these import keys are already saved, so the preview can say "already imported". */
export async function findImportedKeys(db: PrismaClient, userId: string, keys: readonly string[]): Promise<string[]> {
  const out: string[] = [];
  for (let i = 0; i < keys.length; i += 1000) {
    const found = await db.transaction.findMany({ where: { userId, dedupeKey: { in: keys.slice(i, i + 1000) } }, select: { dedupeKey: true } });
    for (const f of found) if (f.dedupeKey) out.push(f.dedupeKey);
  }
  return out;
}

// ───────────────────────── Editing one field in place ─────────────────────────

export interface EntryPatch {
  /** The Reason (an empty string clears it). */
  reason?: string;
  categoryId?: string | null;
  /** The people and their shares (as a Split or a Debt), or null to remove the sharing. */
  split?: { kind: SplitKind; shares: readonly ShareInput[] } | null;
}

/**
 * Changes some fields of a saved entry without touching the rest: the Reason, the category, or the split. Used by the
 * table's inline editing. Returns the entry as the table shows it.
 */
export async function patchEntry(db: PrismaClient, userId: string, id: string, patch: EntryPatch): Promise<TxRow> {
  await db.$transaction(async (tx) => {
    const existing = await tx.transaction.findFirst({ where: { id, userId, quickPay: true, deletedAt: null, type: { not: "TRANSFER" } } });
    if (!existing) throw new ExpenseError("That entry no longer exists.", "NOT_FOUND");

    const data: Prisma.TransactionUpdateInput = {};
    if (patch.reason !== undefined) {
      const reason = patch.reason.trim().replace(/[ \t]+/g, " ");
      if (reason.length > MAX_REASON_LENGTH) throw new ExpenseError(`Reason can be at most ${MAX_REASON_LENGTH} characters.`);
      data.description = reason || null;
    }
    if (patch.categoryId !== undefined) {
      await resolveCategories(tx, userId, [patch.categoryId], existing.type === "INCOME" ? "CREDIT" : "DEBIT");
      data.category = patch.categoryId ? { connect: { id: patch.categoryId } } : { disconnect: true };
    }
    if (Object.keys(data).length > 0) await tx.transaction.update({ where: { id }, data });

    if (patch.split !== undefined) {
      if (patch.split === null) await writeSplits(tx, userId, id, paiseOf(existing.amount), null);
      else {
        await resolvePersons(tx, userId, patch.split.shares.map((x) => x.partyId));
        const amountPaise = paiseOf(existing.amount);
        const resolved = resolveShares(amountPaise, patch.split.shares, parseAmountInput);
        if (!resolved.ok) throw new ExpenseError(resolved.error);
        if (patch.split.kind === "DEBT" && existing.type !== "EXPENSE") throw new ExpenseError("A Debt can only be added to a Debit.");
        await writeSplits(tx, userId, id, amountPaise, { kind: patch.split.kind, shares: resolved.shares });
      }
    }
    await tx.auditLog.create({ data: { userId, action: "quickpay.patch", entity: "transaction", entityId: id, after: { fields: Object.keys(patch) } } });
  });

  const row = await db.transaction.findFirst({ where: { id, userId }, include: includeForRows });
  if (!row) throw new ExpenseError("That entry no longer exists.", "NOT_FOUND");
  return toRow(row);
}

/** Debit and credit totals for one day (India time), for the Today's Summary calendar. */
export async function getDayTotals(db: PrismaClient, userId: string, date: string): Promise<TxTotals> {
  const where = buildWhere(userId, { month: null, from: date, to: date, q: "" });
  return totalsFor(db, where);
}

/** Debit and credit totals between two days (India time, inclusive), for the header above the tabs. */
export async function getPeriodTotals(db: PrismaClient, userId: string, from: string, to: string): Promise<TxTotals> {
  const [a, b] = from <= to ? [from, to] : [to, from];
  return totalsFor(db, buildWhere(userId, { month: null, from: a, to: b, q: "" }));
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}
