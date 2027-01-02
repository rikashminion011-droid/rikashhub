import type { Metadata } from "next";
import type React from "react";
import { DatabaseUnavailable } from "@/components/shared/database-unavailable";
import { PageHeader } from "@/components/shared/page-header";
import { caloriesAction, copyEntriesAction, deleteEntryAction, deleteFoodAction, saveEntryAction, saveFoodAction, savePhotoFoodsAction } from "@/features/calories/actions";
import { CaloriesView } from "@/features/calories/components/calories-view";
import { canReadPhotos } from "@/features/calories/server/photo";
import { listEntries, listFoods } from "@/features/calories/server/service";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { isDate, plusDays } from "@/features/life/dates";
import { istDateOf } from "@/features/quick-pay/datetime";
import { getSettings } from "@/features/quick-pay/server/prefs";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";

export const metadata: Metadata = { title: "Calories" };

export default async function CaloriesPage({ searchParams }: PageProps<"/calories">) {
  const user = await requireUser();
  const today = istDateOf(new Date());
  const asked = (await searchParams).date;
  const date = isDate(asked) ? asked : today;
  let props: React.ComponentProps<typeof CaloriesView>;
  try {
    const db = getPrisma();
    await ensureUserSetup(db, user);
    const settings = (await getSettings(db, user.id)).calories;
    const [entries, foods] = await Promise.all([listEntries(db, user.id, plusDays(date, -(settings.stripDays - 1)), date), listFoods(db, user.id)]);
    props = { today: today, settings: settings, initialDate: date, initial: { entries, foods }, actions: { load: caloriesAction, saveFood: saveFoodAction, deleteFood: deleteFoodAction, saveEntry: saveEntryAction, deleteEntry: deleteEntryAction, copy: copyEntriesAction, savePhoto: savePhotoFoodsAction }, photos: canReadPhotos() };
  } catch (error) {
    console.error("[calories] could not load", error);
    return (
      <>
        <PageHeader title="Calories" />
        <DatabaseUnavailable />
      </>
    );
  }
  return <CaloriesView {...props} />;
}
