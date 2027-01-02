import type { PrismaClient } from "@/generated/prisma/client";
import { ExpenseError } from "@/features/expenses/server/service";
import { hdfcCycle } from "@/features/credit-portal/model";
import { hdfcStatementShares } from "@/features/credit-portal/server/service";
import { getDebtSummary, listDebtItems } from "@/features/debt/server/service";
import type { DebtItem } from "@/features/debt/types";

import { buildGrid } from "@/features/food/grid";
import { listShoppingForRecipient, type RecipientPurchase } from "@/features/shopping/server/service";
import { listFoodEntriesRange } from "@/features/food/server/service";
import { getBalances } from "@/features/quick-pay/server/entries";
import { paiseToDecimalString, toPaise } from "@/lib/finance";
import { MAX_EXPENSE_ROWS, computeBalances, dayInMonth, inPeriod, monthsOfRange, type DueBox } from "../model";

/**
 * Monthly Due: the month's typed expenses (Room Rent and others), My Due (everything that is yours), the Debt Amount, the
 * Balance Amount (every account) and the balance once the dues are settled. Every figure is worked out from the records of the other pages, so it moves when
 * they do. Reads are scoped to `userId`.
 */

const paiseOf = (d: { toString(): string }) => toPaise(d.toString());
const MAX_PAISE = 99_999_999_99;

/** "My Monthly Expenses / My Debt" (OTHER) and "My Monthly Bills" (BILL): two lists with the same features. */
export type ExpenseKind = "OTHER" | "BILL";

export interface ExpenseRow {
  id: string;
  name: string;
  amountPaise: number;
  /** The month it belongs to ("2026-11"). It shows only when the date filter covers that month. */
  month: string;
  /** The day of that month when an exact date was chosen. It then counts on that date. */
  day: number | null;
}

// ───────────────────────── Who is "me" ─────────────────────────

/**
 * The recipient who is "me": the one named like your profile (your full name, or else its first name). With no such recipient, the
 * one chosen before the profile name was used, then the one named Rikash.
 */
export async function getPersonalPartyId(db: PrismaClient, userId: string): Promise<string | null> {
  const [profile, setting] = await Promise.all([db.userProfile.findUnique({ where: { userId }, select: { fullName: true } }), db.monthlyDueSetting.findUnique({ where: { userId }, select: { personalPartyId: true } })]);
  const full = (profile?.fullName ?? "").trim().replace(/\s+/g, " ").toLowerCase();
  const names = [...new Set([full, full.split(" ")[0]!, "rikash"])].filter((n) => n !== "" && n !== "personal");
  const chosen = setting?.personalPartyId ?? null;
  const people = await db.expenseParty.findMany({ where: { userId, deletedAt: null, OR: [{ nameKey: { in: names } }, ...(chosen ? [{ id: chosen }] : [])] }, select: { id: true, nameKey: true } });
  const named = (n: string) => people.find((p) => p.nameKey === n)?.id;
  return (full ? (named(full) ?? named(full.split(" ")[0]!)) : undefined) ?? people.find((p) => p.id === chosen)?.id ?? named("rikash") ?? null;
}

export async function setPersonalParty(db: PrismaClient, userId: string, partyId: string | null): Promise<void> {
  if (partyId) {
    const party = await db.expenseParty.findFirst({ where: { id: partyId, userId, deletedAt: null }, select: { id: true } });
    if (!party) throw new ExpenseError("That person no longer exists.", "NOT_FOUND");
  }
  await db.monthlyDueSetting.upsert({ where: { userId }, create: { userId, personalPartyId: partyId }, update: { personalPartyId: partyId } });
}

// ───────────────────────── Recipients chosen in Debt Management

/** The recipients chosen in Debt Management (its default view, and the ones counted in Monthly Due). Empty means everyone. */
export async function getDebtRecipients(db: PrismaClient, userId: string): Promise<string[]> {
  const row = await db.monthlyDueSetting.findUnique({ where: { userId } });
  if (!row || row.debtPartyIds.length === 0) return [];
  // A person removed since is dropped from the choice.
  const alive = await db.expenseParty.findMany({ where: { userId, id: { in: row.debtPartyIds }, deletedAt: null }, select: { id: true } });
  const keep = new Set(alive.map((p) => p.id));
  return row.debtPartyIds.filter((id) => keep.has(id));
}

