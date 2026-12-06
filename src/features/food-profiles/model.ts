import { z } from "zod";

/**
 * Food tracking profiles: besides the built-in Monthly Food Tracking, any number of profiles (a hotel, office food, a tiffin
 * subscription…), each with its own meal types and prices. A subscription profile charges a fixed amount per month or week,
 * and the meals it covers cost nothing extra; other meals are paid at their price.
 */

export const mealTypeSchema = z.object({
  id: z.string().min(1).max(40),
  name: z.string().trim().min(1, "Name the meal.").max(40),
  /** Price in paise. */
  price: z.number().int().min(0).max(10_000_000),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#7c3aed"),
  enabled: z.boolean().default(true),
});
export type MealType = z.infer<typeof mealTypeSchema>;

export const profileConfigSchema = z.object({
  meals: z
    .array(mealTypeSchema)
    .min(1, "Add at least one meal type.")
    .max(30)
    .refine((l) => new Set(l.map((m) => m.id)).size === l.length, "Each meal needs its own id.")
    .refine((l) => new Set(l.map((m) => m.name.toLowerCase())).size === l.length, "Two meals have the same name."),
  subscription: z
    .object({
      enabled: z.boolean(),
      /** Paise per period. */
      amount: z.number().int().min(0).max(100_000_000),
      period: z.enum(["MONTHLY", "WEEKLY"]),
      startDate: z.iso.date().nullable(),
      /** Meal types the subscription pays for. */
      covers: z.array(z.string().max(40)).max(30),
    })
    .default({ enabled: false, amount: 0, period: "MONTHLY", startDate: null, covers: [] }),
  notes: z.string().max(2000).default(""),
});
export type ProfileConfig = z.infer<typeof profileConfigSchema>;

export const profileInputSchema = z.object({ name: z.string().trim().min(1, "Name the profile.").max(80), config: profileConfigSchema });
export type ProfileInput = z.infer<typeof profileInputSchema>;

export interface FoodProfile {
  id: string;
  name: string;
  config: ProfileConfig;
  hidden: boolean;
}

export interface ProfileEntry {
  id: string;
  mealId: string;
  /** IST date. */
  date: string;
  amountPaise: number;
  covered: boolean;
  notes: string;
}

export const DEFAULT_CONFIG: ProfileConfig = {
  meals: [
    { id: "breakfast", name: "Breakfast", price: 0, color: "#f59e0b", enabled: true },
    { id: "lunch", name: "Lunch", price: 0, color: "#ef4444", enabled: true },
    { id: "dinner", name: "Dinner", price: 0, color: "#8b5cf6", enabled: true },
  ],
  subscription: { enabled: false, amount: 0, period: "MONTHLY", startDate: null, covers: [] },
  notes: "",
};

/** Whether the subscription pays for this meal on this date. */
export const isCovered = (config: ProfileConfig, mealId: string, date: string) => config.subscription.enabled && config.subscription.covers.includes(mealId) && (!config.subscription.startDate || date >= config.subscription.startDate);

/** What a new tick costs: nothing when the subscription covers it, else the meal's price. */
export function entryCost(config: ProfileConfig, mealId: string, date: string): { amountPaise: number; covered: boolean } {
  if (isCovered(config, mealId, date)) return { amountPaise: 0, covered: true };
  return { amountPaise: config.meals.find((m) => m.id === mealId)?.price ?? 0, covered: false };
}

/** Weeks (Monday-started) touching a month, for a weekly subscription's charge in that month (by days in the month). */
function weeklyShare(month: string, start: string | null): number {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  let counted = 0;
  for (let d = 1; d <= days; d++) {
    const date = `${month}-${String(d).padStart(2, "0")}`;
    if (!start || date >= start) counted++;
  }
  return counted / 7;
}

export interface MonthSummary {
  meals: { id: string; name: string; count: number; paidPaise: number; covered: number }[];
  paidPaise: number;
  subscriptionPaise: number;
  totalPaise: number;
  mealCount: number;
  /** Total ÷ meals eaten. */
  perMealPaise: number | null;
}

/** The month's totals: meals by type, what was paid per meal, the subscription charge, and the cost per meal overall. */
export function monthSummary(config: ProfileConfig, entries: readonly ProfileEntry[], month: string): MonthSummary {
  const inMonth = entries.filter((e) => e.date.startsWith(month));
  const meals = config.meals.map((m) => {
    const list = inMonth.filter((e) => e.mealId === m.id);
    return { id: m.id, name: m.name, count: list.length, paidPaise: list.reduce((s, e) => s + e.amountPaise, 0), covered: list.filter((e) => e.covered).length };
  });
  const paidPaise = inMonth.reduce((s, e) => s + e.amountPaise, 0);
  const sub = config.subscription;
  const started = !sub.startDate || sub.startDate.slice(0, 7) <= month;
  const subscriptionPaise = !sub.enabled || !started ? 0 : sub.period === "MONTHLY" ? sub.amount : Math.round(sub.amount * weeklyShare(month, sub.startDate && sub.startDate.slice(0, 7) === month ? sub.startDate : null));
  const totalPaise = paidPaise + subscriptionPaise;
  return { meals, paidPaise, subscriptionPaise, totalPaise, mealCount: inMonth.length, perMealPaise: inMonth.length ? Math.round(totalPaise / inMonth.length) : null };
}
