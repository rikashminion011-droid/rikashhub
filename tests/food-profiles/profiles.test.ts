import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { DEFAULT_CONFIG, entryCost, monthSummary, type ProfileConfig } from "@/features/food-profiles/model";
import { deleteProfile, listProfiles, monthEntries, saveProfile, toggleMeal } from "@/features/food-profiles/server/service";
import { startTestDatabase, type TestDatabase } from "../db/test-database";

const config: ProfileConfig = {
  ...DEFAULT_CONFIG,
  meals: DEFAULT_CONFIG.meals.map((m) => ({ ...m, price: m.id === "breakfast" ? 40_00 : 80_00 })),
  subscription: { enabled: true, amount: 3000_00, period: "MONTHLY", startDate: "2026-12-01", covers: ["lunch", "dinner"] },
};

describe("food profile maths", () => {
  it("charges covered meals nothing and others their price", () => {
    expect(entryCost(config, "lunch", "2026-12-05")).toEqual({ amountPaise: 0, covered: true });
    expect(entryCost(config, "lunch", "2026-11-30")).toEqual({ amountPaise: 80_00, covered: false });
    expect(entryCost(config, "breakfast", "2026-12-05")).toEqual({ amountPaise: 40_00, covered: false });
  });
  it("adds the subscription to the month and works out the cost per meal", () => {
    const entries = [
      { id: "1", mealId: "breakfast", date: "2026-12-01", amountPaise: 40_00, covered: false, notes: "" },
      { id: "2", mealId: "lunch", date: "2026-12-01", amountPaise: 0, covered: true, notes: "" },
      { id: "3", mealId: "dinner", date: "2026-12-02", amountPaise: 0, covered: true, notes: "" },
      { id: "4", mealId: "dinner", date: "2026-11-30", amountPaise: 80_00, covered: false, notes: "" },
    ];
    const s = monthSummary(config, entries, "2026-12");
    expect(s).toMatchObject({ paidPaise: 40_00, subscriptionPaise: 3000_00, totalPaise: 3040_00, mealCount: 3, perMealPaise: 101333 });
    expect(monthSummary(config, entries, "2026-11").subscriptionPaise).toBe(0);
    const weekly = monthSummary({ ...config, subscription: { ...config.subscription, period: "WEEKLY", amount: 700_00, startDate: null } }, [], "2026-02");
    expect(weekly.subscriptionPaise).toBe(2800_00);
  });
});

const A = { id: "cccccccc-1111-4111-8111-111111111111", email: "profiles-a@example.com", name: "A" };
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

describe("food profile service", () => {
  it("makes profiles with unique names and ticks meals on and off", async () => {
    const { id } = await saveProfile(db, A.id, null, { name: "Pandias Hotel", config });
    await expect(saveProfile(db, A.id, null, { name: "pandias hotel", config })).rejects.toThrow(/already/);
    await expect(saveProfile(db, A.id, null, { name: "Monthly Food Tracking", config })).rejects.toThrow(/built-in/);
    await toggleMeal(db, A.id, id, "2026-12-05", "lunch");
    await toggleMeal(db, A.id, id, "2026-12-05", "breakfast");
    expect((await monthEntries(db, A.id, id, "2026-12")).map((e) => [e.mealId, e.amountPaise, e.covered])).toEqual([["lunch", 0, true], ["breakfast", 40_00, false]]);
    await toggleMeal(db, A.id, id, "2026-12-05", "lunch");
    expect((await monthEntries(db, A.id, id, "2026-12")).map((e) => e.mealId)).toEqual(["breakfast"]);
    await deleteProfile(db, A.id, id);
    expect(await listProfiles(db, A.id)).toEqual([]);
  });
});
