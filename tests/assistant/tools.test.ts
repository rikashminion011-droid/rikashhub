import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assistantTools } from "@/features/assistant/server/tools";
import type { ReportFile } from "@/features/assistant/report";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { istInstant } from "@/features/quick-pay/datetime";
import { startTestDatabase, type TestDatabase } from "../db/test-database";

const ME = { id: "55555555-5555-4555-8555-555555555551", email: "me-ai@example.com", name: "Me" };
const OTHER = { id: "55555555-5555-4555-8555-555555555552", email: "other-ai@example.com", name: "Other" };

let database: TestDatabase;
let db: TestDatabase["prisma"];

async function spend(userId: string, date: string, rupees: number, description: string, type: "EXPENSE" | "INCOME" = "EXPENSE") {
  await db.transaction.create({ data: { userId, type, amount: rupees, date: new Date(`${date}T00:00:00Z`), occurredAt: istInstant(date, "12:00"), quickPay: true, description } });
}

beforeAll(async () => {
  database = await startTestDatabase();
  db = database.prisma;
  await ensureUserSetup(db, ME);
  await ensureUserSetup(db, OTHER);
  await spend(ME.id, "2026-12-02", 600, "Lunch");
  await spend(ME.id, "2026-12-05", 1400, "Shoes");
  await spend(ME.id, "2026-12-01", 5000, "Salary", "INCOME");
  await spend(OTHER.id, "2026-12-03", 99_999, "Not mine");
}, 90_000);
afterAll(async () => {
  await database?.close();
});

const tool = (name: string, userId = ME.id, files: ReportFile[] = []) => assistantTools(db, userId, "2026-12-09", files).find((t) => t.name === name)!;

describe("assistant lookups", () => {
  it("only ever see the signed-in user's records", async () => {
    const out = JSON.parse(await (tool("find_transactions").run as (i: unknown) => Promise<string>)({ from: "2026-12-01", to: "2026-12-31", type: "any", limit: 100 }));
    expect(out.matches).toBe(3);
    expect(out.totalDebits).toBe(2000);
    expect(out.totalCredits).toBe(5000);
    expect(out.rows.map((r: { reason: string }) => r.reason)).not.toContain("Not mine");
    const filtered = JSON.parse(await (tool("find_transactions").run as (i: unknown) => Promise<string>)({ from: "2026-12-01", to: "2026-12-31", type: "debit", text: "shoe", limit: 10 }));
    expect(filtered.rows).toEqual([expect.objectContaining({ date: "2026-12-05", rupees: 1400, type: "debit" })]);
  });
  it("gives the money overview in rupees", async () => {
    const o = JSON.parse(await (tool("money_overview").run as (i: unknown) => Promise<string>)({ from: "2026-12-01", to: "2026-12-09" }));
    expect(o).toMatchObject({ moneyIn: 5000, moneyOut: 2000, leftOver: 3000, keptPercentOfMoneyIn: 60 });
  });
  it("reads credit cards: limit, used, unbilled and statement lines, for this user only", async () => {
    const card = await db.creditPortal.create({ data: { userId: ME.id, name: "HDFC", nameKey: "hdfc", totalCredit: 50000, usedCredit: 12000, cardInfoSaved: true } });
    await db.creditPortal.create({ data: { userId: OTHER.id, name: "Slice", nameKey: "slice", totalCredit: 1, usedCredit: 1, cardInfoSaved: true } });
    await db.creditPortalEntry.create({ data: { userId: ME.id, portalId: card.id, occurredAt: istInstant("2026-12-04", "10:00"), amount: 900, kind: "DEBIT" } });
    await db.creditPortalEntry.create({ data: { userId: ME.id, portalId: card.id, occurredAt: istInstant("2026-12-05", "10:00"), amount: 100, kind: "CREDIT" } });
    await db.creditStatementEntry.create({ data: { userId: ME.id, portalId: card.id, occurredAt: istInstant("2026-12-03", "10:00"), details: "Shop", debit: 2500, dedupeKey: "t1" } });
    const out = JSON.parse(await (tool("credit_cards").run as (i: unknown) => Promise<string>)({ from: "2026-12-01", to: "2026-12-09" }));
    expect(out.cards).toEqual([expect.objectContaining({ card: "HDFC", limit: 50000, used: 12000, available: 38000, usedPercent: 24, unbilled: 800, statementDebits: 2500, statementLines: 1 })]);
    expect(out.totals).toMatchObject({ unbilled: 800, statementDebits: 2500 });
  });
  it("makes a report file the reply can offer for download", async () => {
    const files: ReportFile[] = [];
    const msg = await (tool("create_report_file", ME.id, files).run as (i: unknown) => Promise<string>)({ format: "csv", title: "December", columns: ["What", "₹"], rows: [["Lunch", 600]] });
    expect(msg).toContain("December 2026-12-09.csv");
    expect(files).toHaveLength(1);
  });
});
