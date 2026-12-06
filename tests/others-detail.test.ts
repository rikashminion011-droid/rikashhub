import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { importStatement, listPortals, listStatement, updateStatementEntry } from "@/features/credit-portal/server/service";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { istInstant } from "@/features/quick-pay/datetime";
import { addMainCategory } from "@/features/quick-pay/server/settings";
import { validateBulkRow, type BulkRowInput } from "@/features/quick-pay/validation";
import { addPlatform, createPurchase, listPurchases, shoppingShares, updatePurchase } from "@/features/shopping/server/service";
import { createCartCategory, createCartItem, updateCartItem } from "@/features/shopping-cart/server/service";
import { startTestDatabase, type TestDatabase } from "./db/test-database";

/** The Others detail ("Others – Local Vegetable Shop") on Add Bulk rows, shopping platforms, cart categories and statement categories. */

const NOW = new Date("2026-12-31T12:00:00Z");
const row = (over: Partial<BulkRowInput> = {}): BulkRowInput => ({ key: "r1", date: "2026-11-01", time: "10:30", debit: "100", credit: "", reason: "veg", accountId: "11111111-1111-4111-8111-111111111111", categoryId: "33333333-3333-4333-8333-333333333333", shares: [], ...over });

describe("Add Bulk rows", () => {
  it("keep what was typed beside an Others category or bank", () => {
    const r = validateBulkRow(row({ categoryOther: "  Local  Vegetable Shop ", bankOther: "Cash in hand" }), NOW);
    expect(r.ok && r.value.others).toEqual({ category: "Local Vegetable Shop", bank: "Cash in hand" });
  });
  it("drop the category detail when no category is chosen", () => {
    const r = validateBulkRow(row({ categoryId: null, categoryOther: "Tea" }), NOW);
    expect(r.ok && r.value.others).toEqual({});
  });
});

const ME = { id: "77777777-7777-4777-8777-777777777781", email: "others-detail@example.com", name: "Me" };
let database: TestDatabase;
let db: TestDatabase["prisma"];
let person = "";
beforeAll(async () => {
  database = await startTestDatabase();
  db = database.prisma;
  await ensureUserSetup(db, ME);
  person = (await db.expenseParty.findFirstOrThrow({ where: { userId: ME.id } })).id;
}, 180_000);
afterAll(async () => database?.close());

describe("saving the detail", () => {
  it("a purchase on an Others platform shows which one, in the list and in Debt Management", async () => {
    const others = await addPlatform(db, ME.id, "Others");
    const input = { platformId: others, platformDetail: " Local  Vegetable Shop ", occurredAt: istInstant("2026-11-02", "10:00"), reason: "Veg", amountPaise: 5000, recipientIds: [person] };
    const { id } = await createPurchase(db, ME.id, "00000000-0000-4000-8000-000000000a01", input);
    let row = (await listPurchases(db, ME.id, { platformId: null, from: null, to: null, pendingOnly: false })).rows.find((r) => r.id === id)!;
    expect(row.platformName).toBe("Others – Local Vegetable Shop");
    expect(row.platformDetail).toBe("Local Vegetable Shop");
    expect((await shoppingShares(db, ME.id, { from: null, to: null })).find((s) => s.purchaseId === id)?.platform).toBe("Others – Local Vegetable Shop");

    // Moved to a named platform: the name alone.
    const named = await addPlatform(db, ME.id, "Reliance");
    await updatePurchase(db, ME.id, id, { ...input, platformId: named });
    row = (await listPurchases(db, ME.id, { platformId: null, from: null, to: null, pendingOnly: false })).rows.find((r) => r.id === id)!;
    expect(row.platformName).toBe("Reliance");
  });

  it("a cart item in an Others category shows what it was, and loses it without a category", async () => {
    const others = (await createCartCategory(db, ME.id, "Others")).id;
    const item = await createCartItem(db, ME.id, { name: "Card", plannedMonth: "2026-12", categoryId: others, categoryDetail: "Gift", productLink: "" });
    expect(item.category).toBe("Others – Gift");
    const moved = await updateCartItem(db, ME.id, item.id, { name: "Card", plannedMonth: "2026-12", categoryId: null, categoryDetail: "Gift", productLink: "" });
    expect(moved).toMatchObject({ category: "", categoryDetail: "" });
  });

  it("a statement line in an Others category shows what it was", async () => {
    const portal = (await listPortals(db, ME.id))[0]!.id;
    const others = await addMainCategory(db, ME.id, { name: "Others" });
    await importStatement(db, ME.id, portal, [{ key: "o1", occurredAt: istInstant("2026-11-03", "09:00"), details: "SHOP 12", debitPaise: 2000, creditPaise: 0, reason: "", recipientIds: [], categoryId: null }]);
    const line = (await listStatement(db, ME.id, portal, { from: null, to: null })).rows.find((r) => r.details === "SHOP 12")!;
    await updateStatementEntry(db, ME.id, line.id, { reason: "", recipientIds: [], categoryId: others, categoryDetail: "Tea stall" });
    expect((await listStatement(db, ME.id, portal, { from: null, to: null })).rows.find((r) => r.id === line.id)?.categoryDetail).toBe("Tea stall");
    await updateStatementEntry(db, ME.id, line.id, { reason: "", recipientIds: [], categoryId: null, categoryDetail: "Tea stall" });
    expect((await listStatement(db, ME.id, portal, { from: null, to: null })).rows.find((r) => r.id === line.id)?.categoryDetail).toBe("");
  });
});
