import type { Metadata } from "next";
import type React from "react";
import { DatabaseUnavailable } from "@/components/shared/database-unavailable";
import { PageHeader } from "@/components/shared/page-header";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { getSettings } from "@/features/quick-pay/server/prefs";
import { completeReminderAction, deleteReminderAction, dismissReminderAction, saveReminderAction, snoozeReminderAction } from "@/features/reminders/actions";
import { RemindersView } from "@/features/reminders/components/reminders-view";
import { listReminders, rollMissedRepeats } from "@/features/reminders/server/service";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";

export const metadata: Metadata = { title: "Reminders" };

export default async function RemindersPage() {
  const user = await requireUser();
  let props: React.ComponentProps<typeof RemindersView>;
  try {
    const db = getPrisma();
    await ensureUserSetup(db, user);
    // An every-day reminder missed on an earlier day belongs on today's list.
    await rollMissedRepeats(db, user.id);
    const [settings, reminders] = await Promise.all([getSettings(db, user.id), listReminders(db, user.id)]);
    props = { now: new Date().toISOString(), settings: settings.reminders, initial: reminders, actions: { save: saveReminderAction, remove: deleteReminderAction, complete: completeReminderAction, snooze: snoozeReminderAction, dismiss: dismissReminderAction } };
  } catch (error) {
    console.error("[reminders] could not load", error);
    return (
      <>
        <PageHeader title="Reminders" />
        <DatabaseUnavailable />
      </>
    );
  }
  return <RemindersView {...props} />;
}
