import type { Metadata } from "next";
import type React from "react";
import { DatabaseUnavailable } from "@/components/shared/database-unavailable";
import { PageHeader } from "@/components/shared/page-header";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { isDate } from "@/features/life/dates";
import { activityStatusAction, deleteActivityAction, moveActivityAction, planTaskAction, plannerDayAction, saveActivityAction } from "@/features/planner/actions";
import { PlannerView } from "@/features/planner/components/planner-view";
import { plannerDay } from "@/features/planner/server/day";
import { istDateOf, istTimeOf } from "@/features/quick-pay/datetime";
import { getSettings } from "@/features/quick-pay/server/prefs";
import { rollMissedRepeats } from "@/features/reminders/server/service";
import { taskDoneAction } from "@/features/todo/actions";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";

export const metadata: Metadata = { title: "Daily Planner" };

export default async function PlannerPage({ searchParams }: PageProps<"/planner">) {
  const user = await requireUser();
  const now = new Date();
  const today = istDateOf(now);
  const asked = (await searchParams).date;
  const date = isDate(asked) ? asked : today;
  let props: React.ComponentProps<typeof PlannerView>;
  try {
    const db = getPrisma();
    await ensureUserSetup(db, user);
    await rollMissedRepeats(db, user.id);
    const [settings, day] = await Promise.all([getSettings(db, user.id), plannerDay(db, user.id, date)]);
    props = { today: today, nowTime: istTimeOf(now), settings: settings.planner, initialDate: date, initial: day, actions: { day: plannerDayAction, save: saveActivityAction, status: activityStatusAction, remove: deleteActivityAction, move: moveActivityAction, plan: planTaskAction, taskDone: taskDoneAction } };
  } catch (error) {
    console.error("[planner] could not load", error);
    return (
      <>
        <PageHeader title="Daily Planner" />
        <DatabaseUnavailable />
      </>
    );
  }
  return <PlannerView {...props} />;
}
