import type { Metadata } from "next";
import { DatabaseUnavailable } from "@/components/shared/database-unavailable";
import { PageHeader } from "@/components/shared/page-header";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { istDateOf } from "@/features/quick-pay/datetime";
import { getSettings } from "@/features/quick-pay/server/prefs";
import { AlarmsCard } from "@/features/sleep/components/alarms-card";
import { loadAlarms, type AlarmData } from "@/features/sleep/server/alarms";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";

export const metadata: Metadata = { title: "Alarm" };

export default async function AlarmsPage() {
  const user = await requireUser();
  let alarms: AlarmData;
  let minutes: readonly number[];
  try {
    const db = getPrisma();
    await ensureUserSetup(db, user);
    [alarms, minutes] = await Promise.all([loadAlarms(db, user.id), getSettings(db, user.id).then((s) => s.sleepTrack.nap.minutes)]);
  } catch (error) {
    console.error("[alarms] could not load", error);
    return (
      <>
        <PageHeader title="Alarm" />
        <DatabaseUnavailable />
      </>
    );
  }
  return (
    <>
      <PageHeader title="Alarm" />
      <AlarmsCard initial={alarms} minutes={minutes} today={istDateOf(new Date())} />
    </>
  );
}
