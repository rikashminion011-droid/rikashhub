import type { Metadata } from "next";
import type React from "react";
import { DatabaseUnavailable } from "@/components/shared/database-unavailable";
import { PageHeader } from "@/components/shared/page-header";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { challengeStatusAction, deleteChallengeAction, deleteHabitAction, habitCountAction, habitStatusAction, reorderHabitsAction, saveChallengeAction, saveHabitAction } from "@/features/habits/actions";
import { HabitsView } from "@/features/habits/components/habits-view";
import { loadHabits } from "@/features/habits/server/service";
import { saveScrollDayAction } from "@/features/less-scroll/actions";
import { ScrollPanel } from "@/features/less-scroll/components/scroll-panel";
import { loadScroll } from "@/features/less-scroll/server/service";
import { istDateOf } from "@/features/quick-pay/datetime";
import { getSettings } from "@/features/quick-pay/server/prefs";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";

export const metadata: Metadata = { title: "Challenges" };

export default async function HabitsPage() {
  const user = await requireUser();
  const today = istDateOf(new Date());
  let props: React.ComponentProps<typeof HabitsView>;
  let scroll: React.ComponentProps<typeof ScrollPanel> | null;
  try {
    const db = getPrisma();
    await ensureUserSetup(db, user);
    const [settings, data] = await Promise.all([getSettings(db, user.id), loadHabits(db, user.id)]);
    // Scroll time sits above the challenges; if it cannot be read the challenges still open.
    const scrolled = await loadScroll(db, user.id, settings.scroll, settings.sleepTrack, today).catch((error) => {
      console.error("[less-scroll] could not load", error);
      return null;
    });
    scroll = scrolled && { today, settings: settings.scroll, initial: scrolled, save: saveScrollDayAction };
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
  return <HabitsView {...props} top={scroll ? <ScrollPanel {...scroll} /> : null} />;
}
