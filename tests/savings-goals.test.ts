import { describe, expect, it } from "vitest";
import { goalContributions, goalSummary, type GoalEntry, type GoalRecord, type MoneyTx } from "@/features/savings/model";

const rules = { auto: true, credits: true, transfers: true, debits: true, keywords: [] };
const goal = (id: string, accountId: string | null, over: Partial<GoalRecord> = {}): GoalRecord => ({ id, name: id, categoryId: id, targetPaise: 100_000, openingPaise: 0, startDate: "2026-01-01", targetDate: null, accountId, allocationPercent: 100, status: "ACTIVE", notes: null, ...over });
const tx = (id: string, kind: MoneyTx["kind"], amountPaise: number, from: string | null, to: string | null): MoneyTx => ({ id, date: "2026-02-01", amountPaise, fromAccountId: from, toAccountId: to, kind, text: "" });
const saved = (m: Map<string, { amountPaise: number }[]>, id: string) => (m.get(id) ?? []).reduce((s, c) => s + c.amountPaise, 0);

describe("My Savings counting", () => {
  it("adds credits into the linked account and takes debits out of it", () => {
    const m = goalContributions([goal("dental", "bank")], [], [tx("c1", "credit", 5000, null, "bank"), tx("d1", "debit", 2000, "bank", null), tx("other", "credit", 9000, null, "elsewhere")], rules);
    expect(saved(m, "dental")).toBe(3000);
  });

  it("counts a transfer in as + and out as −", () => {
    const m = goalContributions([goal("food", "bank")], [], [tx("t1", "transfer", 4000, "salary", "bank"), tx("t2", "transfer", 1000, "bank", "salary")], rules);
    expect(saved(m, "food")).toBe(3000);
  });

  it("gives a Save to credit or debit to that category only", () => {
    const entries: GoalEntry[] = [
      { id: "e1", goalId: "education", kind: "ASSIGN", amountPaise: 0, date: "2026-02-01", transactionId: "c1", note: null },
      { id: "e2", goalId: "education", kind: "ASSIGN", amountPaise: 0, date: "2026-02-01", transactionId: "d1", note: null },
    ];
    const m = goalContributions([goal("education", "bank"), goal("dental", "bank")], entries, [tx("c1", "credit", 5000, null, "bank"), tx("d1", "debit", 1500, "upi", null)], rules);
    expect(saved(m, "education")).toBe(3500);
    expect(saved(m, "dental")).toBe(0);
  });

  it("does not count an account shared by two categories twice", () => {
    const m = goalContributions([goal("a", "bank"), goal("b", "bank")], [], [tx("c1", "credit", 5000, null, "bank")], rules);
    expect(saved(m, "a") + saved(m, "b")).toBe(0);
  });

  it("follows the Settings rule for debits", () => {
    const m = goalContributions([goal("dental", "bank")], [], [tx("c1", "credit", 5000, null, "bank"), tx("d1", "debit", 2000, "bank", null)], { ...rules, debits: false });
    expect(saved(m, "dental")).toBe(5000);
    expect(goalSummary(goal("dental", "bank"), m.get("dental")!, "2026-03-01").percent).toBe(5);
  });

  it("counts a debit as spent for the goal, without counting money twice", () => {
    const food = goal("food", null, { targetPaise: 300_000 });
    const entries: GoalEntry[] = [
      { id: "e1", goalId: "food", kind: "ASSIGN", amountPaise: 0, date: "2026-02-01", transactionId: "c1", note: null },
      { id: "e2", goalId: "food", kind: "ASSIGN", amountPaise: 0, date: "2026-02-01", transactionId: "d1", note: null },
    ];
    const credited = goalContributions([food], entries.slice(0, 1), [tx("c1", "credit", 200_000, null, "bank")], rules).get("food")!;
    expect(goalSummary(food, credited, "2026-03-01")).toMatchObject({ savedPaise: 200_000, remainingPaise: 100_000, balancePaise: 200_000 });
    const debited = goalContributions([food], entries.slice(1), [tx("d1", "debit", 300_000, "bank", null)], rules).get("food")!;
    expect(goalSummary(food, debited, "2026-03-01")).toMatchObject({ savedPaise: 300_000, spentPaise: 300_000, reached: true });
    const both = goalContributions([food], entries, [tx("c1", "credit", 200_000, null, "bank"), tx("d1", "debit", 200_000, "bank", null)], rules).get("food")!;
    expect(goalSummary(food, both, "2026-03-01")).toMatchObject({ savedPaise: 200_000, addedPaise: 200_000, spentPaise: 200_000, balancePaise: 0 });
  });
});
