import type { Metadata } from "next";
import type React from "react";
import { DatabaseUnavailable } from "@/components/shared/database-unavailable";
import { PageHeader } from "@/components/shared/page-header";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { FoodGridPage } from "@/features/food/components/food-grid-page";
import { deleteProfileAction, entryAmountAction, profileHiddenAction, profilesAction, saveProfileAction, toggleMealAction } from "@/features/food-profiles/actions";
import { FoodProfileSwitcher } from "@/features/food-profiles/components/profile-switcher";
import { ProfilesView } from "@/features/food-profiles/components/profiles-view";
import { listProfiles, monthEntries } from "@/features/food-profiles/server/service";
import { istDateOf } from "@/features/quick-pay/datetime";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";
import { getSettings } from "@/features/quick-pay/server/prefs";

export const metadata: Metadata = { title: "Monthly Food Tracking" };

/**
 * Monthly Food Tracking, with a profile dropdown at the top. "Monthly Subscription" is the original day-by-day records (saved from
 * Quick Entry); every other profile (Outside Food, a hotel…) has its own meal slots and totals. "+ New profile" makes one here.
 */
export default async function FoodPage({ searchParams }: PageProps<"/food">) {
  const params = await searchParams;
  const asked = typeof params.profile === "string" ? params.profile : "";
  const user = await requireUser();
  const today = istDateOf(new Date());
  let profiles: Awaited<ReturnType<typeof listProfiles>>;
  let props: React.ComponentProps<typeof ProfilesView> | null = null;
  let builtInName = "Monthly Subscription";
  try {
    const db = getPrisma();
    await ensureUserSetup(db, user);
    profiles = await listProfiles(db, user.id);
    builtInName = (await getSettings(db, user.id)).foodTrack.builtInName;
    const chosen = profiles.find((p) => p.id === asked);
    if (chosen || asked === "new") {
      const month = typeof params.month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(params.month) ? params.month : today.slice(0, 7);
      const entries = chosen ? await monthEntries(db, user.id, chosen.id, month) : [];
      props = {
        today,
        initialMonth: month,
        initialProfileId: chosen?.id ?? null,
        initial: { profiles, entries },
        startNew: asked === "new",
        builtInName,
        actions: { load: profilesAction, save: saveProfileAction, hide: profileHiddenAction, remove: deleteProfileAction, toggle: toggleMealAction, amount: entryAmountAction },
      };
    }
  } catch (error) {
    console.error("[food] could not load profiles", error);
    return (
      <>
        <PageHeader title="Monthly Food Tracking" />
        <DatabaseUnavailable />
      </>
    );
  }
  if (props) return <ProfilesView key={asked} {...props} />;
  return (
    <FoodGridPage
      title="Monthly Food Tracking"
      description={`${builtInName}: every meal saved from Quick Entry, day by day, with its amount.`}
      params={params}
      switcher={<FoodProfileSwitcher profiles={profiles.filter((p) => !p.hidden)} current={null} builtInName={builtInName} />}
    />
  );
}