export async function setDebtRecipients(db: PrismaClient, userId: string, partyIds: readonly string[]): Promise<void> {
  const ids = [...new Set(partyIds)];
  if (ids.length > 0) {
    const found = await db.expenseParty.count({ where: { userId, id: { in: ids }, deletedAt: null } });
    if (found !== ids.length) throw new ExpenseError("A chosen person no longer exists. Pick again.", "NOT_FOUND");
  }
  await db.monthlyDueSetting.upsert({ where: { userId }, create: { userId, debtPartyIds: ids }, update: { debtPartyIds: ids } });
}

// ───────────────────────── My Monthly Expenses and My Monthly Bills ─────────────────────────

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** The rows of one list that belong to these months, oldest month first. A row with another month is not part of the period. */
export async function listMonthlyItems(db: PrismaClient, userId: string, kind: ExpenseKind, months: readonly string[]): Promise<ExpenseRow[]> {
  if (months.length === 0) return [];
  const rows = await db.monthlyExpense.findMany({ where: { userId, kind, month: { in: [...months] }, deletedAt: null }, orderBy: [{ month: "asc" }, { position: "asc" }, { createdAt: "asc" }] });
  return rows.map((r) => ({ id: r.id, name: r.name, amountPaise: paiseOf(r.amount), month: r.month, day: r.day }));
}

/**
 * Replaces the rows of one list that sit in these months (the period on screen) with the rows given. Each row names its own month.
 * Blank rows are ignored. Rows of other months are left alone.
 */
export async function saveMonthlyItems(
  db: PrismaClient,
  userId: string,
  kind: ExpenseKind,
  scopeMonths: readonly string[],
  rows: readonly { name: string; amountPaise: number; month: string; day?: number | null }[],
): Promise<ExpenseRow[]> {
  const clean = rows
    .map((r) => ({ name: r.name.trim().replace(/\s+/g, " "), amountPaise: r.amountPaise, month: r.month, day: r.day ?? null }))
    .filter((r) => r.name !== "" || r.amountPaise !== 0);
  if (clean.length > MAX_EXPENSE_ROWS) throw new ExpenseError(`At most ${MAX_EXPENSE_ROWS} rows.`);
  for (const r of clean) {
    if (!r.name) throw new ExpenseError("Give every row a name.");
    if (r.name.length > 60) throw new ExpenseError("Use at most 60 characters in a name.");
    if (!Number.isSafeInteger(r.amountPaise) || r.amountPaise < 0 || r.amountPaise > MAX_PAISE) throw new ExpenseError(`Enter an amount of zero or more for ${r.name}.`);
    if (!MONTH.test(r.month)) throw new ExpenseError(`Choose the month for ${r.name}.`);
    if (r.day !== null && !dayInMonth(r.month, r.day)) throw new ExpenseError(`Choose a real date for ${r.name}.`);
  }
  const scope = scopeMonths.filter((m) => MONTH.test(m));
  await db.$transaction(async (tx) => {
    if (scope.length > 0) await tx.monthlyExpense.updateMany({ where: { userId, kind, month: { in: scope }, deletedAt: null }, data: { deletedAt: new Date() } });
    if (clean.length > 0) await tx.monthlyExpense.createMany({ data: clean.map((r, position) => ({ userId, kind, month: r.month, day: r.day, name: r.name, amount: paiseToDecimalString(r.amountPaise), position })) });
  });
  return listMonthlyItems(db, userId, kind, scope);
}

// ───────────────────────── Update Balance

export interface BalanceRow {
  id: string;
  name: string;
  /** The main file it sits under (GPay, Cash). */
  main: string;
  amountPaise: number;
}

/** The six lines of Update Balance, in this order. */
export const UPDATE_BALANCE_LINES = ["Canara", "IDFC", "HDFC", "TMB", "DBS", "Cash"] as const;

/** Every account of your own with its balance, by name within its bank. */
async function heldBalances(db: PrismaClient, userId: string): Promise<BalanceRow[]> {
  const [data, accounts] = await Promise.all([getBalances(db, userId), db.account.findMany({ where: { userId, deletedAt: null, kind: "ASSET" }, select: { id: true } })]);
  const held = new Set(accounts.map((a) => a.id));
  const rows: BalanceRow[] = [];
  for (const g of data.groups) {
    for (const l of [...g.accounts, ...(g.direct ? [g.direct] : [])]) {
      if (held.has(l.id)) rows.push({ id: l.id, name: l.name, main: g.name, amountPaise: l.currentPaise });
    }
  }
  return rows;
}

