import type { Metadata } from "next";
import type React from "react";
import { DatabaseUnavailable } from "@/components/shared/database-unavailable";
import { PageHeader } from "@/components/shared/page-header";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { deleteProfileAction, entryAmountAction, profileHiddenAction, profilesAction, saveProfileAction, toggleMealAction } from "@/features/food-profiles/actions";
import { ProfilesView } from "@/features/food-profiles/components/profiles-view";
import { listProfiles, monthEntries } from "@/features/food-profiles/server/service";
import { istDateOf } from "@/features/quick-pay/datetime";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";

export const metadata: Metadata = { title: "Food Profiles" };

export default async function FoodProfilesPage({ searchParams }: PageProps<"/food-profiles">) {
  const user = await requireUser();
  const today = istDateOf(new Date());
  const params = await searchParams;
  const month = typeof params.month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(params.month) ? params.month : today.slice(0, 7);
  let props: React.ComponentProps<typeof ProfilesView>;
  try {
    const db = getPrisma();
    await ensureUserSetup(db, user);
    const profiles = await listProfiles(db, user.id);
    const asked = typeof params.profile === "string" ? params.profile : null;
    const first = profiles.find((p) => p.id === asked) ?? profiles.find((p) => !p.hidden) ?? null;
    const entries = first ? await monthEntries(db, user.id, first.id, month) : [];
    props = { today: today, initialMonth: month, initialProfileId: first?.id ?? null, initial: { profiles, entries }, actions: { load: profilesAction, save: saveProfileAction, hide: profileHiddenAction, remove: deleteProfileAction, toggle: toggleMealAction, amount: entryAmountAction } };
  } catch (error) {
    console.error("[food-profiles] could not load", error);
    return (
      <>
        <PageHeader title="Food Profiles" />
        <DatabaseUnavailable />
      </>
    );
  }
  return <ProfilesView {...props} />;
}
