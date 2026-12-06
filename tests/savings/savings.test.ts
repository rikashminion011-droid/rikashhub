import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { goalContributions, goalSummary, savingsSchema, type GoalEntry, type GoalRecord, type IncomingTx } from "@/features/savings/model";
import { addGoalEntry, createGoal, deleteGoal, loadSavings, markTransaction, updateGoal } from "@/features/savings/server/service";
import { startTestDatabase, type TestDatabase } from "../db/test-database";

const rules = savingsSchema.parse({}).rules;
const goal = (over: Partial<GoalRecord> = {}): GoalRecord => ({ id: "g1", name: "Bike", categoryId: "bike", targetPaise: 100_000_00, openingPaise: 0, startDate: "2026-01-01", targetDate: null, accountId: "acc", allocationPercent: 100, status: "ACTIVE", notes: null, ...over });
const tx = (over: Partial<IncomingTx> = {}): IncomingTx => ({ id: "t1", date: "2026-02-01", amountPaise: 10_000_00, toAccountId: "acc", kind: "credit", text: "Salary", ...over });
const entry = (over: Partial<GoalEntry>): GoalEntry => ({ id: "e1", goalId: "g1", kind: "CONTRIBUTION", amountPaise: 0, date: "2026-02-02", transactionId: null, note: null, ...over });

describe("savings goals", () => {
  it("counts money into the linked account by each goal's share, from its start date", () => {
    const goals = [goal(), goal({ id: "g2", allocationPercent: 30, startDate: "2026-03-01" })];
    const c = goalContributions(goals, [], [tx(), tx({ id: "t2", date: "2026-03-05", amountPaise: 1000_00 })], rules);
    expect(c.get("g1")!.map((x) => x.amountPaise)).toEqual([1000_00, 10_000_00]);
    expect(c.get("g2")!.map((x) => x.amountPaise)).toEqual([300_00]);
  });
  it("counts an assigned transaction for one goal only, and leaves excluded ones out", () => {
    const goals = [goal(), goal({ id: "g2" })];
    const c = goalContributions(goals, [entry({ kind: "ASSIGN", goalId: "g2", transactionId: "t1" }), entry({ id: "e2", kind: "EXCLUDE", goalId: "g2", transactionId: "t2" })], [tx(), tx({ id: "t2" })], rules);
    expect(c.get("g1")!.map((x) => x.id)).toEqual(["t2"]);
    expect(c.get("g2")!.map((x) => [x.id, x.source])).toEqual([["t1", "assigned"]]);
  });
  it("adds opening and manual amounts, takes off withdrawals, and follows the Settings rules", () => {
    const c = goalContributions([goal({ openingPaise: 500_00 })], [entry({ amountPaise: 200_00 }), entry({ id: "e2", kind: "WITHDRAWAL", amountPaise: 50_00 })], [tx({ kind: "transfer" })], { ...rules, transfers: false });
    expect(c.get("g1")!.reduce((s, x) => s + x.amountPaise, 0)).toBe(650_00);
    const words = goalContributions([goal()], [], [tx({ text: "Salary" }), tx({ id: "t2", text: "Savings sweep" })], { ...rules, keywords: ["savings"] });
    expect(words.get("g1")!.map((x) => x.id)).toEqual(["t2"]);
  });
  it("works out remaining, progress, days left and the monthly amount needed", () => {
    const s = goalSummary({ targetPaise: 120_000_00, targetDate: "2027-12-06" }, [{ id: "x", date: "2026-01-01", amountPaise: 30_000_00, source: "manual", transactionId: null, note: null }], "2026-12-06");
    expect(s).toMatchObject({ savedPaise: 30_000_00, remainingPaise: 90_000_00, percent: 25, daysLeft: 365, reached: false });
    expect(s.monthlyNeededPaise).toBeGreaterThan(7_400_00);
    expect(s.monthlyNeededPaise).toBeLessThan(7_600_00);
  });
});

const A = { id: "77777777-7777-4777-8777-777777777771", email: "savings-a@example.com", name: "A" };
let database: TestDatabase;
let db: TestDatabase["prisma"];

beforeAll(async () => {
  database = await startTestDatabase();
  db = database.prisma;
  await ensureUserSetup(db, A);
});
afterAll(async () => {
  await database?.close();
});

describe("savings service", () => {
  it("reads credits into the linked account straight from the transactions", async () => {
    const account = await db.account.create({ data: { userId: A.id, name: "Savings Bank", type: "BANK" } });
    const input = { name: "Bike", categoryId: "bike", target: 50_000_00, opening: 0, startDate: "2026-01-01", targetDate: null, accountId: account.id, allocationPercent: 60, notes: null };
    const { id } = await createGoal(db, A.id, input);
    await expect(createGoal(db, A.id, { ...input, name: "Trip", allocationPercent: 50 })).rejects.toThrow(/110%/);
    const t = await db.transaction.create({ data: { userId: A.id, type: "INCOME", amount: "1000.00", date: new Date("2026-02-01"), toAccountId: account.id, description: "Salary" } });
    await addGoalEntry(db, A.id, id, "CONTRIBUTION", 100_00, "2026-02-03", null);
    let data = await loadSavings(db, A.id);
    let c = goalContributions(data.goals, data.entries, data.txs, rules).get(id)!;
    expect(c.reduce((s, x) => s + x.amountPaise, 0)).toBe(600_00 + 100_00);

    await markTransaction(db, A.id, id, t.id, "ASSIGN");
    data = await loadSavings(db, A.id);
    c = goalContributions(data.goals, data.entries, data.txs, rules).get(id)!;
    expect(c.reduce((s, x) => s + x.amountPaise, 0)).toBe(1000_00 + 100_00);

    await db.transaction.update({ where: { id: t.id }, data: { deletedAt: new Date() } });
    data = await loadSavings(db, A.id);
    expect(goalContributions(data.goals, data.entries, data.txs, rules).get(id)!.map((x) => x.amountPaise)).toEqual([100_00]);

    await updateGoal(db, A.id, id, { ...input, name: "New bike" });
    await deleteGoal(db, A.id, id);
    expect((await loadSavings(db, A.id)).goals).toEqual([]);
  });
});
