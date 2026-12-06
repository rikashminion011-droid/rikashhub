import { z } from "zod";
import { label, labelListSchema } from "@/features/life/labels";

/**
 * Calories. Foods in your own Food & Nutrition Library hold their nutrition for a basis amount (100 g, 100 ml, 1 piece…). An
 * entry eaten in a meal session works its values out from the library (CALCULATED); any value you type yourself makes it MANUAL.
 * No food values are built in: they come only from what you enter, so nothing is guessed.
 */

export const NUTRIENTS = ["calories", "protein", "carbs", "fat", "fibre"] as const;
export type Nutrient = (typeof NUTRIENTS)[number];
export const NUTRIENT_LABEL: Record<Nutrient, string> = { calories: "Calories", protein: "Protein", carbs: "Carbs", fat: "Fat", fibre: "Fibre" };
export const NUTRIENT_UNIT: Record<Nutrient, string> = { calories: "kcal", protein: "g", carbs: "g", fat: "g", fibre: "g" };
export type Nutrition = Record<Nutrient, number>;
export const ZERO: Nutrition = { calories: 0, protein: 0, carbs: 0, fat: 0, fibre: 0 };

export const FOOD_SOURCES = ["MANUAL", "VERIFIED", "RECIPE"] as const;
export type FoodSource = (typeof FOOD_SOURCES)[number];
export const FOOD_SOURCE_LABEL: Record<FoodSource, string> = { MANUAL: "Entered by you", VERIFIED: "Checked against a label", RECIPE: "Recipe" };
export const VALUE_SOURCES = ["CALCULATED", "ESTIMATED", "MANUAL"] as const;
export type ValueSource = (typeof VALUE_SOURCES)[number];

const num = (max: number) => z.number().min(0).max(max);

export const caloriesSchema = z.object({
  sessions: labelListSchema([label("breakfast", "Breakfast", "#f59e0b"), label("morning-snack", "Morning Snack", "#84cc16"), label("lunch", "Lunch", "#ef4444"), label("evening-snack", "Evening Snack", "#06b6d4"), label("dinner", "Dinner", "#8b5cf6")]),
  units: z.array(z.string().trim().min(1).max(20)).min(1).max(30).default(["g", "ml", "piece", "serving", "cup", "tbsp", "tsp", "slice"]),
  targets: z.object({ calories: num(20000).default(2000), protein: num(1000).default(0), carbs: num(2000).default(0), fat: num(1000).default(0), fibre: num(500).default(0) }).default({ calories: 2000, protein: 0, carbs: 0, fat: 0, fibre: 0 }),
  showMacros: z.boolean().default(true),
  /** Days in the date cards strip. */
  stripDays: z.union([z.literal(7), z.literal(14)]).default(7),
});
export type CaloriesSettings = z.infer<typeof caloriesSchema>;

export interface Ingredient {
  foodId: string;
  /** In that food's basis unit. */
  amount: number;
}

export interface NutritionFood extends Nutrition {
  id: string;
  name: string;
  basisAmount: number;
  basisUnit: string;
  servingSize: number | null;
  servingName: string | null;
  source: FoodSource;
  ingredients: Ingredient[] | null;
  uses: number;
}

export interface CalorieEntry extends Nutrition {
  id: string;
  date: string;
  sessionId: string;
  foodId: string | null;
  name: string;
  quantity: number;
  unit: string;
  servingSize: string | null;
  valueSource: ValueSource;
  notes: string | null;
}

const round = (n: number) => Math.round(n * 100) / 100;

/**
 * The nutrition of `quantity` `unit` of a food: by its basis unit, or by servings when it has a serving size. Null when the
 * unit cannot be converted (then the values must be typed).
 */
export function nutritionFor(food: Pick<NutritionFood, NutritionKeys | "basisAmount" | "basisUnit" | "servingSize" | "servingName">, quantity: number, unit: string): Nutrition | null {
  if (!(quantity > 0) || food.basisAmount <= 0) return null;
  let basisQty: number | null = null;
  if (unit.toLowerCase() === food.basisUnit.toLowerCase()) basisQty = quantity;
  else if (food.servingSize && (unit === "serving" || (food.servingName && unit.toLowerCase() === food.servingName.toLowerCase()))) basisQty = quantity * food.servingSize;
  if (basisQty === null) return null;
  const f = basisQty / food.basisAmount;
  return { calories: round(food.calories * f), protein: round(food.protein * f), carbs: round(food.carbs * f), fat: round(food.fat * f), fibre: round(food.fibre * f) };
}
type NutritionKeys = Nutrient;

/** The units a food can be entered in. */
export const unitsOf = (food: Pick<NutritionFood, "basisUnit" | "servingSize" | "servingName">) => [food.basisUnit, ...(food.servingSize ? [food.servingName || "serving"] : [])];

export const addUp = (list: readonly Partial<Nutrition>[]): Nutrition => list.reduce<Nutrition>((t, n) => ({ calories: round(t.calories + (n.calories ?? 0)), protein: round(t.protein + (n.protein ?? 0)), carbs: round(t.carbs + (n.carbs ?? 0)), fat: round(t.fat + (n.fat ?? 0)), fibre: round(t.fibre + (n.fibre ?? 0)) }), { ...ZERO });

/** A recipe's nutrition from its ingredients (each in its food's basis unit), for its whole batch. Unknown foods are skipped. */
export function recipeNutrition(ingredients: readonly Ingredient[], foods: readonly NutritionFood[]): { total: Nutrition; missing: number } {
  let missing = 0;
  const parts = ingredients.map((i) => {
    const f = foods.find((x) => x.id === i.foodId);
    const n = f ? nutritionFor(f, i.amount, f.basisUnit) : null;
    if (!n) missing++;
    return n ?? ZERO;
  });
  return { total: addUp(parts), missing };
}

/** A key for spotting the same food twice ("Brown Rice " = "brown rice"). */
export const nameKeyOf = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");

const nutrition = { calories: num(100000), protein: num(10000), carbs: num(10000), fat: num(10000), fibre: num(10000) };

export const foodInputSchema = z
  .object({
    name: z.string().trim().min(1, "Name the food.").max(200),
    basisAmount: z.number().positive("Enter the amount the values are for.").max(100000),
    basisUnit: z.string().trim().min(1).max(20),
    servingSize: z.number().positive().max(100000).nullable(),
    servingName: z.string().trim().max(40).nullable(),
    source: z.enum(FOOD_SOURCES),
    ingredients: z.array(z.object({ foodId: z.uuid(), amount: z.number().positive().max(100000) })).max(100).nullable(),
    ...nutrition,
  })
  .refine((f) => f.source !== "RECIPE" || (f.ingredients?.length ?? 0) > 0, { message: "A recipe needs at least one ingredient.", path: ["ingredients"] });
export type FoodInput = z.infer<typeof foodInputSchema>;

export const entryInputSchema = z.object({
  date: z.iso.date(),
  sessionId: z.string().min(1).max(40),
  foodId: z.uuid().nullable(),
  name: z.string().trim().min(1, "Name what you ate.").max(200),
  quantity: z.number().positive("Enter how much.").max(100000),
  unit: z.string().trim().min(1).max(20),
  servingSize: z.string().max(60).nullable(),
  valueSource: z.enum(VALUE_SOURCES),
  notes: z.string().max(1000).nullable(),
  ...nutrition,
});
export type EntryInput = z.infer<typeof entryInputSchema>;
