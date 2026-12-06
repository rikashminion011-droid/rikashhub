import { isValidTime, istInstant } from "@/features/quick-pay/datetime";
import { parseAmountInput } from "@/lib/finance/money";
import { MAX_NOTES_LENGTH, MAX_PRICE_PAISE, isMeal, type Meal } from "./pricing";

/**
 * An amount typed by hand in Add Bulk, as paise. Empty means "work it out from the prices" (undefined); anything that is not a
 * plain amount between 0 and ₹1,00,000 is null (an error).
 */
export function bulkAmountPaise(text: string | undefined): number | undefined | null {
  if (text === undefined || text.trim() === "") return undefined;
  const paise = parseAmountInput(text);
  return paise === null || paise > MAX_PRICE_PAISE ? null : paise;
}

/** Add Bulk for food: one row per meal, each with its own date and time. Pure validation, no database. */

export const MAX_FOOD_BULK_ROWS = 500;

export interface FoodBulkRowInput {
  key: string;
  /** YYYY-MM-DD, in IST. */
  date: string;
  /** HH:mm, in IST. */
  time: string;
  meal: string;
  notes: string;
  /** An amount typed by hand; empty or missing means the price is worked out from Customize. */
  amount?: string;
}

export interface FoodBulkRowErrors {
  date?: string;
  time?: string;
  meal?: string;
  notes?: string;
  amount?: string;
}

export interface ValidFoodBulkRow {
  key: string;
  meal: Meal;
  notes: string;
  occurredAt: Date;
  /** The amount typed by hand, when there is one. */
  amountPaise?: number;
}

/** A row with no notes is an unused row and is skipped (the date, time and meal are always pre-filled). */
export const isBlankFoodBulkRow = (row: FoodBulkRowInput) => row.notes.trim() === "";

export function validateFoodBulkRow(row: FoodBulkRowInput, now: Date): { ok: true; value: ValidFoodBulkRow } | { ok: false; errors: FoodBulkRowErrors } {
  const errors: FoodBulkRowErrors = {};

  if (!isMeal(row.meal)) errors.meal = "Choose a meal.";

  const notes = row.notes.trim().replace(/[ \t]+/g, " ");
  if (notes.length === 0) errors.notes = "Enter what you had.";
  else if (notes.length > MAX_NOTES_LENGTH) errors.notes = `At most ${MAX_NOTES_LENGTH} characters.`;

  let occurredAt: Date | null = null;
  if (!isValidTime(row.time)) errors.time = "Choose a time.";
  try {
    occurredAt = istInstant(row.date, isValidTime(row.time) ? row.time : "00:00");
  } catch {
    errors.date = "Choose a valid date.";
  }
  if (!errors.date && !errors.time && occurredAt && occurredAt.getTime() > now.getTime() + 5 * 60_000) {
    errors.date = "The date and time cannot be in the future.";
  }

  const amountPaise = bulkAmountPaise(row.amount);
  if (amountPaise === null) errors.amount = "Enter the amount like 60 or 60.50.";

  if (Object.keys(errors).length > 0 || !occurredAt || amountPaise === null) return { ok: false, errors };
  return { ok: true, value: { key: row.key, meal: row.meal as Meal, notes, occurredAt, ...(amountPaise !== undefined ? { amountPaise } : {}) } };
}

/** Validates the whole sheet. Blank rows are skipped; every other row must be valid or nothing is saved. */
export function validateFoodBulk(
  rows: readonly FoodBulkRowInput[],
  now: Date,
): { ok: true; rows: ValidFoodBulkRow[] } | { ok: false; errors: Record<string, FoodBulkRowErrors>; message: string } {
  const filled = rows.filter((r) => !isBlankFoodBulkRow(r));
  if (filled.length === 0) return { ok: false, errors: {}, message: "Add at least one row with notes." };
  if (filled.length > MAX_FOOD_BULK_ROWS) return { ok: false, errors: {}, message: `Save at most ${MAX_FOOD_BULK_ROWS} rows at a time.` };

  const errors: Record<string, FoodBulkRowErrors> = {};
  const valid: ValidFoodBulkRow[] = [];
  for (const row of filled) {
    const result = validateFoodBulkRow(row, now);
    if (result.ok) valid.push(result.value);
    else errors[row.key] = result.errors;
  }
  const bad = Object.keys(errors).length;
  if (bad > 0) return { ok: false, errors, message: `${bad} row${bad === 1 ? " needs" : "s need"} fixing before anything is saved.` };
  return { ok: true, rows: valid };
}
