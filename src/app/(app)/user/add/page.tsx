import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { DatabaseUnavailable } from "@/components/shared/database-unavailable";
import { createUserAction } from "@/features/users/actions";
import { AddUserForm } from "@/features/users/components/add-user-form";
import { getAccess, listTiers, type Tier } from "@/features/users/server/admin";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";

export const metadata: Metadata = { title: "Add user" };

/** The admin adds a user: details, sign-in, plan, pages and payment. */
export default async function AddUserPage() {
  const user = await requireUser();
  let tiers: Tier[] | null = null;
  try {
    const db = getPrisma();
    if ((await getAccess(db, user.id)).role !== "ADMIN") redirect("/user");
    tiers = await listTiers(db);
  } catch (error) {
    if (String((error as { digest?: unknown })?.digest ?? "").startsWith("NEXT_REDIRECT")) throw error;
    console.error("[user/add] could not load", error);
  }

  return (
    <div className="mx-auto max-w-4xl">
      <nav aria-label="Breadcrumb" className="mb-3 flex items-center gap-1 text-sm text-muted-foreground">
        <Link href="/user" className="hover:text-foreground hover:underline">
          Users
        </Link>
        <ChevronRight className="size-4" />
        <span className="text-foreground">Add user</span>
      </nav>
      <h1 className="mb-1 text-xl font-semibold">Add user</h1>
      <p className="mb-4 text-sm text-muted-foreground">Create the account, choose the pages they can open and how they pay.</p>
      {tiers ? <AddUserForm tiers={tiers} create={createUserAction} /> : <DatabaseUnavailable />}
    </div>
  );
}
