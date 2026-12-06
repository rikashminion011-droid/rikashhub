import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { createEntry, getEntry, listTransactions, updateEntry } from "@/features/quick-pay/server/entries";
import { addMainCategory, getQuickPayOptions } from "@/features/quick-pay/server/settings";
import { parseTxFilters } from "@/features/quick-pay/filters";
import { validateQuickPayInput, type ValidQuickPay } from "@/features/quick-pay/validation";
import { cleanOthers, isOthersName, readOthers, withOthersDetail, writeOthers } from "@/lib/others";
import { startTestDatabase, type TestDatabase } from "../db/test-database";

describe("the Others choice", () => {
  it("knows Others by its name, in any case", () => {
    expect(["Others", "other", " OTHERS "].every(isOthersName)).toBe(true);
    expect(isOthersName("Other expenses")).toBe(false);
  });
  it("shows the detail beside Others", () => {
    expect(withOthersDetail("Others", "Local Vegetable Shop")).toBe("Others – Local Vegetable Shop");
    expect(withOthersDetail("Others", "  ")).toBe("Others");
  });
  it("keeps only typed details, and reads back what it wrote", () => {
    expect(cleanOthers({ category: "  Tea  stall ", bank: "" })).toEqual({ category: "Tea stall" });
    expect(writeOthers({})).toBeNull();
    expect(readOthers(writeOthers({ creditedBy: "Uncle" }))).toEqual({ creditedBy: "Uncle" });
    expect(readOthers("not json")).toEqual({});
  });
  it("keeps who credited it only for a Credit left as Others", () => {
    const base = { amount: "100", reason: "", accountId: "11111111-1111-4111-8111-111111111111", categoryId: null, split: { enabled: false }, others: { creditedBy: "Uncle", category: "Tea" } };
    const credit = validateQuickPayInput({ ...base, type: "CREDIT" });
    expect(credit.ok && credit.value.others).toEqual({ creditedBy: "Uncle", category: "Tea" });
    const debit = validateQuickPayInput({ ...base, type: "DEBIT" });
    expect(debit.ok && debit.value.others).toEqual({ category: "Tea" });
  });
});

const ME = { id: "77777777-7777-4777-8777-777777777771", email: "others@example.com", name: "Me" };
let database: TestDatabase;
let db: TestDatabase["prisma"];
beforeAll(async () => {
  database = await startTestDatabase();
  db = database.prisma;
  await ensureUserSetup(db, ME);
}, 180_000);
afterAll(async () => database?.close());

describe("saving Others details", () => {
  it("saves the detail with the entry and shows it wherever the entry is listed", async () => {
    const othersCat = await addMainCategory(db, ME.id, { name: "Others" });
    const o = await getQuickPayOptions(db, ME.id);
    const entry: ValidQuickPay = { type: "DEBIT", amountPaise: 5000, reason: "Veg", accountId: o.banks[0]!.id, categoryId: othersCat, splitKind: null, shares: [], creditIds: [], others: { category: "Local Vegetable Shop" } };
    const { id } = await createEntry(db, ME.id, "00000000-0000-4000-8000-000000000901", entry);
    expect((await getEntry(db, ME.id, id))?.others).toEqual({ category: "Local Vegetable Shop" });
    let row = (await listTransactions(db, ME.id, parseTxFilters({}))).rows.find((r) => r.id === id)!;
    expect(row.category).toBe("Others – Local Vegetable Shop");

    // A credit from someone not in your list.
    const credit = await createEntry(db, ME.id, "00000000-0000-4000-8000-000000000902", { ...entry, type: "CREDIT", categoryId: null, others: { creditedBy: "Uncle" } });
    row = (await listTransactions(db, ME.id, parseTxFilters({}))).rows.find((r) => r.id === credit.id)!;
    expect(row.creditedByOther).toBe("Uncle");

    // Changing the category away from Others stops showing the detail.
    const food = o.categories.find((c) => c.name === "Food")!.id;
    await updateEntry(db, ME.id, id, { ...entry, categoryId: food });
    row = (await listTransactions(db, ME.id, parseTxFilters({}))).rows.find((r) => r.id === id)!;
    expect(row.category).toBe("Food");
  });
});
