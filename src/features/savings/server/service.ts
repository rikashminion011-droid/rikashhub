import type { PrismaClient } from "@/generated/prisma/client";
import { ExpenseError } from "@/features/expenses/server/service";
import { dbDate, isoDate } from "@/features/life/dates";
import { paiseToDecimalString, toPaise } from "@/lib/finance/money";
import { announce, unannounce } from "@/features/notify/server/sync";
import { formatINR } from "@/lib/finance";
import { allocationOf, goalContributions, goalSummary, type CategoryGoalInput, type CategoryGoalSetting, type EntryKind, type GoalEntry, type GoalInput, type GoalRecord, type GoalStatus, type MoneyTx, type SavingsSettings } from "../model";

export interface SavingsData {
  goals: GoalRecord[];
  entries: GoalEntry[];
  txs: MoneyTx[];
  accounts: { id: string; name: string }[];
}

const goalOf = (g: { id: string; name: string; categoryId: string | null; target: unknown; openingAmount: unknown; startDate: Date; targetDate: Date | null; accountId: string | null; allocationPercent: unknown; status: string; notes: string | null }): GoalRecord => ({
  id: g.id,
  name: g.name,
  categoryId: g.categoryId,
  targetPaise: toPaise(String(g.target)),
  openingPaise: toPaise(String(g.openingAmount)),
  startDate: isoDate(g.startDate),
  targetDate: g.targetDate ? isoDate(g.targetDate) : null,
  accountId: g.accountId,
  allocationPercent: Number(String(g.allocationPercent)),
  status: g.status as GoalStatus,
  notes: g.notes,
});

/** Everything My Savings shows: goals, their entries, the money into and out of their linked accounts, and the accounts to link. */
export async function loadSavings(db: PrismaClient, userId: string): Promise<SavingsData> {
  const [goalRows, entryRows, accountRows] = await Promise.all([
    db.savingsGoal.findMany({ where: { userId, deletedAt: null }, orderBy: [{ position: "asc" }, { createdAt: "asc" }] }),
    db.savingsGoalEntry.findMany({ where: { userId, deletedAt: null }, orderBy: { date: "desc" } }),
    db.account.findMany({ where: { userId, deletedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true, parent: { select: { name: true } } } }),
  ]);
  const goals = goalRows.map(goalOf);
  const entries: GoalEntry[] = entryRows.map((e) => ({ id: e.id, goalId: e.goalId, kind: e.kind as EntryKind, amountPaise: toPaise(String(e.amount)), date: isoDate(e.date), transactionId: e.transactionId, note: e.note }));
  const linked = [...new Set(goals.map((g) => g.accountId).filter((a): a is string => a !== null))];
  const assignedIds = entries.filter((e) => e.kind === "ASSIGN" && e.transactionId).map((e) => e.transactionId!);
  const earliest = goals.reduce<string | null>((m, g) => (m === null || g.startDate < m ? g.startDate : m), null);
  const txRows =
    linked.length > 0 || assignedIds.length > 0
      ? await db.transaction.findMany({
          where: {
            userId,
            deletedAt: null,
            OR: [
              ...(linked.length > 0 && earliest
                ? [
                    { toAccountId: { in: linked }, type: { in: ["INCOME" as const, "TRANSFER" as const] }, date: { gte: dbDate(earliest) } },
                    { accountId: { in: linked }, type: { in: ["EXPENSE" as const, "TRANSFER" as const] }, date: { gte: dbDate(earliest) } },
                  ]
                : []),
              ...(assignedIds.length > 0 ? [{ id: { in: assignedIds } }] : []),
            ],
          },
          orderBy: { date: "desc" },
          take: 5000,
          select: { id: true, date: true, amount: true, toAccountId: true, accountId: true, type: true, description: true, details: true },
        })
      : [];
  const txs: MoneyTx[] = txRows.map((t) => ({
    id: t.id,
    date: isoDate(t.date),
    amountPaise: toPaise(String(t.amount)),
    fromAccountId: t.type === "INCOME" ? null : t.accountId,
    toAccountId: t.type === "EXPENSE" ? null : (t.toAccountId ?? (t.type === "INCOME" ? t.accountId : null)),
    kind: t.type === "TRANSFER" ? "transfer" : t.type === "EXPENSE" ? "debit" : "credit",
    text: [t.description, t.details].filter(Boolean).join(" · "),
  }));
  return { goals, entries, txs, accounts: accountRows.map((a) => ({ id: a.id, name: a.parent ? `${a.parent.name} › ${a.name}` : a.name })) };
}

/** Says once that this goal is reached; taking money off it again makes the next time news. */
export async function noteReached(db: PrismaClient, userId: string, rules: SavingsSettings["rules"], goalId: string, today: string): Promise<void> {
  const data = await loadSavings(db, userId);
  const goal = data.goals.find((g) => g.id === goalId);
  if (!goal) return;
  const s = goalSummary(goal, goalContributions(data.goals, data.entries, data.txs, rules).get(goalId) ?? [], today);
  if (s.reached) await announce(db, userId, "savings", goalId, `Goal reached: ${goal.name}`, `${formatINR(s.savedPaise)} of ${formatINR(goal.targetPaise)} saved. Well done!`);
  else await unannounce(db, userId, "savings", goalId);
}

