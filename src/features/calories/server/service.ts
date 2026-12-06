import type { PrismaClient } from "@/generated/prisma/client";
import { ExpenseError } from "@/features/expenses/server/service";
import { dbDate, isoDate } from "@/features/life/dates";
import { nameKeyOf, recipeNutrition, type CalorieEntry, type EntryInput, type FoodInput, type FoodSource, type Ingredient, type NutritionFood, type ValueSource } from "../model";

const n = (v: unknown) => Number(String(v));
const s = (v: number) => (Math.round(v * 100) / 100).toFixed(2);

type FoodRow = { id: string; name: string; basisAmount: unknown; basisUnit: string; servingSize: unknown; servingName: string | null; calories: unknown; protein: unknown; carbs: unknown; fat: unknown; fibre: unknown; source: string; ingredients: unknown; uses: number };
const toFood = (f: FoodRow): NutritionFood => ({
  id: f.id,
  name: f.name,
  basisAmount: n(f.basisAmount),
  basisUnit: f.basisUnit,
  servingSize: f.servingSize === null ? null : n(f.servingSize),
  servingName: f.servingName,
  calories: n(f.calories),
  protein: n(f.protein),
  carbs: n(f.carbs),
  fat: n(f.fat),
  fibre: n(f.fibre),
  source: f.source as FoodSource,
  ingredients: Array.isArray(f.ingredients) ? (f.ingredients as Ingredient[]) : null,
  uses: f.uses,
});

export async function listFoods(db: PrismaClient, userId: string): Promise<NutritionFood[]> {
  return (await db.nutritionFood.findMany({ where: { userId, deletedAt: null }, orderBy: [{ uses: "desc" }, { name: "asc" }], take: 5000 })).map(toFood);
}

/** Saves a food; the name must be new (case and spaces ignored), so the library never holds the same food twice. A recipe's values are worked out from its ingredients. */
export async function saveFood(db: PrismaClient, userId: string, id: string | null, input: FoodInput) {
  const nameKey = nameKeyOf(input.name);
  const clash = await db.nutritionFood.findFirst({ where: { userId, deletedAt: null, nameKey, ...(id ? { NOT: { id } } : {}) }, select: { id: true } });
  if (clash) throw new ExpenseError(`"${input.name.trim()}" is already in your library.`);
  let values = { calories: input.calories, protein: input.protein, carbs: input.carbs, fat: input.fat, fibre: input.fibre };
  if (input.source === "RECIPE" && input.ingredients) {
    if (id && input.ingredients.some((i) => i.foodId === id)) throw new ExpenseError("A recipe cannot contain itself.");
    const foods = await listFoods(db, userId);
    const { total, missing } = recipeNutrition(input.ingredients, foods);
    if (missing) throw new ExpenseError("An ingredient is no longer in your library.");
    // Values for the basis amount, from the whole batch (basis amount = how much of the batch the values are for, e.g. 1 serving of a 4-serving batch → set servings in the form).
    values = total;
  }
  const data = { name: input.name.trim(), nameKey, basisAmount: s(input.basisAmount), basisUnit: input.basisUnit, servingSize: input.servingSize === null ? null : s(input.servingSize), servingName: input.servingName || null, source: input.source, ingredients: input.source === "RECIPE" ? (input.ingredients ?? []) : undefined, calories: s(values.calories), protein: s(values.protein), carbs: s(values.carbs), fat: s(values.fat), fibre: s(values.fibre) };
  if (id) {
    const own = await db.nutritionFood.findFirst({ where: { id, userId, deletedAt: null }, select: { id: true } });
    if (!own) throw new ExpenseError("That food no longer exists.");
    await db.nutritionFood.update({ where: { id }, data });
    return { id };
  }
  return db.nutritionFood.create({ data: { userId, ...data }, select: { id: true } });
}

