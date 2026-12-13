"use server";

import { z } from "zod";
import { parseOr, runLife, type LifeContext, type LifeResult } from "@/features/life/server";
import { profileInputSchema, type FoodProfile, type ProfileEntry } from "./model";
import { toPaise } from "@/lib/finance/money";
import { deleteProfile, listProfiles, monthEntries, recordMeal, saveProfile, setEntryAmount, setProfileHidden, toggleMeal } from "./server/service";

const PATHS = ["/food", "/calendar", "/dashboard"];
const id = z.uuid();
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
export interface ProfilesData {
  profiles: FoodProfile[];
  entries: ProfileEntry[];
}
type Res = Promise<LifeResult<{ data: ProfilesData }>>;

async function load(ctx: Pick<LifeContext, "db" | "user">, profileId: string | null, m: string): Promise<{ data: ProfilesData }> {
  const profiles = await listProfiles(ctx.db, ctx.user.id);
  const pid = profileId && profiles.some((p) => p.id === profileId) ? profileId : null;
  return { data: { profiles, entries: pid ? await monthEntries(ctx.db, ctx.user.id, pid, m) : [] } };
}
const view = z.object({ profileId: id.nullable(), month });

export async function profilesAction(raw: unknown): Res {
  return runLife("food profiles list", [], async (ctx) => {
    const v = parseOr(view, raw);
    return load(ctx, v.profileId, v.month);
  });
}

export async function saveProfileAction(raw: unknown): Promise<LifeResult<{ data: ProfilesData; savedId: string }>> {
  return runLife("food profiles save", PATHS, async (ctx) => {
    const v = parseOr(z.object({ editId: id.nullable(), profile: profileInputSchema, month }), raw, "Check the profile.");
    const saved = await saveProfile(ctx.db, ctx.user.id, v.editId, v.profile);
    return { ...(await load(ctx, saved.id, v.month)), savedId: saved.id };
  });
}

export async function profileHiddenAction(raw: unknown): Res {
  return runLife("food profiles hide", PATHS, async (ctx) => {
    const v = parseOr(view.extend({ hidden: z.boolean(), targetId: id }), raw);
    await setProfileHidden(ctx.db, ctx.user.id, v.targetId, v.hidden);
    return load(ctx, v.profileId, v.month);
  });
}

export async function deleteProfileAction(raw: unknown): Res {
  return runLife("food profiles delete", PATHS, async (ctx) => {
    const v = parseOr(view.extend({ targetId: id }), raw);
    await deleteProfile(ctx.db, ctx.user.id, v.targetId);
    return load(ctx, null, v.month);
  });
}

export async function toggleMealAction(raw: unknown): Res {
  return runLife("food profiles tick", PATHS, async (ctx) => {
    const v = parseOr(z.object({ profileId: id, month, date: z.iso.date(), mealId: z.string().min(1).max(40) }), raw);
    await toggleMeal(ctx.db, ctx.user.id, v.profileId, v.date, v.mealId);
    return load(ctx, v.profileId, v.month);
  });
}

export async function entryAmountAction(raw: unknown): Res {
  return runLife("food profiles amount", PATHS, async (ctx) => {
    const v = parseOr(z.object({ profileId: id, month, entryId: id, amount: z.number().int().min(0).max(10_000_000), notes: z.string().max(500) }), raw);
    await setEntryAmount(ctx.db, ctx.user.id, v.entryId, v.amount, v.notes);
    return load(ctx, v.profileId, v.month);
  });
}

/** The profiles, for Quick Entry's Food Entry dropdown (no entries). */
export async function listFoodProfilesAction(): Promise<LifeResult<{ profiles: FoodProfile[] }>> {
  return runLife("food profiles", [], async (ctx) => ({ profiles: (await listProfiles(ctx.db, ctx.user.id)).filter((p) => !p.hidden) }));
}

/** A meal saved from Quick Entry into a profile. */
export async function recordProfileMealAction(raw: unknown): Promise<LifeResult<{ amountPaise: number }>> {
  return runLife("food profiles record", PATHS, async (ctx) => {
    const v = parseOr(z.object({ profileId: id, date: z.iso.date(), mealId: z.string().min(1).max(40), notes: z.string().max(500), amount: z.number().int().min(0).max(10_000_000).nullable() }), raw, "Check the meal.");
    const saved = await recordMeal(ctx.db, ctx.user.id, v.profileId, v.date, v.mealId, v.notes, v.amount);
    return { amountPaise: toPaise(String(saved.amount)) };
  });
}
