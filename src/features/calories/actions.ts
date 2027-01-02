"use server";

import { z } from "zod";
import { ExpenseError } from "@/features/expenses/server/service";
import { parseOr, runLife, type LifeResult } from "@/features/life/server";
import { entryInputSchema, foodInputSchema, type CalorieEntry, type NutritionFood } from "./model";
import { readFoodPhoto, type PhotoFood } from "./server/photo";
import { RateLimiter } from "@/lib/security/rate-limit";
import { copyEntries, deleteEntry, deleteFood, listEntries, listFoods, saveEntry, saveFood } from "./server/service";

const PATHS = ["/calories", "/calendar"];
const id = z.uuid();
const range = z.object({ from: z.iso.date(), to: z.iso.date() });
export interface CaloriesData {
  entries: CalorieEntry[];
  foods: NutritionFood[];
}
type Res = Promise<LifeResult<{ data: CaloriesData }>>;
const load = async (ctx: { db: Parameters<typeof listFoods>[0]; user: { id: string } }, r: { from: string; to: string }) => ({ data: { entries: await listEntries(ctx.db, ctx.user.id, r.from, r.to), foods: await listFoods(ctx.db, ctx.user.id) } });

export async function caloriesAction(raw: unknown): Res {
  return runLife("calories list", [], async (ctx) => load(ctx, parseOr(range, raw)));
}

export async function saveFoodAction(raw: unknown): Res {
  return runLife("calories food", PATHS, async (ctx) => {
    const v = parseOr(z.object({ foodId: id.nullable(), food: foodInputSchema, range }), raw, "Check the food.");
    await saveFood(ctx.db, ctx.user.id, v.foodId, v.food);
    return load(ctx, v.range);
  });
}

export async function deleteFoodAction(raw: unknown): Res {
  return runLife("calories food delete", PATHS, async (ctx) => {
    const v = parseOr(z.object({ foodId: id, range }), raw);
    await deleteFood(ctx.db, ctx.user.id, v.foodId);
    return load(ctx, v.range);
  });
}

export async function saveEntryAction(raw: unknown): Res {
  return runLife("calories entry", PATHS, async (ctx) => {
    const v = parseOr(z.object({ entryId: id.nullable(), entry: entryInputSchema, range }), raw, "Check the entry.");
    if (!ctx.settings.calories.sessions.some((s) => s.id === v.entry.sessionId)) throw new ExpenseError("That meal session is not in Settings.");
    await saveEntry(ctx.db, ctx.user.id, v.entryId, v.entry);
    return load(ctx, v.range);
  });
}

const photos = new RateLimiter(10, 60_000);
/** What is on the plate in a photo. Nothing is saved, and the photo is not kept. */
export async function readPhotoAction(form: FormData): Promise<LifeResult<{ foods: PhotoFood[] }>> {
  return runLife("calories photo", [], async (ctx) => {
    if (!photos.check(ctx.user.id).allowed) throw new ExpenseError("Too many photos at once. Wait a minute.");
    const photo = parseOr(z.instanceof(File), form.get("photo"), "Choose a photo.");
    if (photo.size > 3_500_000) throw new ExpenseError("That photo is too large.");
    return { foods: await readFoodPhoto({ mime: photo.type, bytes: new Uint8Array(await photo.arrayBuffer()) }) };
  });
}

export async function savePhotoFoodsAction(raw: unknown): Res {
  return runLife("calories photo save", PATHS, async (ctx) => {
    const v = parseOr(z.object({ entries: z.array(entryInputSchema).min(1).max(20), range }), raw, "Check the foods.");
    if (v.entries.some((e) => !ctx.settings.calories.sessions.some((s) => s.id === e.sessionId))) throw new ExpenseError("That meal session is not in Settings.");
    for (const entry of v.entries) await saveEntry(ctx.db, ctx.user.id, null, entry);
    return load(ctx, v.range);
  });
}

export async function deleteEntryAction(raw: unknown): Res {
  return runLife("calories entry delete", PATHS, async (ctx) => {
    const v = parseOr(z.object({ entryId: id, range }), raw);
    await deleteEntry(ctx.db, ctx.user.id, v.entryId);
    return load(ctx, v.range);
  });
}

export async function copyEntriesAction(raw: unknown): Res {
  return runLife("calories copy", PATHS, async (ctx) => {
    const v = parseOr(z.object({ from: z.iso.date(), to: z.iso.date(), sessionId: z.string().max(40).nullable(), range }), raw);
    await copyEntries(ctx.db, ctx.user.id, v.from, v.to, v.sessionId);
    return load(ctx, v.range);
  });
}