/** These accounts in this order; ones that no longer exist are left out. */
export async function getChosenBalances(db: PrismaClient, userId: string, accountIds: readonly string[]): Promise<{ rows: BalanceRow[]; totalPaise: number }> {
  const held = await heldBalances(db, userId);
  const chosen = accountIds.flatMap((id) => held.find((r) => r.id === id) ?? []);
  // Two accounts may share a name ("HDFC" under GPay and PhonePe): those say their bank too.
  const rows = chosen.map((r) => ({ ...r, name: chosen.some((x) => x.id !== r.id && x.name === r.name) ? `${r.main} ${r.name}` : r.name }));
  return { rows, totalPaise: rows.reduce((s, r) => s + r.amountPaise, 0) };
}

/** The money you hold now: Canara, IDFC, HDFC, TMB, DBS and Cash, one line each (credit lines such as Slice are not money you hold). */
export async function getUpdateBalances(db: PrismaClient, userId: string): Promise<{ rows: BalanceRow[]; totalPaise: number }> {
  const rows = await heldBalances(db, userId);
  const six: BalanceRow[] = [];
  for (const key of UPDATE_BALANCE_LINES) {
    const k = key.toLowerCase();
    const hit = rows.find((r) => r.name.toLowerCase() === k) ?? rows.find((r) => r.name.toLowerCase().includes(k) || r.main.toLowerCase() === k);
    if (hit && !six.includes(hit)) six.push({ ...hit, name: key });
  }
  return { rows: six, totalPaise: six.reduce((s, r) => s + r.amountPaise, 0) };
}

// ───────────────────────── The overview

export interface DueItem {
  id: string;
  occurredAt: string;
  reason: string;
  category: string;
  related: string;
  amountPaise: number;
  href: string | null;
}

/** One purchase in My Due: its name on the Shopping Records page ("DMart 2"), your part of it, and what was bought. */
export interface DuePurchase {
  id: string;
  name: string;
  occurredAt: string;
  reason: string;
  /** Your part of the whole purchase. */
  amountPaise: number;
  items: RecipientPurchase["items"];
  href: string;
}

/** One transaction of a recipient. A payment takes away from what they owe, so its amount is minus. */
export type DueDebtItem = Pick<DebtItem, "id" | "source" | "occurredAt" | "reason" | "related" | "purchase" | "amountPaise" | "href">;

export interface DueOverview {
  personalPartyId: string | null;
  /** Food for the period, with each day. */
  food: { totalPaise: number; days: { date: string; totalPaise: number }[] };
  /** The personal recipient's lines on the HDFC statement (HDFC's 15th to 15th cycle), shared evenly (or as typed by hand) when a line has several people. */
  hdfc: { totalPaise: number; range: { from: string; to: string }; items: DueItem[] };
  /** The personal recipient's part of every shopping purchase. */
  shopping: { totalPaise: number; items: DuePurchase[] };
  /** My Monthly Expenses / My Debt: the rows whose month the period covers. */
  expenses: { totalPaise: number; rows: ExpenseRow[] };
  /** My Monthly Bills: the rows whose month the period covers. */
  bills: { totalPaise: number; rows: ExpenseRow[] };
  /** Food + HDFC statement + Shopping Records + My Monthly Expenses. */
  myDuePaise: number;
  /** The recipients chosen in Debt Management (everyone when none were chosen): the total value, what was paid and what remains. */
  debt: { totalPaise: number; paidPaise: number; remainingPaise: number; people: { partyId: string; name: string; totalDebtPaise: number; paidPaise: number; remainingPaise: number; items: DueDebtItem[] }[]; chosen: string[] };
  /** What the chosen recipients still owe (their remaining amount). */
  debtAmountPaise: number;
  /** The Balance Amount: what the banks and Cash hold together, as in Update Balance (the bank button at the top). */
  updateBalance: { rows: BalanceRow[]; totalPaise: number };
  /** Debt Amount - My Monthly Bills - My Due. */
  myBalancePaise: number;
  /** The Balance Amount once the dues are settled. */
  newBalancePaise: number;
}

