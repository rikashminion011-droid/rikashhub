import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { changePasswordAction } from "@/features/users/actions";
import { AccountDetails } from "@/features/users/components/account-details";
import { ChangePasswordForm } from "@/features/users/components/change-password-form";
import { PLAN_INFO } from "@/features/users/plans";
import { getAccess, type Access } from "@/features/users/server/admin";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";

export const metadata: Metadata = { title: "Your account" };

/** Your own account, opened by clicking your name in the account menu: your plan, your login details and your password. */
export default async function AccountPage() {
  const user = await requireUser();

  // The account and password parts do not need the database, so they still work if it is unreachable.
  let access: Access | null = null;
  try {
    access = await getAccess(getPrisma(), user.id);
  } catch (error) {
    console.error("[user/account] could not load the plan", error);
  }

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Your account" />
      {access ? (
        <p className="mb-4 text-sm text-muted-foreground">
          Your plan: <span className="font-semibold text-foreground">{PLAN_INFO[access.role].label}</span>
        </p>
      ) : null}
      <div className="space-y-6">
        <AccountDetails user={user} />
        <Card>
          <CardHeader>
            <CardTitle>Change password</CardTitle>
            <CardDescription>Enter your current password, then choose a new one.</CardDescription>
          </CardHeader>
          <CardContent>
            <ChangePasswordForm changePassword={changePasswordAction} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
