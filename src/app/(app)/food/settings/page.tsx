import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { DatabaseUnavailable } from "@/components/shared/database-unavailable";
import { PageHeader } from "@/components/shared/page-header";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { addFoodItemAction, deleteFoodItemAction, setMealPriceAction, updateFoodItemAction } from "@/features/food/actions";
import { FoodSettings } from "@/features/food/components/food-settings";
import { FoodTrackPanel } from "@/features/food/components/food-track-settings";
import { listFoodProfilesAction, saveProfileAction } from "@/features/food-profiles/actions";
import { resetSettingsAction, saveSettingsAction } from "@/features/quick-pay/actions";
import { getSettings } from "@/features/quick-pay/server/prefs";
import type { FoodTrackSettings } from "@/features/food/track";
import { getFoodPricing } from "@/features/food/server/service";
import type { FoodPricing } from "@/features/food/types";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";

export const metadata: Metadata = { title: "Customize Food" };

export default async function FoodSettingsPage() {
  const user = await requireUser();

  let pricing: FoodPricing;
  let track: FoodTrackSettings;
  try {
    const db = getPrisma();
    await ensureUserSetup(db, user);
    pricing = await getFoodPricing(db, user.id);
    track = (await getSettings(db, user.id)).foodTrack;
  } catch (error) {
    console.error("[food] could not load settings", error);
    return (
      <>
        <PageHeader title="Customize Food" />
        <DatabaseUnavailable />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Customize Food"
        description="Prices for each meal and food item, names, the word for Nil, meals Nil by default, and which days Monthly Food Tracking shows."
        actions={
          <Link href="/food" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
            <ArrowLeft className="size-3.5" /> Back to Monthly Food Tracking
          </Link>
        }
      />
      <div className="max-w-3xl space-y-6">
        <FoodTrackPanel initial={track} actions={{ save: saveSettingsAction, reset: resetSettingsAction }} load={listFoodProfilesAction} save={saveProfileAction} />
        <h2 className="pt-2 text-lg font-semibold">{track.builtInName}: prices</h2>
        <FoodSettings
          initial={pricing}
          actions={{ addItem: addFoodItemAction, updateItem: updateFoodItemAction, deleteItem: deleteFoodItemAction, setMealPrice: setMealPriceAction }}
        />
      </div>
    </>
  );
}
