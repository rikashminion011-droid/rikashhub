import { cookies } from "next/headers";
import { AppShell } from "@/components/layout/app-shell";
import { NAV_OPEN_COOKIE } from "@/components/layout/nav-cookie";
import { ReturnToQuickEntry } from "@/components/layout/return-to-quick-entry";
import { getUpdateBalances, type BalanceRow } from "@/features/monthly-due/server/service";
import { UpdateBalance } from "@/features/monthly-due/components/update-balance";
import { setOpeningBalanceAction } from "@/features/quick-pay/actions";
import { resetNavLayoutAction, saveNavLayoutAction } from "@/features/navigation/actions";
import { DEFAULT_LAYOUT, type NavLayout } from "@/features/navigation/model";
import { getNavLayout } from "@/features/navigation/server/service";
import { completeReminderAction, dismissReminderAction, dueRemindersAction, snoozeReminderAction } from "@/features/reminders/actions";
import { ReminderWatcher } from "@/features/reminders/components/reminder-watcher";
import { blockedPages } from "@/features/users/plans";
import { accessOf, requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";
import { themeCss } from "@/features/general/model";
import { getGeneral } from "@/features/general/server";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  // Verified with Supabase on the server for every request to a protected page.
  const user = await requireUser();

  // How this user arranged the side navigator. If it cannot be read the built-in layout is used, so the app always opens.
  let navLayout: NavLayout = DEFAULT_LAYOUT;
  try {
    navLayout = await getNavLayout(getPrisma(), user.id);
  } catch (error) {
    console.error("[navigation] could not load the layout", error);
  }

  // The money in each bank and Cash, for the Update Balance button in the header. The app opens without it if it cannot be read.
  let balances: BalanceRow[] = [];
  try {
    balances = (await getUpdateBalances(getPrisma(), user.id)).rows;
  } catch (error) {
    console.error("[update-balance] could not load", error);
  }

  // Pages outside this user's plan are left out of the menu (and refused if opened).
  const blocked = blockedPages(await accessOf(user.id));

  // Settings > General: theme colours, light or dark mode, the clock's format, the logo and the Assistant's default.
  const general = await getGeneral(getPrisma(), user.id);
  const css = themeCss(general.theme);

  // Whether the side navigator was left open (it starts open), so the page opens with the same width it had.
  const navOpen = (await cookies()).get(NAV_OPEN_COOKIE)?.value !== "0";

  return (
    <>
    {/* The two colours chosen in Settings, applied to the whole app (nothing is written for the built-in violet and white). */}
    {css ? <style>{css}</style> : null}
    <AppShell general={general} user={{ name: user.name, email: user.email }} navLayout={navLayout} navOpen={navOpen} blocked={blocked} navActions={{ save: saveNavLayoutAction, reset: resetNavLayoutAction }} headerExtra={balances.length > 0 ? <UpdateBalance key={balances.map((r) => `${r.id}:${r.amountPaise}`).join(",")} rows={balances} setOpeningBalance={setOpeningBalanceAction} /> : null}>
      <ReturnToQuickEntry />
      <ReminderWatcher due={dueRemindersAction} complete={completeReminderAction} snooze={snoozeReminderAction} dismiss={dismissReminderAction} />
      {children}
    </AppShell>
    </>
  );
}
