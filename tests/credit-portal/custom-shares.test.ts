import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { recipientShare, resolveTyped, sharesOf, shareText, usableShares } from "@/features/credit-portal/model";
import { addPortal, hdfcStatementShares, importStatement, listForRecipient, listPortals, listStatement, listUnbilled, portalShares, saveUnbilledBulk, updateStatementEntry, updateUnbilled } from "@/features/credit-portal/server/service";
import { getDebtSummary } from "@/features/debt/server/service";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { istInstant } from "@/features/quick-pay/datetime";
import { startTestDatabase, type TestDatabase } from "../db/test-database";

const A = { id: "a", name: "OFFICE" };
const B = { id: "b", name: "Mukesh" };
const C = { id: "c", name: "Appa" };

describe("working out typed amounts", () => {
  it("shares evenly when nothing is typed, and the other person takes the rest when one amount is typed", () => {
    expect(resolveTyped(94400, [A, B], {})).toEqual({ parts: [{ id: "a", paise: 47200 }, { id: "b", paise: 47200 }], custom: null, error: null });
    expect(resolveTyped(94400, [A, B], { a: "500" }).custom).toEqual({ a: 50000, b: 44400 });
    expect(resolveTyped(94400, [A, B], { a: "472" }).custom).toBeNull(); // an even share after all
    expect(resolveTyped(64100, [A, B, C], { a: "300" }).custom).toEqual({ a: 30000, b: 17050, c: 17050 });
  });

  it("says what is wrong when the amounts cannot be saved", () => {
    expect(resolveTyped(94400, [A, B], { a: "1000" }).error).toBe("₹56.00 too much.");
    expect(resolveTyped(94400, [A, B], { a: "500", b: "400" }).error).toBe("₹44.00 left to give.");
    expect(resolveTyped(94400, [A, B], { a: "944" }).error).toBe("Give Mukesh an amount, or untick them.");
    expect(resolveTyped(94400, [A, B], { a: "abc" }).error).toContain("OFFICE");
  });

  it("uses saved amounts only while they fit the people and the amount, and follows the sign", () => {
    const custom = { a: 50000, b: 44400 };
    expect(sharesOf(-94400, ["a", "b"], custom).map((p) => p.paise)).toEqual([-50000, -44400]);
    expect(recipientShare(94400, ["a", "b"], "a", custom)).toBe(50000);
    expect(usableShares(94400, ["a", "c"], custom)).toBeNull();
    expect(sharesOf(100000, ["a", "b"], custom).map((p) => p.paise)).toEqual([50000, 50000]);
    expect(shareText(94400, [A, B], custom)).toBe("OFFICE\u00A0₹500.00 · Mukesh\u00A0₹444.00");
    expect(shareText(94400, [A, B], null)).toBe("₹472.00 each");
    expect(shareText(20000, [A, B, C], null)).toBe("≈ ₹66.67 each");
  });
});

const ME = { id: "77777777-7777-4777-8777-777777777777", email: "shares@example.com", name: "Me" };
const ALL = { from: null, to: null };
let database: TestDatabase;
let db: TestDatabase["prisma"];
let hdfc = "";
let a = "";
let b = "";
let n = 0;
const rid = () => `00000000-0000-4000-8000-${String(++n + 7000).padStart(12, "0")}`;
const line = (key: string, debitPaise: number, creditPaise = 0) => ({ key, occurredAt: istInstant("2026-11-20", "10:00"), details: key, debitPaise, creditPaise, reason: "", recipientIds: [], categoryId: null });

beforeAll(async () => {
  database = await startTestDatabase();
  db = database.prisma;
  await ensureUserSetup(db, ME);
  for (const name of ["First", "Second"]) await db.expenseParty.create({ data: { userId: ME.id, name, nameKey: name.toLowerCase() } });
  const people = await db.expenseParty.findMany({ where: { userId: ME.id, name: { in: ["First", "Second"] } }, orderBy: { name: "asc" } });
  [a, b] = [people[0]!.id, people[1]!.id];
  hdfc = (await listPortals(db, ME.id)).find((p) => p.name === "HDFC")!.id;
});
afterAll(() => database.close());