export async function deleteFood(db: PrismaClient, userId: string, id: string) {
  const own = await db.nutritionFood.findFirst({ where: { id, userId, deletedAt: null }, select: { id: true } });
  if (!own) throw new ExpenseError("That food no longer exists.");
  // Entries keep their own copy of the values, so past days do not change.
  await db.nutritionFood.update({ where: { id }, data: { deletedAt: new Date() } });
}

type EntryRow = { id: string; date: Date; sessionId: string; foodId: string | null; name: string; quantity: unknown; unit: string; servingSize: string | null; calories: unknown; protein: unknown; carbs: unknown; fat: unknown; fibre: unknown; valueSource: string; notes: string | null };
const toEntry = (e: EntryRow): CalorieEntry => ({ id: e.id, date: isoDate(e.date), sessionId: e.sessionId, foodId: e.foodId, name: e.name, quantity: n(e.quantity), unit: e.unit, servingSize: e.servingSize, calories: n(e.calories), protein: n(e.protein), carbs: n(e.carbs), fat: n(e.fat), fibre: n(e.fibre), valueSource: e.valueSource as ValueSource, notes: e.notes });

export async function listEntries(db: PrismaClient, userId: string, from: string, to: string): Promise<CalorieEntry[]> {
  return (await db.calorieEntry.findMany({ where: { userId, deletedAt: null, date: { gte: dbDate(from), lte: dbDate(to) } }, orderBy: [{ date: "asc" }, { createdAt: "asc" }], take: 5000 })).map(toEntry);
}

const entryData = (i: EntryInput) => ({ date: dbDate(i.date), sessionId: i.sessionId, foodId: i.foodId, name: i.name.trim(), quantity: s(i.quantity), unit: i.unit, servingSize: i.servingSize, calories: s(i.calories), protein: s(i.protein), carbs: s(i.carbs), fat: s(i.fat), fibre: s(i.fibre), valueSource: i.valueSource, notes: i.notes?.trim() || null });

export async function saveEntry(db: PrismaClient, userId: string, id: string | null, input: EntryInput) {
  if (input.foodId) {
    const food = await db.nutritionFood.findFirst({ where: { id: input.foodId, userId }, select: { id: true } });
    if (!food) throw new ExpenseError("That food is not in your library.");
  }
  if (id) {
    const own = await db.calorieEntry.findFirst({ where: { id, userId, deletedAt: null }, select: { id: true } });
    if (!own) throw new ExpenseError("That entry no longer exists.");
    await db.calorieEntry.update({ where: { id }, data: entryData(input) });
    return;
  }
  await db.$transaction([db.calorieEntry.create({ data: { userId, ...entryData(input) } }), ...(input.foodId ? [db.nutritionFood.update({ where: { id: input.foodId }, data: { uses: { increment: 1 } } })] : [])]);
}

export async function deleteEntry(db: PrismaClient, userId: string, id: string) {
  const own = await db.calorieEntry.findFirst({ where: { id, userId, deletedAt: null }, select: { id: true } });
  if (!own) throw new ExpenseError("That entry no longer exists.");
  await db.calorieEntry.update({ where: { id }, data: { deletedAt: new Date() } });
}

/** Copies a day's entries (or one session's) to another date. */
export async function copyEntries(db: PrismaClient, userId: string, from: string, to: string, sessionId: string | null) {
  const rows = await db.calorieEntry.findMany({ where: { userId, deletedAt: null, date: dbDate(from), ...(sessionId ? { sessionId } : {}) } });
  if (rows.length === 0) throw new ExpenseError("There is nothing to copy on that day.");
  await db.calorieEntry.createMany({ data: rows.map((r) => ({ userId, date: dbDate(to), sessionId: r.sessionId, foodId: r.foodId, name: r.name, quantity: r.quantity, unit: r.unit, servingSize: r.servingSize, calories: r.calories, protein: r.protein, carbs: r.carbs, fat: r.fat, fibre: r.fibre, valueSource: r.valueSource, notes: r.notes })) });
  return rows.length;
}
