import type { Metadata } from "next";
import type React from "react";
import { DatabaseUnavailable } from "@/components/shared/database-unavailable";
import { PageHeader } from "@/components/shared/page-header";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { istDateOf } from "@/features/quick-pay/datetime";
import { getSettings } from "@/features/quick-pay/server/prefs";
import { deleteGoalAction, deleteGoalEntryAction, goalEntryAction, goalStatusAction, markGoalTxAction, reorderGoalsAction, saveGoalAction } from "@/features/savings/actions";
import { SavingsView } from "@/features/savings/components/savings-view";
import { loadSavings } from "@/features/savings/server/service";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";

export const metadata: Metadata = { title: "My Savings" };

export default async function SavingsPage() {
  const user = await requireUser();
  const today = istDateOf(new Date());
  let props: React.ComponentProps<typeof SavingsView>;
  try {
    const db = getPrisma();
    await ensureUserSetup(db, user);
    const [settings, data] = await Promise.all([getSettings(db, user.id), loadSavings(db, user.id)]);
    props = { today: today, settings: settings.savings, initial: data, actions: { save: saveGoalAction, status: goalStatusAction, remove: deleteGoalAction, reorder: reorderGoalsAction, entry: goalEntryAction, removeEntry: deleteGoalEntryAction, mark: markGoalTxAction } };
  } catch (error) {
    console.error("[savings] could not load", error);
    return (
      <>
        <PageHeader title="My Savings" />
        <DatabaseUnavailable />
      </>
    );
  }
  return <SavingsView {...props} />;
}
