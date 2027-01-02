import type { Metadata } from "next";
import { DatabaseUnavailable } from "@/components/shared/database-unavailable";
import { PageHeader } from "@/components/shared/page-header";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { istDateOf } from "@/features/quick-pay/datetime";
import { deleteSleepAction } from "@/features/sleep/actions";
import { SleepView } from "@/features/sleep/components/sleep-view";
import { addDaysTo, weekStartOf } from "@/features/sleep/model";
import { byDay, sleepHistory, summarize, weekOf, type HistoryNight } from "@/features/sleep/server/history";
import { getSleepNow, type SleepNow } from "@/features/sleep/server/service";
import { NextAlarm } from "@/features/sleep/components/alarms-card";
import { loadAlarms, type AlarmData } from "@/features/sleep/server/alarms";
import { SleepTracking } from "@/features/sleep/components/sleep-tracking";
import { loadTracking, type SleepTrackData } from "@/features/sleep/server/tracking";
import { deleteSleepEventAction, deleteSleepNightAction, sleepCheckinAction, sleepEventAction, updateSleepEventAction } from "@/features/sleep/tracking-actions";
import { withFour, type SleepTrackSettings } from "@/features/sleep/tracking";
import { getSettings } from "@/features/quick-pay/server/prefs";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";

export const metadata: Metadata = { title: "Sleep Tracker" };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const lastDayOf = (month: string) => {
  const d = new Date(`${month}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + 1, 0);
  return d.toISOString().slice(0, 10);
};

export default async function SleepPage({ searchParams }: PageProps<"/sleep">) {
  const user = await requireUser();
  const params = await searchParams;
  const today = istDateOf(new Date());
  const anyDate = /^\d{4}-\d{2}-\d{2}$/.test(one(params.week)) ? one(params.week) : today;
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(one(params.month)) && one(params.month) <= today.slice(0, 7) ? one(params.month) : today.slice(0, 7);
  const monday = weekStartOf(anyDate);

  let settings: SleepTrackSettings;
  let tracking: SleepTrackData | null = null;
  let alarms: AlarmData;
  let now: SleepNow;
  let monthNights: HistoryNight[];
  let weekNights: HistoryNight[];
  let recent: HistoryNight[];
  try {
    const db = getPrisma();
    await ensureUserSetup(db, user);
    settings = withFour((await getSettings(db, user.id)).sleepTrack);
    [now, alarms] = await Promise.all([getSleepNow(db, user.id), loadAlarms(db, user.id)]);
    [monthNights, weekNights, recent] = await Promise.all([
      sleepHistory(db, user.id, settings, `${month}-01`, lastDayOf(month)),
      sleepHistory(db, user.id, settings, monday, addDaysTo(monday, 6)),
      sleepHistory(db, user.id, settings, addDaysTo(today, -30), today),
    ]);
    // The actions panel needs the newer tables; the page still opens without them.
    tracking = await loadTracking(db, user.id).catch((error) => {
      console.error("[sleep] actions could not load", error);
      return null;
    });
  } catch (error) {
    console.error("[sleep] could not load", error);
    return (
      <>
        <PageHeader title="Sleep Tracker" />
        <DatabaseUnavailable />
      </>
    );
  }

  return (
    <>
      <PageHeader title="Sleep Tracker" />
      {now.active ? <p className="mb-3 rounded-xl border border-amber-300 dark:border-amber-500/50 bg-amber-50 dark:bg-amber-500/15 px-3 py-2 text-sm font-medium">A night is going on. Press the wake-up button when you get up.</p> : null}
      {tracking ? <SleepTracking today={today} settings={settings} initial={tracking} actions={{ event: sleepEventAction, update: updateSleepEventAction, remove: deleteSleepEventAction, checkin: sleepCheckinAction }} /> : null}
      <div className="my-4">
        <NextAlarm initial={alarms} />
      </div>
      <SleepView
        today={today}
        month={month}
        week={{ monday, days: byDay(weekNights, weekOf(monday)) }}
        weekSummary={summarize(weekNights)}
        nights={monthNights}
        monthSummary={summarize(monthNights)}
        last={recent[0] ?? null}
        actions={{ removeSession: deleteSleepAction, removeNight: deleteSleepNightAction }}
      />
    </>
  );
}
