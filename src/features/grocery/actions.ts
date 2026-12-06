"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ExpenseError, ensureUserSetup } from "@/features/expenses/server/service";
import { getSettings } from "@/features/quick-pay/server/prefs";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";
import { RateLimiter } from "@/lib/security/rate-limit";
import { checkGroceryInput, type GroceryInput } from "./model";
import { addGroceryItems, copyGroceryItems, deleteGroceryItems, listGrocery, reorderGrocery, setGroceryStatus, updateGroceryItem, type GroceryItem } from "./server/service";

export type GroceryResult<T = object> = ({ ok: true } & T) | { ok: false; error: string; rowErrors?: Record<number, Partial<Record<keyof GroceryInput, string>>> };

const writeLimiter = new RateLimiter(240, 60_000);
const GENERIC_ERROR = "Something went wrong and nothing was saved. Please try again.";

async function context() {
  const user = await requireUser();
  if (!writeLimiter.check(user.id).allowed) throw new ExpenseError("You are doing that too quickly. Wait a moment and try again.");
  const db = getPrisma();
  await ensureUserSetup(db, user);
  return { user, db, settings: (await getSettings(db, user.id)).grocery };
}

function failure(error: unknown, label: string): { ok: false; error: string } {
  if (error instanceof ExpenseError) return { ok: false, error: error.message };
  if (error instanceof Error && String((error as { digest?: unknown }).digest ?? "").startsWith("NEXT_REDIRECT")) throw error;
  console.error(`[grocery] ${label} failed`, error);
  return { ok: false, error: GENERIC_ERROR };
}

const refresh = () => revalidatePath("/grocery");

const id = z.uuid();
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const input = z.object({
  name: z.string().max(200),
  quantity: z.string().max(20),
  unitId: z.string().max(40).nullable(),
  unitOther: z.string().max(100),
  rate: z.string().max(20),
  total: z.string().max(20),
  notes: z.string().max(1000),
  place: z.string().max(200),
  statusId: z.string().max(40),
});

async function listed(db: Awaited<ReturnType<typeof context>>["db"], userId: string, m: string) {
  return { items: await listGrocery(db, userId, m) };
}

export async function addGroceryAction(raw: unknown): Promise<GroceryResult<{ items: GroceryItem[] }>> {
  try {
    const parsed = z.object({ month, rows: z.array(input).min(1).max(300) }).safeParse(raw);
    if (!parsed.success) return { ok: false, error: "Those items could not be read." };
    const { user, db, settings } = await context();
    const rowErrors: Record<number, Partial<Record<keyof GroceryInput, string>>> = {};
    const values = parsed.data.rows.map((row, i) => {
      const checked = checkGroceryInput(row, settings);
      if (!checked.ok) rowErrors[i] = checked.errors;
      return checked.ok ? checked.value : null;
    });
    if (Object.keys(rowErrors).length > 0) return { ok: false, error: "Fix the highlighted rows; nothing was saved.", rowErrors };
    await addGroceryItems(db, user.id, parsed.data.month, values.filter((v) => v !== null));
    refresh();
    return { ok: true, ...(await listed(db, user.id, parsed.data.month)) };
  } catch (error) {
    return failure(error, "add");
  }
}

export async function updateGroceryAction(raw: unknown): Promise<GroceryResult<{ items: GroceryItem[] }>> {
  try {
    const parsed = z.object({ id, month, row: input }).safeParse(raw);
    if (!parsed.success) return { ok: false, error: "That item could not be read." };
    const { user, db, settings } = await context();
    const checked = checkGroceryInput(parsed.data.row, settings);
    if (!checked.ok) return { ok: false, error: Object.values(checked.errors)[0] ?? "Check the item.", rowErrors: { 0: checked.errors } };
    await updateGroceryItem(db, user.id, parsed.data.id, checked.value);
    refresh();
    return { ok: true, ...(await listed(db, user.id, parsed.data.month)) };
  } catch (error) {
    return failure(error, "update");
  }
}

export async function setGroceryStatusAction(raw: unknown): Promise<GroceryResult<{ items: GroceryItem[] }>> {
  try {
    const parsed = z.object({ ids: z.array(id).min(1).max(500), month, statusId: z.string().max(40) }).safeParse(raw);
    if (!parsed.success) return { ok: false, error: "Choose the items and a status." };
    const { user, db, settings } = await context();
    if (!settings.statuses.some((s) => s.id === parsed.data.statusId)) return { ok: false, error: "That status is no longer in Settings." };
    await setGroceryStatus(db, user.id, parsed.data.ids, parsed.data.statusId);
    refresh();
    return { ok: true, ...(await listed(db, user.id, parsed.data.month)) };
  } catch (error) {
    return failure(error, "status");
  }
}

export async function deleteGroceryAction(raw: unknown): Promise<GroceryResult<{ items: GroceryItem[] }>> {
  try {
    const parsed = z.object({ ids: z.array(id).min(1).max(500), month }).safeParse(raw);
    if (!parsed.success) return { ok: false, error: "Choose the items to delete." };
    const { user, db } = await context();
    await deleteGroceryItems(db, user.id, parsed.data.ids);
    refresh();
    return { ok: true, ...(await listed(db, user.id, parsed.data.month)) };
  } catch (error) {
    return failure(error, "delete");
  }
}

/** Duplicates items on the same list, or copies them to another month (as still to buy). */
export async function copyGroceryAction(raw: unknown): Promise<GroceryResult<{ items: GroceryItem[]; copied: number }>> {
  try {
    const parsed = z.object({ ids: z.array(id).min(1).max(300), toMonth: month, month }).safeParse(raw);
    if (!parsed.success) return { ok: false, error: "Choose the items to copy." };
    const { user, db, settings } = await context();
    const copied = await copyGroceryItems(db, user.id, parsed.data.ids, parsed.data.toMonth, settings.defaultStatusId);
    refresh();
    return { ok: true, copied, ...(await listed(db, user.id, parsed.data.month)) };
  } catch (error) {
    return failure(error, "copy");
  }
}

export async function reorderGroceryAction(raw: unknown): Promise<GroceryResult<{ items: GroceryItem[] }>> {
  try {
    const parsed = z.object({ ids: z.array(id).min(1).max(1000), month }).safeParse(raw);
    if (!parsed.success) return { ok: false, error: "That order could not be read." };
    const { user, db } = await context();
    await reorderGrocery(db, user.id, parsed.data.month, parsed.data.ids);
    refresh();
    return { ok: true, ...(await listed(db, user.id, parsed.data.month)) };
  } catch (error) {
    return failure(error, "reorder");
  }
}

/** Another month's list, to pick items to copy from. */
export async function listGroceryAction(raw: unknown): Promise<GroceryResult<{ items: GroceryItem[] }>> {
  try {
    const parsed = z.object({ month }).safeParse(raw);
    if (!parsed.success) return { ok: false, error: "Choose a month." };
    const user = await requireUser();
    return { ok: true, items: await listGrocery(getPrisma(), user.id, parsed.data.month) };
  } catch (error) {
    return failure(error, "list");
  }
}

export interface GroceryActions {
  add: typeof addGroceryAction;
  update: typeof updateGroceryAction;
  setStatus: typeof setGroceryStatusAction;
  remove: typeof deleteGroceryAction;
  copy: typeof copyGroceryAction;
  reorder: typeof reorderGroceryAction;
  list: typeof listGroceryAction;
}
