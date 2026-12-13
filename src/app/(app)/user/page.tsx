import type { Metadata } from "next";
import { DatabaseUnavailable } from "@/components/shared/database-unavailable";
import { PageHeader } from "@/components/shared/page-header";
import {
  decideUpgradeAction,
  deletePaymentAction,
  deleteTierAction,
  deleteUserAction,
  loadAdminData,
  manageUserAction,
  paymentMonthAction,
  recordPaymentAction,
  requestUpgradeAction,
  resetUserPasswordAction,
  saveTierAction,
  updateUserAction,
  type AdminData,
} from "@/features/users/actions";
import { MyPlanCard } from "@/features/users/components/my-plan";
import { UsersAdmin } from "@/features/users/components/users-admin";
import { getAccess, myPlan, type MyPlan } from "@/features/users/server/admin";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";

export const metadata: Metadata = { title: "User" };

/**
 * The admin manages everyone who uses the app here; other users see their plan. Your own account details and password
 * are on /user/account, opened by clicking your name in the account menu.
 */
export default async function UserPage() {
  const user = await requireUser();

  let admin: AdminData | null = null;
  let plan: MyPlan | null = null;
  try {
    const db = getPrisma();
    await ensureUserSetup(db, user);
    const access = await getAccess(db, user.id);
    if (access.role === "ADMIN") admin = await loadAdminData();
    else plan = await myPlan(db, user.id);
  } catch (error) {
    console.error("[user] could not load from the database", error);
  }

  return (
    <>
      <PageHeader title="User" description="Users, plans, page access and payments." />
      {admin ? (
        <UsersAdmin
          meId={user.id}
          initial={admin}
          actions={{
            manage: manageUserAction,
            update: updateUserAction,
            resetPassword: resetUserPasswordAction,
            remove: deleteUserAction,
            recordPayment: recordPaymentAction,
            deletePayment: deletePaymentAction,
            saveTier: saveTierAction,
            deleteTier: deleteTierAction,
            decideUpgrade: decideUpgradeAction,
            paymentMonth: paymentMonthAction,
          }}
        />
      ) : plan ? (
        <div className="max-w-2xl">
          <MyPlanCard plan={plan} request={requestUpgradeAction} />
        </div>
      ) : (
        <DatabaseUnavailable />
      )}
    </>
  );
}
