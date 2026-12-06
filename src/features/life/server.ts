import "server-only";
import { revalidatePath } from "next/cache";
import { ExpenseError, ensureUserSetup } from "@/features/expenses/server/service";
import { getSettings } from "@/features/quick-pay/server/prefs";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";
import { RateLimiter } from "@/lib/security/rate-limit";

/** Shared plumbing for the personal pages (Savings, Reminders, To-Do, Planner, Habits, Calories, Sleep, Food profiles). */

import type { LifeResult } from "./result";
export type { LifeResult };

const writeLimiter = new RateLimiter(300, 60_000);
const GENERIC_ERROR = "Something went wrong and nothing was saved. Please try again.";

export async function lifeContext() {
  const user = await requireUser();
  if (!writeLimiter.check(user.id).allowed) throw new ExpenseError("You are doing that too quickly. Wait a moment and try again.");
  const db = getPrisma();
  await ensureUserSetup(db, user);
  return { user, db, settings: await getSettings(db, user.id) };
}
export type LifeContext = Awaited<ReturnType<typeof lifeContext>>;

function failure(error: unknown, label: string): { ok: false; error: string } {
  if (error instanceof ExpenseError) return { ok: false, error: error.message };
  if (error instanceof Error && String((error as { digest?: unknown }).digest ?? "").startsWith("NEXT_REDIRECT")) throw error;
  console.error(`[${label}] failed`, error);
  return { ok: false, error: GENERIC_ERROR };
}

/** Runs one action: signs in, runs `fn`, refreshes `paths`, and turns any error into a message. */
export async function runLife<T extends object>(label: string, paths: readonly string[], fn: (ctx: LifeContext) => Promise<T>): Promise<LifeResult<T>> {
  try {
    const ctx = await lifeContext();
    const value = await fn(ctx);
    for (const p of paths) revalidatePath(p);
    return { ok: true, ...value };
  } catch (error) {
    return failure(error, label);
  }
}

/** Reads `raw` with a Zod schema or throws a friendly error. */
export function parseOr<T>(schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false; error: { issues: { message: string }[] } } }, raw: unknown, message = "That could not be read."): T {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new ExpenseError(parsed.error.issues[0]?.message && !parsed.error.issues[0].message.startsWith("Invalid") ? parsed.error.issues[0].message : message);
  return parsed.data;
}

