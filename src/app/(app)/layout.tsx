import { cookies } from "next/headers";
import { Suspense } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { NAV_OPEN_COOKIE } from "@/components/layout/nav-cookie";
import { ReturnToQuickEntry } from "@/components/layout/return-to-quick-entry";
import { getUpdateBalances, type BalanceRow } from "@/features/monthly-due/server/service";
import { UpdateBalance } from "@/features/monthly-due/components/update-balance";
import { setOpeningBalanceAction } from "@/features/quick-pay/actions";
import { resetNavLayoutAction, saveNavLayoutAction } from "@/features/navigation/actions";
import { saveFocusAction } from "@/features/focus/actions";
import { FocusWidget } from "@/features/focus/components/focus-widget";
import { scrollCheckinAction } from "@/features/less-scroll/actions";
import { scrollSchema } from "@/features/less-scroll/model";
import { DEFAULT_LAYOUT, type NavLayout } from "@/features/navigation/model";
import { getNavLayout } from "@/features/navigation/server/service";
import { completeReminderAction, dismissReminderAction, dueRemindersAction, moveUnfinishedAction, snoozeReminderAction } from "@/features/reminders/actions";
import { ReminderWatcher } from "@/features/reminders/components/reminder-watcher";
import { AlarmRinger } from "@/features/sleep/components/alarm-ringer";
import { ringsAction, stopRingAction } from "@/features/sleep/tracking-actions";
import { phoneAlertsAction } from "@/features/native-app/actions";
import { PhoneAlerts } from "@/features/native-app/components/phone-alerts";
import { blockedPages } from "@/features/users/plans";
import { accessOf, requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";
import { hasDarkSurface, themeCss } from "@/features/general/model";
import { getSettings } from "@/features/quick-pay/server/prefs";
import { getGeneral } from "@/features/general/server";

/** The Update Balance button. It adds up every bank's entries, so it arrives on its own and the page never waits for it. */
async function UpdateBalanceButton({ userId }: { userId: string }) {
  // The money in each bank and Cash. The app opens without the button if it cannot be read.
  let balances: BalanceRow[] = [];
  try {
    balances = (await getUpdateBalances(getPrisma(), userId)).rows;
  } catch (error) {
    console.error("[update-balance] could not load", error);
  }
  if (balances.length === 0) return null;
  return <UpdateBalance key={balances.map((r) => `${r.id}:${r.amountPaise}`).join(",")} rows={balances} setOpeningBalance={setOpeningBalanceAction} />;
}

export default async function AppLayout({ children }: LayoutProps<"/">) {
  // Verified with Supabase on the server for every request to a protected page.
  const user = await requireUser();

  const [navLayout, access, general, focus] = await Promise.all([
    // How this user arranged the side navigator. If it cannot be read the built-in layout is used, so the app always opens.
    getNavLayout(getPrisma(), user.id).catch((error): NavLayout => {
      console.error("[navigation] could not load the layout", error);
      return DEFAULT_LAYOUT;
    }),
    accessOf(user.id),
    // Settings > General: theme colours, light or dark mode, the clock's format, the logo and the Assistant's default.
    getGeneral(getPrisma(), user.id),
    // How long a focus round and its break are, for the timer that runs on every page.
    getSettings(getPrisma(), user.id)
      .then((s) => s.scroll.focus)
      .catch((error) => {
        console.error("[focus] could not load the settings", error);
        return scrollSchema.parse({}).focus;
      }),
  ]);
  // Pages outside this user's plan are left out of the menu (and refused if opened).
  const blocked = blockedPages(access);
  const css = themeCss(general.theme);

  // Whether the side navigator was left open (it starts open), so the page opens with the same width it had.
  const navOpen = (await cookies()).get(NAV_OPEN_COOKIE)?.value !== "0";

  return (
    <>
    {/* The two colours chosen in Settings, applied to the whole app (nothing is written for the built-in violet and white). */}
    {css ? <style data-dark-surface={hasDarkSurface(general.theme) ? "" : undefined}>{css}</style> : null}
    <AppShell general={general} user={{ name: user.name, email: user.email }} navLayout={navLayout} navOpen={navOpen} blocked={blocked} navActions={{ save: saveNavLayoutAction, reset: resetNavLayoutAction }} headerExtra={<Suspense fallback={null}><UpdateBalanceButton userId={user.id} /></Suspense>}>
      <ReturnToQuickEntry />
      <ReminderWatcher due={dueRemindersAction} complete={completeReminderAction} snooze={snoozeReminderAction} dismiss={dismissReminderAction} checkin={scrollCheckinAction} moveTasks={moveUnfinishedAction} />
      <AlarmRinger load={ringsAction} stop={stopRingAction} />
      <PhoneAlerts load={phoneAlertsAction} />
      <FocusWidget userId={user.id} focus={focus} save={saveFocusAction} />
      {children}
    </AppShell>
    </>
  );
}
