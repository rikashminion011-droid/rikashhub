import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { rememberedFor } from "@/features/quick-pay/availability";
import { emptyState, withReason } from "@/features/quick-pay/entry-state";
import { saveSettingsSection } from "@/features/quick-pay/server/prefs";
import { addMainCategory, getQuickPayOptions } from "@/features/quick-pay/server/settings";
import { startTestDatabase, type TestDatabase } from "../db/test-database";

const ME = { id: "11111111-1111-4111-8111-111111111111", email: "me@example.com", name: "Me" };
let database: TestDatabase;
let db: TestDatabase["prisma"];
beforeAll(async () => {
  database = await startTestDatabase();
  db = database.prisma;
  await ensureUserSetup(db, ME);
}, 120_000);
afterAll(() => database?.close());

describe("memory categories", () => {
  it("fills in the last category of a reason, and offers every one it has had", async () => {
    const [a, b] = [await addMainCategory(db, ME.id, { name: "Memory A" }), await addMainCategory(db, ME.id, { name: "Memory B" })];
    const accountId = (await getQuickPayOptions(db, ME.id)).banks[0]!.id;
    const add = (description: string, categoryId: string, day: number) =>
      db.transaction.create({ data: { userId: ME.id, type: "EXPENSE", accountId, amount: "10.00", date: new Date(Date.UTC(2026, 11, day)), createdAt: new Date(Date.UTC(2026, 11, day)), description, categoryId, quickPay: true, occurredAt: new Date(Date.UTC(2026, 11, day)) } });
    await add("Zxq parcel", a, 1);
    await add("zxq  Parcel", b, 2);
    await add("Zxq once", a, 3);

    const off = await getQuickPayOptions(db, ME.id);
    expect(rememberedFor(off, "Zxq parcel", "DEBIT")).toEqual([]);

    await saveSettingsSection(db, ME.id, "categories", { ...off.settings.categories, memory: true });
    const on = await getQuickPayOptions(db, ME.id);
    expect(rememberedFor(on, " zxq PARCEL ", "DEBIT")).toEqual([b, a]);
    expect(rememberedFor(on, "zxq once", "DEBIT")).toEqual([a]);
    expect(rememberedFor(on, "constructor", "DEBIT")).toEqual([]);

    const start = emptyState(on.settings);
    expect(withReason(start, "zxq parcel", [], rememberedFor(on, "zxq parcel", "DEBIT"))).toMatchObject({ categoryId: b, categoryAuto: true });
    // A reason set by hand in Settings still wins.
    expect(withReason(start, "zxq parcel", [{ keyword: "parcel", categoryId: a }], [b]).categoryId).toBe(a);
  });
});
