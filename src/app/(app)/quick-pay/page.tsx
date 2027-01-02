import { listFoodProfilesAction, recordProfileMealAction } from "@/features/food-profiles/actions";
import type { Metadata } from "next";
import { Suspense } from "react";
import { DatabaseUnavailable } from "@/components/shared/database-unavailable";
import { ensureUserSetup } from "@/features/expenses/server/service";
import {
  addCategoryAction,
  assignReasonAction,
  deleteEntryAction,
  getEntryAction,
  getOptionsAction,
  getPeriodTotalsAction,
  getRecentCreditsAction,
  listPeriodAction,
  saveEntryAction,
  saveTransferAction,
} from "@/features/quick-pay/actions";
import { getFoodPricingAction, getFoodTotalAction,
  getRecentFoodAction, saveFoodEntryAction } from "@/features/food/actions";
import { EntryModeSwitch } from "@/features/food/components/entry-mode-switch";
import { SleepShortcuts } from "@/features/sleep/components/sleep-shortcuts";
import { loadAlarms } from "@/features/sleep/server/alarms";
import { RECENT_DAYS, loadTracking } from "@/features/sleep/server/tracking";
import { deleteSleepEventAction, sleepCheckinAction, sleepEventAction, sleepReloadAction, updateSleepEventAction } from "@/features/sleep/tracking-actions";
import { withFour } from "@/features/sleep/tracking";
import { QuickEntryForm } from "@/features/quick-pay/components/quick-entry-form";
import { TransactionsPanel } from "@/features/quick-pay/components/transactions-panel";
import { istDateOf } from "@/features/quick-pay/datetime";
import { parseTxFilters } from "@/features/quick-pay/filters";
import { getEntry, listForExport } from "@/features/quick-pay/server/entries";
import { getQuickPayOptions } from "@/features/quick-pay/server/settings";
import type { DayList, EntryDetails, QuickPayOptions } from "@/features/quick-pay/types";
import { addPersonAction } from "@/features/users/actions";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";

export const metadata: Metadata = { title: "Quick Entry" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The Sleep tab. Read on their own, so the entry form does not wait for them. */
async function SleepTab({ userId, settings }: { userId: string; settings: QuickPayOptions["settings"]["sleepTrack"] }) {
  const [data, alarms] = await Promise.all([
    loadTracking(getPrisma(), userId, RECENT_DAYS).catch(() => ({ events: [], checkins: [] })),
    loadAlarms(getPrisma(), userId).catch(() => ({ alarms: [], nap: null, wakes: [], sounds: [] })),
  ]);
  return <SleepShortcuts settings={settings} initial={data} alarms={alarms} nowIso={new Date().toISOString()} actions={{ event: sleepEventAction, update: updateSleepEventAction, remove: deleteSleepEventAction, checkin: sleepCheckinAction, reload: sleepReloadAction }} />;
}

/** Today's transactions and totals. If they cannot be read here, the page asks for them itself. */
async function loadToday(userId: string, today: string): Promise<DayList | null> {
  try {
    return { date: today, ...(await listForExport(getPrisma(), userId, parseTxFilters({ from: today, to: today }), 500)) };
  } catch (error) {
    console.error("[quick-pay] could not load today's transactions", error);
    return null;
  }
}

export default async function QuickPayPage({ searchParams }: PageProps<"/quick-pay">) {
  const user = await requireUser();
  const params = await searchParams;
  const entryId = typeof params.entry === "string" && UUID.test(params.entry) ? params.entry : null;
  const today = istDateOf(new Date());

  let options: QuickPayOptions;
  let entry: EntryDetails | null = null;
  try {
    const db = getPrisma();
    await ensureUserSetup(db, user);
    [options, entry] = await Promise.all([getQuickPayOptions(db, user.id), entryId ? getEntry(db, user.id, entryId) : Promise.resolve(null)]);
  } catch (error) {
    console.error("[quick-pay] could not load from the database", error);
    return <DatabaseUnavailable />;
  }

  // Not awaited: the form is sent to the screen first, and today's list follows, ready before the Transactions tab is opened.
  const todayList = loadToday(user.id, today);

  const adders = { addCategory: addCategoryAction, addPerson: addPersonAction, assignReason: assignReasonAction };
  const entryActions = { saveEntry: saveEntryAction, deleteEntry: deleteEntryAction, getEntry: getEntryAction, getRecentCredits: getRecentCreditsAction, getOptions: getOptionsAction, saveTransfer: saveTransferAction, ...adders };

  return (
    <EntryModeSwitch
      today={today}
      todayList={todayList}
      sleep={
        <Suspense fallback={null}>
          <SleepTab userId={user.id} settings={withFour(options.settings.sleepTrack)} />
        </Suspense>
      }
      getTotals={getPeriodTotalsAction}
      transactionActions={entryActions}
      foodActions={{ getPricing: getFoodPricingAction, saveEntry: saveFoodEntryAction, getTotal: getFoodTotalAction, getRecent: getRecentFoodAction, listProfiles: listFoodProfilesAction, recordProfileMeal: recordProfileMealAction }}
      foodNotesSwitch={options.settings.switch.foodNotes}
      foodNames={{ builtInName: options.settings.foodTrack.builtInName, nilLabel: options.settings.foodTrack.nilLabel }}
      transactions={
        <TransactionsPanel
          today={today}
          options={options}
          actions={{
            listPeriod: listPeriodAction,
            deleteEntry: deleteEntryAction,
            saveEntry: saveEntryAction,
            getEntry: getEntryAction,
            getRecentCredits: getRecentCreditsAction,
            getOptions: getOptionsAction,
            ...adders,
          }}
        />
      }
      payment={
        <QuickEntryForm
          // A different entry means a fresh form (keeps the switcher and the fields in step with the URL).
          key={entry?.id ?? "new"}
          initialOptions={options}
          initialEntry={entry}
          actions={entryActions}
        />
      }
    />
  );
}
