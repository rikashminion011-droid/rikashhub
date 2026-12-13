import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { canOpen, type PageAccess } from "@/features/users/plans";
import { getPageAccess } from "@/features/users/server/admin";
import { PATH_HEADER } from "@/lib/supabase/proxy";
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
export const isSuspended = cache(async (userId: string): Promise<boolean> => (await accessOf(userId)).status === "SUSPENDED");

/**
 * The account's status and the pages its plan opens. Memoised per request. If the database can't be reached the account
 * is treated as open with every page: the pages then show that the database is unavailable anyway.
 */
export const accessOf = cache(async (userId: string): Promise<PageAccess & { status: "ACTIVE" | "SUSPENDED" }> => {
  try {
    return await getPageAccess(getPrisma(), userId);
  } catch (error) {
    console.error("[auth] could not read the account status", error);
    return { plan: "USER", allPages: true, pages: [], status: "ACTIVE" };
  }
});

/**
 * Use at the top of every protected page, layout and server action. A suspended account is sent to /suspended, and a
 * page outside the user's plan to /no-access.
 */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const access = await accessOf(user.id);
  if (access.status === "SUSPENDED") redirect("/suspended");
  const path = (await headers()).get(PATH_HEADER);
  if (path && !canOpen(access, path)) redirect(`/no-access?page=${encodeURIComponent(path)}`);
  return user;
}
