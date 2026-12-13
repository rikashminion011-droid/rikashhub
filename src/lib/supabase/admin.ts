import "server-only";
import { createClient } from "@supabase/supabase-js";
import { ExpenseError } from "@/features/expenses/server/service";
import type { AuthAdmin } from "@/features/users/server/admin";
import { getPublicEnv } from "@/lib/env";

/**
 * Sign-in accounts made by the admin (Users page). Needs the server-only SUPABASE_SERVICE_ROLE_KEY, which is never sent
 * to the browser. New accounts are confirmed straight away, so no email is sent.
 */
function client() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!key) throw new ExpenseError("Adding users needs SUPABASE_SERVICE_ROLE_KEY in the server's environment.");
  return createClient(getPublicEnv().supabaseUrl, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

function explain(error: { code?: string; message: string }, fallback: string): never {
  if (error.code === "email_exists" || /already (been )?registered/i.test(error.message)) throw new ExpenseError("That email is already used by another account.", "CONFLICT");
  if (error.code === "weak_password") throw new ExpenseError("That password is too easy to guess. Use a longer one with letters, numbers and a symbol.");
  if (error.code === "email_address_invalid" || /invalid.*email/i.test(error.message)) throw new ExpenseError("That email address isn't accepted. Enter a real email for this user.");
  console.error("[users] sign-in account change failed", error.code, error.message);
  throw new ExpenseError(fallback);
}

export const supabaseAuthAdmin: AuthAdmin = {
  async create(email, password, name) {
    const { data, error } = await client().auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: name } });
    if (error || !data.user) explain(error ?? { message: "no user" }, "The sign-in account could not be created. Please try again.");
    return data.user.id;
  },
  async setPassword(id, password) {
    const { error } = await client().auth.admin.updateUserById(id, { password });
    if (error) explain(error, "The password could not be changed. Please try again.");
  },
  async remove(id) {
    const { error } = await client().auth.admin.deleteUser(id);
    if (error && !/not.?found/i.test(error.message)) explain(error, "The sign-in account could not be removed. Please try again.");
  },
};
