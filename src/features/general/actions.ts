"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ExpenseError, ensureUserSetup } from "@/features/expenses/server/service";
import { getSettings, saveSettingsSection } from "@/features/quick-pay/server/prefs";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";
import { RateLimiter } from "@/lib/security/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { THEME_MODES } from "./model";
import { THEME_COOKIE, type ProfileData } from "./server";

const limiter = new RateLimiter(60, 60_000);
const GENERIC_ERROR = "Something went wrong and nothing was saved. Please try again.";

export type GeneralResult<T = object> = ({ ok: true } & T) | { ok: false; error: string };

async function context() {
  const user = await requireUser();
  if (!limiter.check(user.id).allowed) throw new ExpenseError("You are doing that too quickly. Wait a moment and try again.");
  const db = getPrisma();
  await ensureUserSetup(db, user);
  return { user, db };
}

function failure(error: unknown, label: string): { ok: false; error: string } {
  if (error instanceof ExpenseError) return { ok: false, error: error.message };
  if (error instanceof Error && String((error as { digest?: unknown }).digest ?? "").startsWith("NEXT_REDIRECT")) throw error;
  console.error(`[general] ${label} failed`, error);
  return { ok: false, error: GENERIC_ERROR };
}

/** Light or dark mode from the header switch: kept in a cookie (for the first paint) and in your settings (for other devices). */
export async function setThemeModeAction(raw: unknown): Promise<GeneralResult> {
  try {
    const mode = z.enum(THEME_MODES).safeParse(raw);
    if (!mode.success) return { ok: false, error: "Choose light or dark." };
    (await cookies()).set(THEME_COOKIE, mode.data, { path: "/", maxAge: 31_536_000, sameSite: "lax" });
    const { user, db } = await context();
    const general = (await getSettings(db, user.id)).general;
    await saveSettingsSection(db, user.id, "general", { ...general, theme: { ...general.theme, mode: mode.data, modeAt: Date.now() } });
    return { ok: true };
  } catch (error) {
    return failure(error, "theme mode");
  }
}

const profileSchema = z.object({
  fullName: z.string().trim().min(1, "Enter your name.").max(80, "Use at most 80 characters."),
  phone: z
    .string()
    .trim()
    .max(16, "Use at most 16 characters.")
    .refine((v) => v === "" || /^\+?[0-9 ]{6,15}$/.test(v), "Enter a phone number (digits, an optional + in front)."),
  dob: z
    .string()
    .refine((v) => v === "" || /^\d{4}-\d{2}-\d{2}$/.test(v), "Choose a date.")
    .refine((v) => v === "" || v <= new Date().toISOString().slice(0, 10), "The date of birth cannot be in the future."),
});

/** Your name, phone number and date of birth. The name is also what the account menu shows. */
export async function saveProfileAction(raw: unknown): Promise<GeneralResult<{ profile: ProfileData }>> {
  try {
    const parsed = profileSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the details and try again." };
    const { user, db } = await context();
    const { fullName, phone, dob } = parsed.data;
    await db.userProfile.upsert({ where: { userId: user.id }, create: { userId: user.id, fullName, phone: phone || null }, update: { fullName, phone: phone || null } });
    const general = (await getSettings(db, user.id)).general;
    await saveSettingsSection(db, user.id, "general", { ...general, dob });
    // The account menu reads the name from the sign-in account.
    const supabase = await createClient();
    const { error } = await supabase.auth.updateUser({ data: { full_name: fullName } });
    if (error) console.error("[general] could not update the sign-in name", error.message);
    revalidatePath("/", "layout");
    return { ok: true, profile: { fullName, phone, dob } };
  } catch (error) {
    return failure(error, "profile");
  }
}
