"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ExpenseError, addParty, archiveOption, ensureUserSetup } from "@/features/expenses/server/service";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";
import { RateLimiter } from "@/lib/security/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { addPersonSchema, changePasswordSchema, removePersonSchema, renamePersonSchema } from "./schemas";
import { listPeople, renameParty } from "./server/service";
import { PAYMENT_TYPES, PLANS } from "./plans";
import { STATUSES, cancelUpgrade, createUser, decideUpgrade, deletePayment, deleteTier, deleteUser, listPayments, listTiers, listUpgradeRequests, listUsers, paymentSummary, recordPayment, requestUpgrade, resetPassword, saveTier, setRole, setStatus, thisMonth, updateUser, type ManagedUser, type PaymentRow, type PaymentSummary, type Tier, type UpgradeRow } from "./server/admin";
import { supabaseAuthAdmin } from "@/lib/supabase/admin";
import type { PersonRow, UserActionResult } from "./types";

/**
 * Server actions for the User page. Each one confirms who is signed in, validates the input again
 * on the server, and returns the refreshed list so the page always shows what is really saved.
 */

const writeLimiter = new RateLimiter(60, 60_000);
const passwordLimiter = new RateLimiter(5, 15 * 60_000);
const GENERIC_ERROR = "Something went wrong and nothing was changed. Please try again.";

function failure(error: unknown, label: string): { ok: false; error: string } {
  if (error instanceof ExpenseError) return { ok: false, error: error.message };
  // Let sign-in redirects from requireUser() through.
  if (error instanceof Error && String((error as { digest?: unknown }).digest ?? "").startsWith("NEXT_REDIRECT")) throw error;
  console.error(`[user] ${label} failed`, error);
  return { ok: false, error: GENERIC_ERROR };
}

async function peopleContext() {
  const user = await requireUser();
  if (!writeLimiter.check(user.id).allowed) throw new ExpenseError("You are doing that too quickly. Wait a moment and try again.");
  const db = getPrisma();
  await ensureUserSetup(db, user);
  return { user, db };
}

async function refreshed(userId: string, createdId?: string): Promise<{ ok: true; people: PersonRow[]; createdId?: string }> {
  revalidatePath("/user");
  revalidatePath("/quick-pay", "layout");
  return { ok: true, people: await listPeople(getPrisma(), userId), createdId };
}

export async function addPersonAction(raw: unknown): Promise<UserActionResult<{ people: PersonRow[]; createdId?: string }>> {
  try {
    const parsed = addPersonSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Enter a name." };
    const { user, db } = await peopleContext();
    const id = await addParty(db, user.id, { name: parsed.data.name });
    return await refreshed(user.id, id);
  } catch (error) {
    return failure(error, "add person");
  }
}

export async function renamePersonAction(raw: unknown): Promise<UserActionResult<{ people: PersonRow[] }>> {
  try {
    const parsed = renamePersonSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Enter a name." };
    const { user, db } = await peopleContext();
    await renameParty(db, user.id, parsed.data);
    return await refreshed(user.id);
  } catch (error) {
    return failure(error, "rename person");
  }
}

export async function removePersonAction(raw: unknown): Promise<UserActionResult<{ people: PersonRow[] }>> {
  try {
    const parsed = removePersonSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, error: "That person could not be found." };
    const { user, db } = await peopleContext();
    await archiveOption(db, user.id, { kind: "party", id: parsed.data.id });
    return await refreshed(user.id);
  } catch (error) {
    return failure(error, "remove person");
  }
}

/**
 * Changes the signed-in user's password. The current password is checked first (a stolen session
 * alone cannot change it), the new one must meet the sign-up rules, and every other device is
 * signed out afterwards.
 */