async function ownGoal(db: PrismaClient, userId: string, id: string) {
  const goal = await db.savingsGoal.findFirst({ where: { id, userId, deletedAt: null } });
  if (!goal) throw new ExpenseError("That goal no longer exists.");
  return goal;
}

async function checkAccount(db: PrismaClient, userId: string, input: GoalInput, exceptId?: string) {
  if (!input.accountId) return;
  const found = await db.account.count({ where: { id: input.accountId, userId, deletedAt: null } });
  if (!found) throw new ExpenseError("That bank account no longer exists.");
  const others = (await db.savingsGoal.findMany({ where: { userId, deletedAt: null, accountId: input.accountId }, select: { id: true, accountId: true, allocationPercent: true, status: true } })).map((g) => ({ ...g, status: g.status as GoalStatus, allocationPercent: Number(String(g.allocationPercent)) }));
  const total = allocationOf(others, input.accountId, exceptId) + input.allocationPercent;
  if (total > 100) throw new ExpenseError(`Goals on this account would share ${total}% of its money. Lower the share so the total is 100% or less.`);
}

const goalData = (input: GoalInput) => ({
  name: input.name,
  categoryId: input.categoryId,
  target: paiseToDecimalString(input.target),
  openingAmount: paiseToDecimalString(input.opening),
  startDate: dbDate(input.startDate),
  targetDate: input.targetDate ? dbDate(input.targetDate) : null,
  accountId: input.accountId,
  allocationPercent: String(input.allocationPercent),
  notes: input.notes?.trim() || null,
});

export async function createGoal(db: PrismaClient, userId: string, input: GoalInput) {
  await checkAccount(db, userId, input);
  const last = await db.savingsGoal.aggregate({ where: { userId, deletedAt: null }, _max: { position: true } });
  return db.savingsGoal.create({ data: { userId, ...goalData(input), position: (last._max.position ?? -1) + 1 }, select: { id: true } });
}

export async function updateGoal(db: PrismaClient, userId: string, id: string, input: GoalInput) {
  await ownGoal(db, userId, id);
  await checkAccount(db, userId, input, id);
  await db.savingsGoal.update({ where: { id }, data: goalData(input) });
}

/** Settings: each category's goal (target, date to save by, bank account), by category id. */
export async function loadCategoryGoals(db: PrismaClient, userId: string): Promise<{ goals: Record<string, CategoryGoalSetting>; accounts: { id: string; name: string }[] }> {
  const data = await loadSavings(db, userId);
  const goals: Record<string, CategoryGoalSetting> = {};
  for (const g of data.goals) if (g.categoryId && !goals[g.categoryId]) goals[g.categoryId] = { target: g.targetPaise, targetDate: g.targetDate, accountId: g.accountId };
  return { goals, accounts: data.accounts };
}

/**
 * Settings saved the savings categories: each one gets (or keeps) its goal, with the name, target, date to save by, bank
 * account and place in the list given there. A category turned off has its goal archived (its history is kept, and it comes
 * back when the category is turned on again).
 */
export async function syncCategoryGoals(db: PrismaClient, userId: string, list: readonly CategoryGoalInput[], today: string) {
  const accountIds = [...new Set(list.map((c) => c.accountId).filter((a): a is string => a !== null))];
  if (accountIds.length > 0) {
    const found = await db.account.count({ where: { id: { in: accountIds }, userId, deletedAt: null } });
    if (found !== accountIds.length) throw new ExpenseError("A bank account you chose no longer exists. Choose again.");
  }
  for (const c of list) if (c.targetDate && c.targetDate < "2000-01-01") throw new ExpenseError(`Check the date for ${c.name}.`);
  const existing = await db.savingsGoal.findMany({ where: { userId, deletedAt: null, categoryId: { in: list.map((c) => c.categoryId) } }, orderBy: [{ position: "asc" }, { createdAt: "asc" }], select: { id: true, categoryId: true, status: true } });
  const extra = await db.savingsGoal.count({ where: { userId, deletedAt: null, OR: [{ categoryId: null }, { categoryId: { notIn: list.map((c) => c.categoryId) } }] } });
  await db.$transaction(async (t) => {
    for (const [index, c] of list.entries()) {
      const goal = existing.find((g) => g.categoryId === c.categoryId);
      const data = {
        name: c.name,
        target: paiseToDecimalString(c.target),
        targetDate: c.targetDate ? dbDate(c.targetDate) : null,
        accountId: c.accountId,
        allocationPercent: "100",
        position: index,
      };
      if (goal) {
        const status = !c.enabled ? "ARCHIVED" : goal.status === "ARCHIVED" ? "ACTIVE" : goal.status;
        await t.savingsGoal.update({ where: { id: goal.id }, data: { ...data, status } });
      } else if (c.enabled) {
        await t.savingsGoal.create({ data: { userId, categoryId: c.categoryId, startDate: dbDate(today), openingAmount: "0", status: "ACTIVE", ...data } });
      }
    }
    // Goals made before categories carried them come after the categories.
    if (extra > 0) {
      const others = await t.savingsGoal.findMany({ where: { userId, deletedAt: null, OR: [{ categoryId: null }, { categoryId: { notIn: list.map((c) => c.categoryId) } }] }, orderBy: [{ position: "asc" }, { createdAt: "asc" }], select: { id: true } });
      for (const [i, g] of others.entries()) await t.savingsGoal.update({ where: { id: g.id }, data: { position: list.length + i } });
    }
  });
}

