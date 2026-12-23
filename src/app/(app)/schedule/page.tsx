import type { Metadata } from "next";
import { DatabaseUnavailable } from "@/components/shared/database-unavailable";
import { PageHeader } from "@/components/shared/page-header";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { isDate } from "@/features/life/dates";
import { istDateOf } from "@/features/quick-pay/datetime";
import { getSettings } from "@/features/quick-pay/server/prefs";
import { deleteScheduleAction, saveScheduleAction, skipScheduleDayAction } from "@/features/schedule/actions";
import { ScheduleView } from "@/features/schedule/components/schedule-view";
import type { ScheduleEvent } from "@/features/schedule/model";
import { listSchedule } from "@/features/schedule/server/service";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";

export const metadata: Metadata = { title: "My Schedule" };

export default async function SchedulePage({ searchParams }: PageProps<"/schedule">) {
  const user = await requireUser();
  const { date } = await searchParams;
  const today = istDateOf(new Date());
  let events: ScheduleEvent[];
  let monday: boolean;
  try {
    const db = getPrisma();
    await ensureUserSetup(db, user);
    const [list, settings] = await Promise.all([listSchedule(db, user.id), getSettings(db, user.id)]);
    events = list;
    monday = settings.calendar.weekStartsMonday;
  } catch (error) {
    console.error("[schedule] could not load", error);
    return (
      <>
        <PageHeader title="My Schedule" />
        <DatabaseUnavailable />
      </>
    );
  }
  const start = isDate(date) ? date : today;
  return <ScheduleView key={start} today={today} start={start} weekStartsMonday={monday} initial={events} actions={{ save: saveScheduleAction, remove: deleteScheduleAction, skipDay: skipScheduleDayAction }} />;
}