export async function changePasswordAction(raw: unknown): Promise<UserActionResult> {
  try {
    const parsed = changePasswordSchema.safeParse(raw);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return { ok: false, error: issue?.message ?? "Check the form and try again.", fieldErrors: issue?.path[0] ? { [String(issue.path[0])]: issue.message } : undefined };
    }
    const user = await requireUser();

    const limit = passwordLimiter.check(user.id);
    if (!limit.allowed) {
      const minutes = Math.max(1, Math.ceil(limit.retryAfterSeconds / 60));
      return { ok: false, error: `Too many attempts. Please try again in ${minutes} minute${minutes === 1 ? "" : "s"}.` };
    }

    const supabase = await createClient();
    const { error: checkError } = await supabase.auth.signInWithPassword({ email: user.email, password: parsed.data.currentPassword });
    if (checkError) {
      return { ok: false, error: "Your current password is incorrect.", fieldErrors: { currentPassword: "Incorrect password" } };
    }

    const { error } = await supabase.auth.updateUser({ password: parsed.data.newPassword });
    if (error) {
      if (error.code === "same_password") {
        return { ok: false, error: "Choose a password you have not used before.", fieldErrors: { newPassword: "Choose a different password" } };
      }
      if (error.code === "weak_password") {
        return { ok: false, error: "That password is too easy to guess. Try a longer or less common one.", fieldErrors: { newPassword: "Too easy to guess" } };
      }
      console.error("[user] password update failed", error.code);
      return { ok: false, error: "We could not update your password. Please try again." };
    }

    // Sign out every other device; this one stays signed in.
    await supabase.auth.signOut({ scope: "others" });

    // Record that it happened (never the password itself). A logging problem must not undo the change.
    try {
      await getPrisma().auditLog.create({ data: { userId: user.id, action: "password.change", entity: "user", entityId: user.id } });
    } catch (logError) {
      console.error("[user] could not write the audit record", logError);
    }
    return { ok: true };
  } catch (error) {
    return failure(error, "change password");
  }
}

/** The action set the page's components use. Passed in as props so they can also run against stand-ins. */
export interface UserActions {
  addPerson: typeof addPersonAction;
  renamePerson: typeof renamePersonAction;
  removePerson: typeof removePersonAction;
  changePassword: typeof changePasswordAction;
}

// ───────────────────────── Users management (admin) ─────────────────────────

// ───────────── Users management (admin) ─────────────

/** Everything the admin's Users screens show, refreshed after each change. */
export interface AdminData {
  users: ManagedUser[];
  tiers: Tier[];
  payments: PaymentRow[];
  summary: PaymentSummary;
  requests: UpgradeRow[];
}

async function adminData(db: ReturnType<typeof getPrisma>, actorId: string, month = thisMonth()): Promise<AdminData> {
  const [users, tiers, payments, summary, requests] = await Promise.all([
    listUsers(db, actorId),
    listTiers(db),
    listPayments(db, actorId, { take: 8 }),
    paymentSummary(db, actorId, month),
    listUpgradeRequests(db, actorId),
  ]);
  return { users, tiers, payments, summary, requests };
}

export async function loadAdminData(month?: string): Promise<AdminData> {
  const user = await requireUser();
  const db = getPrisma();
  return adminData(db, user.id, month && /^\d{4}-\d{2}$/.test(month) ? month : undefined);
}

type AdminResult = UserActionResult<{ data: AdminData; createdId?: string }>;

async function adminRun(label: string, run: (ctx: { user: { id: string }; db: ReturnType<typeof getPrisma> }) => Promise<string | void>): Promise<AdminResult> {
  try {
    const ctx = await peopleContext();
    const createdId = (await run(ctx)) ?? undefined;
    revalidatePath("/user", "layout");
    return { ok: true, data: await adminData(ctx.db, ctx.user.id), createdId };
  } catch (error) {
    return failure(error, label);
  }
}

const paise = z.number().int().min(0).max(1_000_000_00);
const detailsSchema = z.object({
  name: z.string().trim().min(2, "Enter the full name").max(80),
  phone: z.string().trim().max(16).nullable(),
  role: z.enum(PLANS),
  allPages: z.boolean(),
  pages: z.array(z.string().max(80)).max(100),
  tierId: z.uuid().nullable(),
  paymentType: z.enum(PAYMENT_TYPES),
  monthlyPaise: paise,
  pagesPerMonth: z.number().int().min(0).max(100),
  oneTimePaise: paise,
});
/** At least 8 characters with upper and lower case letters, a number and a symbol. */
const strongPassword = z
  .string()
  .min(8, "Use at least 8 characters")
  .max(72, "Use at most 72 characters")
  .regex(/[a-z]/, "Include a lower-case letter")
  .regex(/[A-Z]/, "Include an upper-case letter")
  .regex(/\d/, "Include a number")
  .regex(/[^A-Za-z0-9]/, "Include a symbol");
const createSchema = detailsSchema.extend({
  loginId: z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,30}$/, "User ID: 3 to 30 letters, numbers or underscores"),
  email: z.string().trim().max(254).nullable(),
  password: strongPassword,
});
const firstError = (e: z.ZodError) => e.issues[0]?.message ?? "Check the details and try again.";

export async function createUserAction(raw: unknown): Promise<AdminResult> {
  const parsed = createSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  return adminRun("create user", ({ user, db }) => createUser(db, user.id, parsed.data, supabaseAuthAdmin));
}

export async function updateUserAction(raw: unknown): Promise<AdminResult> {
  const parsed = detailsSchema.extend({ userId: z.uuid() }).safeParse(raw);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  return adminRun("update user", ({ user, db }) => updateUser(db, user.id, parsed.data.userId, parsed.data));
}