/** `hdfcRange` is the Credit Portal > HDFC > Statement date; it is used only for the HDFC statement lines, and the general `range` for everything else, unless a box has its own dates. A box set to All time takes every HDFC statement line too, so it agrees with All time in Debt Management. */
export async function getDueOverview(db: PrismaClient, userId: string, range: { from: string; to: string }, hdfcPeriod?: { from: string; to: string }, own: Partial<Record<DueBox, { from: string; to: string; all?: boolean; own?: boolean }>> = {}): Promise<DueOverview> {
  const personalPartyId = await getPersonalPartyId(db, userId);
  const mine = own.myDue ?? range;
  const billsRange = own.bills ?? range;
  const debtRange = own.debt ?? range;
  const pageHdfc = hdfcPeriod ?? hdfcCycle(range.to);
  const hdfcOfBox = (box: "myDue" | "debt") => {
    const b = own[box];
    return b?.own && b.all ? { from: b.from, to: b.to } : pageHdfc;
  };
  const hdfcRange = hdfcOfBox("myDue");
  const chosen = await getDebtRecipients(db, userId);
  const debtQuery = { from: debtRange.from, to: debtRange.to, hdfc: hdfcOfBox("debt"), excludePartyIds: personalPartyId ? [personalPartyId] : [] };

  const [foodData, debtSummary, updateBalance, otherRows, billRows, hdfcShares, purchases, debtItems] = await Promise.all([
    listFoodEntriesRange(db, userId, mine.from, mine.to),
    getDebtSummary(db, userId, debtQuery),
    getUpdateBalances(db, userId),
    listMonthlyItems(db, userId, "OTHER", monthsOfRange(mine.from, mine.to)).then((rows) => rows.filter((r) => inPeriod(r, mine))),
    listMonthlyItems(db, userId, "BILL", monthsOfRange(billsRange.from, billsRange.to)).then((rows) => rows.filter((r) => inPeriod(r, billsRange))),
    personalPartyId ? hdfcStatementShares(db, userId, personalPartyId, hdfcRange) : Promise.resolve([]),
    personalPartyId ? listShoppingForRecipient(db, userId, personalPartyId, { from: mine.from, to: mine.to }) : Promise.resolve([]),
    listDebtItems(db, userId, debtQuery),
  ]);

  const days = buildGrid(foodData.rows, "desc").map((d) => ({ date: d.date, totalPaise: d.totalPaise }));
  // Newest first, like every list.
  const hdfcItems: DueItem[] = hdfcShares.map((s) => ({ id: `hdfc:${s.id}`, occurredAt: s.occurredAt, reason: s.reason, category: s.category, related: `${s.portal} · Statement`, amountPaise: s.amountPaise, href: `/credit-cards?portal=${s.portalId}&tab=statement` })).reverse();
  const shopItems: DuePurchase[] = purchases.map((p) => ({ id: `shop:${p.id}`, name: `${p.platformName} ${p.number}`, occurredAt: p.occurredAt, reason: p.reason, amountPaise: p.paise, items: p.items, href: `/shopping/${p.id}` }));
  const sum = (list: { amountPaise: number }[]) => list.reduce((t, i) => t + i.amountPaise, 0);
  const expenseTotal = otherRows.reduce((t, r) => t + r.amountPaise, 0);
  const billsTotal = billRows.reduce((t, r) => t + r.amountPaise, 0);
  const myDuePaise = foodData.totalPaise + sum(hdfcItems) + sum(shopItems) + expenseTotal;

  // Only the recipients chosen in Debt Management count (everyone when none were chosen).
  const rows = chosen.length > 0 ? debtSummary.rows.filter((r) => chosen.includes(r.partyId)) : debtSummary.rows;
  const debtTotal = rows.reduce((t, r) => t + r.totalDebtPaise, 0);
  const debtRemaining = rows.reduce((t, r) => t + r.remainingPaise, 0);
  const { myBalancePaise, newBalancePaise } = computeBalances({ debtPaise: debtRemaining, billsPaise: billsTotal, myDuePaise, oldPaise: updateBalance.totalPaise });

  return {
    personalPartyId,
    food: { totalPaise: foodData.totalPaise, days },
    hdfc: { totalPaise: sum(hdfcItems), range: hdfcRange, items: hdfcItems },
    shopping: { totalPaise: sum(shopItems), items: shopItems },
    expenses: { totalPaise: expenseTotal, rows: otherRows },
    bills: { totalPaise: billsTotal, rows: billRows },
    myDuePaise,
    debt: {
      totalPaise: debtTotal,
      paidPaise: rows.reduce((t, r) => t + r.paidPaise, 0),
      remainingPaise: rows.reduce((t, r) => t + r.remainingPaise, 0),
      people: rows.filter((r) => r.totalDebtPaise !== 0 || r.paidPaise !== 0).map((r) => ({ partyId: r.partyId, name: r.name, totalDebtPaise: r.totalDebtPaise, paidPaise: r.paidPaise, remainingPaise: r.remainingPaise, items: (debtItems.get(r.partyId) ?? []).map(({ id, source, occurredAt, reason, related, purchase, amountPaise, href }) => ({ id, source, occurredAt, reason, related, purchase, amountPaise: source === "PAYMENT" ? -amountPaise : amountPaise, href })) })),
      chosen,
    },
    debtAmountPaise: debtRemaining,
    updateBalance,
    myBalancePaise,
    newBalancePaise,
  };
}
