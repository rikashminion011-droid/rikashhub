import type { PrismaClient } from "@/generated/prisma/client";
import { ExpenseError } from "@/features/expenses/server/service";
import { istDateOf, istInstant, monthBounds, rangeToInstants } from "@/features/quick-pay/datetime";
import { paiseToDecimalString, toPaise } from "@/lib/finance/money";
import { DEFAULT_CONFIG, entryCost, profileConfigSchema, type FoodProfile, type ProfileEntry, type ProfileInput } from "../model";

export async function listProfiles(db: PrismaClient, userId: string): Promise<FoodProfile[]> {
  const rows = await db.foodProfile.findMany({ where: { userId, deletedAt: null }, orderBy: [{ position: "asc" }, { createdAt: "asc" }] });
  return rows.map((r) => {
    const parsed = profileConfigSchema.safeParse(r.config);
    return { id: r.id, name: r.name, config: parsed.success ? parsed.data : DEFAULT_CONFIG, hidden: r.hidden };
  });
}

async function own(db: PrismaClient, userId: string, id: string) {
  const p = await db.foodProfile.findFirst({ where: { id, userId, deletedAt: null } });
  if (!p) throw new ExpenseError("That profile no longer exists.");
  return p;
}

export async function saveProfile(db: PrismaClient, userId: string, id: string | null, input: ProfileInput) {
  const clash = await db.foodProfile.findFirst({ where: { userId, deletedAt: null, name: { equals: input.name.trim(), mode: "insensitive" }, ...(id ? { NOT: { id } } : {}) }, select: { id: true } });
  if (clash) throw new ExpenseError("A profile with that name already exists.");
  if (["monthly food tracking", "monthly subscription"].includes(input.name.trim().toLowerCase())) throw new ExpenseError("That name belongs to the built-in Monthly Subscription profile.");
  if (id) {
    await own(db, userId, id);
    await db.foodProfile.update({ where: { id }, data: { name: input.name.trim(), config: input.config } });
    return { id };
  }
  const last = await db.foodProfile.aggregate({ where: { userId, deletedAt: null }, _max: { position: true } });
  return db.foodProfile.create({ data: { userId, name: input.name.trim(), config: input.config, position: (last._max.position ?? -1) + 1 }, select: { id: true } });
}

export async function setProfileHidden(db: PrismaClient, userId: string, id: string, hidden: boolean) {
  await own(db, userId, id);
  await db.foodProfile.update({ where: { id }, data: { hidden } });
}

export async function deleteProfile(db: PrismaClient, userId: string, id: string) {
  await own(db, userId, id);
  const now = new Date();
  await db.$transaction([db.foodProfileEntry.updateMany({ where: { userId, profileId: id, deletedAt: null }, data: { deletedAt: now } }), db.foodProfile.update({ where: { id }, data: { deletedAt: now } })]);
}

export async function monthEntries(db: PrismaClient, userId: string, profileId: string, month: string): Promise<ProfileEntry[]> {
  const bounds = monthBounds(month);
  if (!bounds) throw new ExpenseError("Choose a month.");
  const rows = await db.foodProfileEntry.findMany({ where: { userId, profileId, deletedAt: null, occurredAt: rangeToInstants(bounds.from, bounds.to) }, orderBy: { occurredAt: "asc" } });
  return rows.map((r) => ({ id: r.id, mealId: r.mealId, date: istDateOf(r.occurredAt), amountPaise: toPaise(String(r.amount)), covered: r.covered, notes: r.notes }));
}

/** Ticks a meal on a date (at its price, or covered by the subscription), or unticks it when already there. */
export async function toggleMeal(db: PrismaClient, userId: string, profileId: string, date: string, mealId: string) {
  const p = await own(db, userId, profileId);
  const config = profileConfigSchema.parse(p.config);
  if (!config.meals.some((m) => m.id === mealId)) throw new ExpenseError("That meal is not in this profile.");
  const existing = await db.foodProfileEntry.findFirst({ where: { userId, profileId, mealId, deletedAt: null, occurredAt: rangeToInstants(date, date) } });
  if (existing) {
    await db.foodProfileEntry.update({ where: { id: existing.id }, data: { deletedAt: new Date() } });
    return;
  }
  const cost = entryCost(config, mealId, date);
  await db.foodProfileEntry.create({ data: { userId, profileId, mealId, occurredAt: istInstant(date, "12:00"), amount: paiseToDecimalString(cost.amountPaise), covered: cost.covered } });
}

/**
 * Saves a meal from Quick Entry into a profile: on that date, for that meal slot, with what was eaten and its amount (the
 * profile's price, or nothing when the subscription covers it, unless an amount is typed). A second save of the same slot on
 * the same day changes the one already there.
 */
export async function recordMeal(db: PrismaClient, userId: string, profileId: string, date: string, mealId: string, notes: string, amountPaise: number | null) {
  const p = await own(db, userId, profileId);
  const config = profileConfigSchema.parse(p.config);
  if (!config.meals.some((m) => m.id === mealId)) throw new ExpenseError("That meal is not in this profile.");
  const cost = entryCost(config, mealId, date);
  const amount = paiseToDecimalString(amountPaise ?? cost.amountPaise);
  const covered = amountPaise === null ? cost.covered : false;
  const existing = await db.foodProfileEntry.findFirst({ where: { userId, profileId, mealId, deletedAt: null, occurredAt: rangeToInstants(date, date) } });
  if (existing) return db.foodProfileEntry.update({ where: { id: existing.id }, data: { amount, notes: notes.trim(), covered }, select: { id: true, amount: true } });
  return db.foodProfileEntry.create({ data: { userId, profileId, mealId, occurredAt: istInstant(date, "12:00"), amount, notes: notes.trim(), covered }, select: { id: true, amount: true } });
}

export async function setEntryAmount(db: PrismaClient, userId: string, id: string, amountPaise: number, notes: string) {
  const e = await db.foodProfileEntry.findFirst({ where: { id, userId, deletedAt: null } });
  if (!e) throw new ExpenseError("That meal no longer exists.");
  await db.foodProfileEntry.update({ where: { id }, data: { amount: paiseToDecimalString(amountPaise), notes: notes.trim() } });
}
