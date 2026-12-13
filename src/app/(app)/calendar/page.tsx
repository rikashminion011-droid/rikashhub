import type { Metadata } from "next";
import type React from "react";
import { DatabaseUnavailable } from "@/components/shared/database-unavailable";
import { PageHeader } from "@/components/shared/page-header";
import { calendarAction, saveCalendarFilterAction } from "@/features/calendar/actions";
import { CalendarView } from "@/features/calendar/components/calendar-view";
import { rangeOf, visibleSources } from "@/features/calendar/model";
import { loadCalendar } from "@/features/calendar/server/service";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { istDateOf } from "@/features/quick-pay/datetime";
import { getSettings } from "@/features/quick-pay/server/prefs";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";

export const metadata: Metadata = { title: "My Calendar" };

export default async function CalendarPage() {
  const user = await requireUser();
  const today = istDateOf(new Date());
  let props: React.ComponentProps<typeof CalendarView>;
  try {
    const db = getPrisma();
    await ensureUserSetup(db, user);
    const settings = await getSettings(db, user.id);
    const range = rangeOf(settings.calendar.defaultView, today, settings.calendar.weekStartsMonday);
    const sources = visibleSources(settings.calendar);
    const { items, failed } = await loadCalendar(db, user.id, range.from, range.to, sources, settings);
    props = { today: today, settings: settings.calendar, initial: items, initialFailed: failed, load: calendarAction, saveFilter: saveCalendarFilterAction };
  } catch (error) {
    console.error("[calendar] could not load", error);
    return (
      <>
        <PageHeader title="My Calendar" />
        <DatabaseUnavailable />
      </>
    );
  }
  return <CalendarView {...props} />;
}
