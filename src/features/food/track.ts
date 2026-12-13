import { z } from "zod";
import { istDateOf } from "@/features/quick-pay/datetime";
import { datesBetween, type GridDay, type GridEntry } from "./grid";
import { MEALS, foodKey, type Meal } from "./pricing";

/**
 * Settings › Food › Monthly Food Tracking: the name of the built-in profile, the word shown for a meal not eaten (Nil), meals that
 * are Nil by default on some weekdays ("every Monday: Tiffin and Dinner"), and which days the page shows. Saved entries are not
 * changed by any of it: a meal not eaten is still stored as "Nil" with no amount, so the totals and the report never move.
 */

export const WEEKDAY_LABEL = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
const meal = z.enum(MEALS as unknown as [Meal, ...Meal[]]);

export const defaultNilRuleSchema = z.object({
  id: z.string().min(1).max(40),
  /** 0 = Sunday … 6 = Saturday. */
  weekday: z.number().int().min(0).max(6),
  meals: z.array(meal).min(1, "Pick at least one meal.").max(3),
});
export type DefaultNilRule = z.infer<typeof defaultNilRuleSchema>;

export const foodTrackSchema = z.object({
  /** What the built-in profile (the day-by-day records from Quick Entry) is called. */
  builtInName: z.string().trim().min(1, "Name the profile.").max(60).default("Monthly Subscription"),
  /** The word for a meal that was not eaten. */
  nilLabel: z.string().trim().min(1, "Type a word for a meal not eaten.").max(20).default("Nil"),
  defaultNil: z.array(defaultNilRuleSchema).max(21).default([]),
  /** Every day of the period, even one with nothing saved (shown with "-"). Off: only days with a record. */
  showAllDays: z.boolean().default(false),
  hiddenWeekdays: z.array(z.number().int().min(0).max(6)).max(7).default([]),
  hiddenDates: z.array(z.iso.date()).max(400).default([]),
});
export type FoodTrackSettings = z.infer<typeof foodTrackSchema>;
export const DEFAULT_FOOD_TRACK: FoodTrackSettings = foodTrackSchema.parse({});

const weekdayOf = (date: string) => new Date(`${date}T00:00:00.000Z`).getUTCDay();

/** Whether the label typed means a meal not eaten: "Nil" always does, and so does your own word for it. */
export const isNilWord = (notes: string, label: string) => {
  const k = foodKey(notes);
  return k === "nil" || (label.trim() !== "" && k === foodKey(label));
};
/** Notes as they are saved: your word for Nil is saved as "Nil", so the records stay the same whatever the word. */
export const canonicalNotes = (notes: string, label: string) => (isNilWord(notes, label) ? "Nil" : notes);

/** The meals that are Nil by default on a date. */
export function defaultNilMeals(date: string, rules: readonly DefaultNilRule[]): Set<Meal> {
  const day = weekdayOf(date);
  return new Set(rules.filter((r) => r.weekday === day).flatMap((r) => r.meals));
}

export const isHiddenDay = (date: string, s: Pick<FoodTrackSettings, "hiddenWeekdays" | "hiddenDates">) => s.hiddenWeekdays.includes(weekdayOf(date)) || s.hiddenDates.includes(date);

/**
 * The days the page and the report show, from the days with records: empty days added when every day is shown, an empty meal
 * filled with Nil where a default-Nil rule says so (up to today), and hidden days taken out. A day with a paid meal is never
 * hidden, so the total always matches the days shown.
 */
export function arrangeDays(days: readonly GridDay[], from: string, to: string, s: FoodTrackSettings, today = istDateOf(new Date())): GridDay[] {
  const desc = days.length > 1 && days[0]!.date > days.at(-1)!.date;
  const byDate = new Map(days.map((d) => [d.date, d]));
  const last = to < today ? to : today;
  const dates = new Set(days.map((d) => d.date));
  if (from <= last) {
    for (const date of datesBetween(from, last)) if (s.showAllDays || defaultNilMeals(date, s.defaultNil).size > 0) dates.add(date);
  }
  const out: GridDay[] = [];
  for (const date of [...dates].sort()) {
    const base = byDate.get(date) ?? { date, cells: { TIFFIN: [], LUNCH: [], DINNER: [] }, totalPaise: 0 };
    const cells = { TIFFIN: [...base.cells.TIFFIN], LUNCH: [...base.cells.LUNCH], DINNER: [...base.cells.DINNER] };
    if (date <= today) {
      for (const m of defaultNilMeals(date, s.defaultNil)) {
        if (cells[m].length === 0) cells[m].push({ id: `auto:${date}:${m}`, meal: m, notes: "Nil", amountPaise: 0, nil: true, occurredAt: `${date}T00:00:00.000Z`, auto: true } satisfies GridEntry);
      }
    }
    const day = { ...base, cells };
    if (isHiddenDay(date, s) && day.totalPaise === 0) continue;
    out.push(day);
  }
  return desc ? out.reverse() : out;
}

/** Display text of a Nil entry. */
export const nilText = (entry: Pick<GridEntry, "nil" | "notes">, label: string) => (entry.nil ? label : entry.notes);
