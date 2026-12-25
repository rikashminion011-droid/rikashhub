import type { Metadata } from "next";
import type React from "react";
import { DatabaseUnavailable } from "@/components/shared/database-unavailable";
import { PageHeader } from "@/components/shared/page-header";
import { saveBreakAction } from "@/features/break/actions";
import { BreakView } from "@/features/break/components/break-view";
import { loadBreak } from "@/features/break/server/service";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { istDateOf } from "@/features/quick-pay/datetime";
import { getSettings } from "@/features/quick-pay/server/prefs";
import { listTasks } from "@/features/todo/server/service";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";

export const metadata: Metadata = { title: "Break" };

export default async function BreakPage() {
  const user = await requireUser();
  const today = istDateOf(new Date());
  let account: React.ComponentProps<typeof BreakView>["account"];
  try {
    const db = getPrisma();
    await ensureUserSetup(db, user);
    const [settings, tasks] = await Promise.all([getSettings(db, user.id), listTasks(db, user.id, today, today)]);
    const data = await loadBreak(db, user.id, settings.scroll.breakMinutes, today);
    account = { userId: user.id, data, tasks: tasks.filter((t) => !t.done).slice(0, 5).map((t) => t.title), save: saveBreakAction };
  } catch (error) {
    console.error("[break] could not load", error);
    return (
      <>
        <PageHeader title="Break" />
        <DatabaseUnavailable />
      </>
    );
  }
  return <BreakView account={account} />;
}