describe("amounts typed by hand on a line", () => {
  it("count the same on the person's page, in Debt Management and in Monthly Due", async () => {
    await importStatement(db, ME.id, hdfc, [line("TOY", 94400), line("REFUND", 0, 10000)]);
    const [toy, refund] = (await listStatement(db, ME.id, hdfc, ALL)).rows;
    await updateStatementEntry(db, ME.id, toy!.id, { reason: "", recipientIds: [a, b], customShares: { [a]: 50000, [b]: 44400 }, categoryId: null });
    await updateStatementEntry(db, ME.id, refund!.id, { reason: "", recipientIds: [a, b], customShares: { [a]: 3000, [b]: 7000 }, categoryId: null });
    for (const [who, debit, credit] of [[a, 50000, 3000], [b, 44400, 7000]] as const) {
      const page = (await listForRecipient(db, ME.id, hdfc, who, ALL)).statement;
      expect(page.map((r) => [r.debitPaise, r.creditPaise])).toEqual([[debit, 0], [0, credit]]);
      expect((await portalShares(db, ME.id, ALL)).filter((s) => s.partyId === who).reduce((s, x) => s + x.amountPaise, 0)).toBe(debit - credit);
      expect((await hdfcStatementShares(db, ME.id, who, ALL)).reduce((s, x) => s + x.amountPaise, 0)).toBe(debit - credit);
      expect((await getDebtSummary(db, ME.id)).rows.find((r) => r.partyId === who)!.portalPaise).toBe(debit - credit);
    }
    // Back to an even share.
    await updateStatementEntry(db, ME.id, toy!.id, { reason: "", recipientIds: [a, b], customShares: null, categoryId: null });
    expect((await listStatement(db, ME.id, hdfc, ALL)).rows[0]!.customShares).toBeNull();
  });

  it("refuses amounts that do not add up, are zero, or are for someone else", async () => {
    const row = (await listStatement(db, ME.id, hdfc, ALL)).rows[0]!;
    for (const customShares of [{ [a]: 50000, [b]: 44300 }, { [a]: 94400, [b]: 0 }, { [a]: 94400 }, { [a]: 50000, [hdfc]: 44400 }]) {
      await expect(updateStatementEntry(db, ME.id, row.id, { reason: "", recipientIds: [a, b], customShares, categoryId: null })).rejects.toThrow("₹944.00");
    }
  });

  it("typed on an unbilled transaction are kept when the statement line for it gets the same people, and can be undone", async () => {
    const portal = await addPortal(db, ME.id, "Carry over");
    await saveUnbilledBulk(db, ME.id, portal, rid(), [{ key: "u", occurredAt: istInstant("2026-11-19", "10:00"), reason: "Toy", kind: "DEBIT", amountPaise: 1000, recipientIds: [a, b], customShares: { [a]: 700, [b]: 300 } }]);
    await importStatement(db, ME.id, portal, [line("S", 1000)]);
    const read = async () => (await listStatement(db, ME.id, portal, ALL)).rows[0]!;
    const id = (await read()).id;
    expect(await updateStatementEntry(db, ME.id, id, { reason: "", recipientIds: [a, b], categoryId: null })).toEqual({ fromUnbilled: true });
    expect(await read()).toMatchObject({ settledUnbilled: true, customShares: { [a]: 700, [b]: 300 } });
    expect(await updateStatementEntry(db, ME.id, id, { reason: "", recipientIds: [a, b], customShares: null, categoryId: null })).toEqual({ fromUnbilled: false });
    expect((await read()).customShares).toBeNull();
  });

  it("an unbilled transaction changed to another amount needs new amounts", async () => {
    const portal = await addPortal(db, ME.id, "Edit shares");
    const base = { occurredAt: istInstant("2026-11-19", "10:00"), reason: "", kind: "DEBIT" as const, recipientIds: [a, b] };
    await saveUnbilledBulk(db, ME.id, portal, rid(), [{ ...base, key: "u", amountPaise: 1000, customShares: { [a]: 700, [b]: 300 } }]);
    const [row] = await listUnbilled(db, ME.id, portal, ALL);
    expect(row!.customShares).toEqual({ [a]: 700, [b]: 300 });
    await expect(updateUnbilled(db, ME.id, row!.id, { ...base, amountPaise: 2000, customShares: row!.customShares })).rejects.toThrow("₹20.00");
    await updateUnbilled(db, ME.id, row!.id, { ...base, amountPaise: 2000 });
    expect((await portalShares(db, ME.id, ALL)).filter((s) => s.portalId === portal).map((s) => s.amountPaise)).toEqual([1000, 1000]);
  });
});
