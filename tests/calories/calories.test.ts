import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addUp, nameKeyOf, nutritionFor, recipeNutrition, type NutritionFood } from "@/features/calories/model";
import { copyEntries, listEntries, listFoods, saveEntry, saveFood } from "@/features/calories/server/service";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { startTestDatabase, type TestDatabase } from "../db/test-database";

const rice: NutritionFood = { id: "r", name: "Rice", basisAmount: 100, basisUnit: "g", servingSize: 150, servingName: "bowl", calories: 130, protein: 2.7, carbs: 28, fat: 0.3, fibre: 0.4, source: "VERIFIED", ingredients: null, uses: 0 };

describe("nutrition maths", () => {
  it("scales by the basis unit or by servings, and refuses units it cannot convert", () => {
    expect(nutritionFor(rice, 200, "g")).toMatchObject({ calories: 260, protein: 5.4 });
    expect(nutritionFor(rice, 2, "bowl")!.calories).toBe(390);
    expect(nutritionFor(rice, 1, "cup")).toBeNull();
    expect(nutritionFor(rice, 0, "g")).toBeNull();
  });
  it("adds up a recipe and a day", () => {
    const dal: NutritionFood = { ...rice, id: "d", name: "Dal", calories: 340, protein: 24, servingSize: null, servingName: null };
    const r = recipeNutrition([{ foodId: "r", amount: 200 }, { foodId: "d", amount: 50 }, { foodId: "gone", amount: 10 }], [rice, dal]);
    expect(r.total.calories).toBe(430);
    expect(r.missing).toBe(1);
    expect(addUp([{ calories: 1.25, protein: 1 }, { calories: 2 }]).calories).toBe(3.25);
    expect(nameKeyOf("  Brown   Rice ")).toBe("brown rice");
  });
});

const A = { id: "bbbbbbbb-1111-4111-8111-111111111111", email: "calories-a@example.com", name: "A" };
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

describe("calories service", () => {
  it("keeps one of each food, logs entries and copies a day", async () => {
    const food = { name: "Rice", basisAmount: 100, basisUnit: "g", servingSize: null, servingName: null, source: "MANUAL" as const, ingredients: null, calories: 130, protein: 2.7, carbs: 28, fat: 0.3, fibre: 0.4 };
    const { id } = await saveFood(db, A.id, null, food);
    await expect(saveFood(db, A.id, null, { ...food, name: " rice " })).rejects.toThrow(/already/);
    const recipe = await saveFood(db, A.id, null, { ...food, name: "Rice bowl x2", source: "RECIPE", basisAmount: 2, basisUnit: "serving", ingredients: [{ foodId: id, amount: 300 }] });
    expect((await listFoods(db, A.id)).find((f) => f.id === recipe.id)!.calories).toBe(390);
    await saveEntry(db, A.id, null, { date: "2026-12-05", sessionId: "lunch", foodId: id, name: "Rice", quantity: 200, unit: "g", servingSize: null, valueSource: "CALCULATED", notes: null, calories: 260, protein: 5.4, carbs: 56, fat: 0.6, fibre: 0.8 });
    expect((await listFoods(db, A.id))[0]!.uses).toBe(1);
    expect(await copyEntries(db, A.id, "2026-12-05", "2026-12-06", null)).toBe(1);
    expect((await listEntries(db, A.id, "2026-12-06", "2026-12-06"))[0]).toMatchObject({ name: "Rice", calories: 260, sessionId: "lunch" });
    await expect(copyEntries(db, A.id, "2026-12-01", "2026-12-06", null)).rejects.toThrow(/nothing/);
  });
});