export async function resetUserPasswordAction(raw: unknown): Promise<AdminResult> {
  const parsed = z.object({ userId: z.uuid(), password: strongPassword }).safeParse(raw);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  return adminRun("reset password", ({ user, db }) => resetPassword(db, user.id, parsed.data.userId, parsed.data.password, supabaseAuthAdmin));
}

export async function deleteUserAction(raw: unknown): Promise<AdminResult> {
  const parsed = z.object({ userId: z.uuid() }).safeParse(raw);
  if (!parsed.success) return { ok: false, error: "That user could not be found." };
  return adminRun("delete user", ({ user, db }) => deleteUser(db, user.id, parsed.data.userId, supabaseAuthAdmin));
}

export async function recordPaymentAction(raw: unknown): Promise<AdminResult> {
  const parsed = z
    .object({ userId: z.uuid(), amountPaise: z.number().int().positive("Enter the amount paid").max(1_000_000_00), paidOn: z.string(), forMonth: z.string().nullable(), method: z.string().max(40).nullable(), note: z.string().max(200).nullable() })
    .safeParse(raw);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  return adminRun("record payment", ({ user, db }) => recordPayment(db, user.id, parsed.data));
}

export async function deletePaymentAction(raw: unknown): Promise<AdminResult> {
  const parsed = z.object({ paymentId: z.uuid() }).safeParse(raw);
  if (!parsed.success) return { ok: false, error: "That payment could not be found." };
  return adminRun("delete payment", ({ user, db }) => deletePayment(db, user.id, parsed.data.paymentId));
}

export async function saveTierAction(raw: unknown): Promise<AdminResult> {
  const parsed = z.object({ id: z.uuid().nullable(), name: z.string().max(40), pricePaise: paise, pages: z.array(z.string().max(80)).max(100) }).safeParse(raw);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  return adminRun("save tier", ({ user, db }) => saveTier(db, user.id, parsed.data));
}

export async function deleteTierAction(raw: unknown): Promise<AdminResult> {
  const parsed = z.object({ id: z.uuid() }).safeParse(raw);
  if (!parsed.success) return { ok: false, error: "That plan tier could not be found." };
  return adminRun("delete tier", ({ user, db }) => deleteTier(db, user.id, parsed.data.id));
}

export async function decideUpgradeAction(raw: unknown): Promise<AdminResult> {
  const parsed = z.object({ requestId: z.uuid(), approve: z.boolean() }).safeParse(raw);
  if (!parsed.success) return { ok: false, error: "That request could not be found." };
  return adminRun("decide upgrade", ({ user, db }) => decideUpgrade(db, user.id, parsed.data.requestId, parsed.data.approve));
}

export async function paymentMonthAction(raw: unknown): Promise<UserActionResult<{ summary: PaymentSummary; payments: PaymentRow[] }>> {
  try {
    const parsed = z.object({ month: z.string().regex(/^\d{4}-\d{2}$/) }).safeParse(raw);
    if (!parsed.success) return { ok: false, error: "Pick a month." };
    const user = await requireUser();
    const db = getPrisma();
    return { ok: true, summary: await paymentSummary(db, user.id, parsed.data.month), payments: await listPayments(db, user.id, { month: parsed.data.month, take: 50 }) };
  } catch (error) {
    return failure(error, "payment month");
  }
}

/** A user asking for a higher plan tier (anyone signed in). */
export async function requestUpgradeAction(raw: unknown): Promise<UserActionResult> {
  try {
    const parsed = z.object({ tierId: z.uuid().nullable(), note: z.string().max(200).nullable() }).safeParse(raw);
    if (!parsed.success) return { ok: false, error: "Choose a plan." };
    const { user, db } = await peopleContext();
    if (parsed.data.tierId) await requestUpgrade(db, user.id, parsed.data.tierId, parsed.data.note);
    else await cancelUpgrade(db, user.id);
    revalidatePath("/user");
    return { ok: true };
  } catch (error) {
    return failure(error, "upgrade request");
  }
}

const manageSchema = z.object({ userId: z.uuid(), role: z.enum(PLANS).optional(), status: z.enum(STATUSES).optional() });

/** Changes a user's role or opens/suspends their account. Only an admin may, their own account included, as long as one admin stays. */
export async function manageUserAction(raw: unknown): Promise<AdminResult> {
  const parsed = manageSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "That user could not be found." };
  return adminRun("manage user", async ({ user, db }) => {
    if (parsed.data.role) await setRole(db, user.id, parsed.data.userId, parsed.data.role);
    if (parsed.data.status) await setStatus(db, user.id, parsed.data.userId, parsed.data.status);
  });
}
