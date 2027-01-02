import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type React from "react";
import { DatabaseUnavailable } from "@/components/shared/database-unavailable";
import { PageHeader } from "@/components/shared/page-header";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { challengeStatusAction, deleteChallengeAction, deleteHabitAction, habitCountAction, habitStatusAction, reorderHabitsAction, saveChallengeAction, saveHabitAction } from "@/features/habits/actions";
import { HabitsView } from "@/features/habits/components/habits-view";
import { loadHabits } from "@/features/habits/server/service";
import type { HubRow } from "@/features/hub/model";
import { listItems } from "@/features/hub/server/service";
import { istDateOf } from "@/features/quick-pay/datetime";
import { getSettings } from "@/features/quick-pay/server/prefs";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";

export const metadata: Metadata = { title: "Challenges" };

/** One challenge on its own page. */
export default async function ChallengePage({ params }: PageProps<"/habits/[id]">) {
  const { id } = await params;
  const user = await requireUser();
  const today = istDateOf(new Date());
  let props: React.ComponentProps<typeof HabitsView>;
  try {
    const db = getPrisma();
    await ensureUserSetup(db, user);
    const [settings, data, extras] = await Promise.all([getSettings(db, user.id), loadHabits(db, user.id), listItems(db, user.id, "challenge", "folder", "goal")]);
    props = { today: today, settings: settings.habits, initial: data, extras: extras as HubRow[], actions: { save: saveHabitAction, status: habitStatusAction, remove: deleteHabitAction, reorder: reorderHabitsAction, count: habitCountAction, saveChallenge: saveChallengeAction, challengeStatus: challengeStatusAction, removeChallenge: deleteChallengeAction } };
  } catch (error) {
    console.error("[habits] could not load", error);
    return (
      <>
        <PageHeader title="Challenges" />
        <DatabaseUnavailable />
      </>
    );
  }
  if (id !== "legacy" && !props.initial.challenges.some((c) => c.id === id)) notFound();
  return <HabitsView key={id} {...props} only={id} />;
}
