import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getPrisma } from "@/lib/db/prisma";

export interface CurrentUser {
  id: string;
  email: string;
  name: string | null;
  /** ISO timestamps from Supabase, shown on the User page. */
  createdAt: string | null;
  lastSignInAt: string | null;
}

/**
 * The signed-in user, verified with Supabase on the server (never trusts the cookie alone).
 * Memoised per request. This is the single source of identity for every data query.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  const fullName = data.user.user_metadata?.full_name;
  return {
    id: data.user.id,
    email: data.user.email ?? "",
    name: typeof fullName === "string" && fullName.trim() ? fullName.trim() : null,
    createdAt: data.user.created_at ?? null,
    lastSignInAt: data.user.last_sign_in_at ?? null,
  };
});

/**
 * Whether an admin has suspended this account. Memoised per request. If the database can't be reached the account is
 * treated as open: the pages then show that the database is unavailable anyway.
 */
export const isSuspended = cache(async (userId: string): Promise<boolean> => {
  try {
    const p = await getPrisma().userProfile.findUnique({ where: { userId }, select: { status: true } });
    return p?.status === "SUSPENDED";
  } catch (error) {
    console.error("[auth] could not read the account status", error);
    return false;
  }
});

/** Use at the top of every protected page, layout and server action. A suspended account is sent to /suspended. */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (await isSuspended(user.id)) redirect("/suspended");
  return user;
}
