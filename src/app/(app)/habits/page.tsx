import type { Metadata } from "next";
import type React from "react";
import { DatabaseUnavailable } from "@/components/shared/database-unavailable";
import { PageHeader } from "@/components/shared/page-header";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { challengeStatusAction, deleteChallengeAction, deleteHabitAction, habitCountAction, habitStatusAction, reorderHabitsAction, saveChallengeAction, saveHabitAction } from "@/features/habits/actions";
import { HabitsView } from "@/features/habits/components/habits-view";
import { loadHabits } from "@/features/habits/server/service";
import { istDateOf } from "@/features/quick-pay/datetime";
import { getSettings } from "@/features/quick-pay/server/prefs";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";

export const metadata: Metadata = { title: "Challenges" };

export default async function HabitsPage() {
  const user = await requireUser();
  const today = istDateOf(new Date());
  let props: React.ComponentProps<typeof HabitsView>;
  try {
    const db = getPrisma();
    await ensureUserSetup(db, user);
    const [settings, data] = await Promise.all([getSettings(db, user.id), loadHabits(db, user.id)]);
    props = { today: today, settings: settings.habits, initial: data, actions: { save: saveHabitAction, status: habitStatusAction, remove: deleteHabitAction, reorder: reorderHabitsAction, count: habitCountAction, saveChallenge: saveChallengeAction, challengeStatus: challengeStatusAction, removeChallenge: deleteChallengeAction } };
  } catch (error) {
    console.error("[habits] could not load", error);
    return (
      <>
        <PageHeader title="Challenges" />
        <DatabaseUnavailable />
      </>
    );
  }
  return <HabitsView {...props} />;
}