export async function setGoalStatus(db: PrismaClient, userId: string, id: string, status: GoalStatus) {
  await ownGoal(db, userId, id);
  await db.savingsGoal.update({ where: { id }, data: { status } });
}

export async function deleteGoal(db: PrismaClient, userId: string, id: string) {
  await ownGoal(db, userId, id);
  const now = new Date();
  await db.$transaction([db.savingsGoalEntry.updateMany({ where: { userId, goalId: id, deletedAt: null }, data: { deletedAt: now } }), db.savingsGoal.update({ where: { id }, data: { deletedAt: now } })]);
}

export async function reorderGoals(db: PrismaClient, userId: string, ids: string[]) {
  const owned = await db.savingsGoal.findMany({ where: { userId, deletedAt: null, id: { in: ids } }, select: { id: true } });
  if (owned.length !== new Set(ids).size) throw new ExpenseError("The list changed. Refresh and try again.");
  await db.$transaction(ids.map((id, position) => db.savingsGoal.update({ where: { id }, data: { position } })));
}

/** A manual contribution or withdrawal. */
export async function addGoalEntry(db: PrismaClient, userId: string, goalId: string, kind: "CONTRIBUTION" | "WITHDRAWAL", amountPaise: number, date: string, note: string | null) {
  await ownGoal(db, userId, goalId);
  if (amountPaise <= 0) throw new ExpenseError("Enter an amount.");
  await db.savingsGoalEntry.create({ data: { userId, goalId, kind, amount: paiseToDecimalString(amountPaise), date: dbDate(date), note: note?.trim() || null } });
}

export async function deleteGoalEntry(db: PrismaClient, userId: string, id: string) {
  const entry = await db.savingsGoalEntry.findFirst({ where: { id, userId, deletedAt: null } });
  if (!entry) throw new ExpenseError("That entry no longer exists.");
  await db.savingsGoalEntry.update({ where: { id }, data: { deletedAt: new Date() } });
}

/**
 * Save to (Quick Entry): gives a Credit (adds) or a Debit (takes away) wholly to one goal, or (goalId null) takes it off whichever goal it was saved to.
 * Returns true when a goal's amount may have changed, which it can while the transaction stays with its goal.
 */
export async function saveTransactionTo(db: PrismaClient, userId: string, transactionId: string, goalId: string | null): Promise<boolean> {
  const current = await db.savingsGoalEntry.findFirst({ where: { userId, transactionId, kind: "ASSIGN", deletedAt: null }, select: { goalId: true } });
  if ((current?.goalId ?? null) === goalId) return goalId !== null;
  if (goalId) {
    await markTransaction(db, userId, goalId, transactionId, "ASSIGN");
  } else {
    await db.savingsGoalEntry.updateMany({ where: { userId, transactionId, kind: "ASSIGN", deletedAt: null }, data: { deletedAt: new Date() } });
  }
  return true;
}

/**
 * Gives a transaction wholly to one goal (ASSIGN, replacing any earlier assignment, so it can only ever count once), leaves it
 * out of a goal (EXCLUDE), or puts it back to the automatic rule (RESET: removes both for that goal and transaction).
 */
export async function markTransaction(db: PrismaClient, userId: string, goalId: string, transactionId: string, mark: "ASSIGN" | "EXCLUDE" | "RESET") {
  await ownGoal(db, userId, goalId);
  const tx = await db.transaction.findFirst({ where: { id: transactionId, userId, deletedAt: null }, select: { id: true, date: true } });
  if (!tx) throw new ExpenseError("That transaction no longer exists.");
  const now = new Date();
  await db.$transaction(async (t) => {
    if (mark === "ASSIGN") await t.savingsGoalEntry.updateMany({ where: { userId, transactionId, kind: "ASSIGN", deletedAt: null }, data: { deletedAt: now } });
    await t.savingsGoalEntry.updateMany({ where: { userId, goalId, transactionId, deletedAt: null }, data: { deletedAt: now } });
    if (mark !== "RESET") await t.savingsGoalEntry.create({ data: { userId, goalId, kind: mark, amount: "0", date: tx.date, transactionId } });
  });
}
