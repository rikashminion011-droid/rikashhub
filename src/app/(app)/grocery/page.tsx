import type { Metadata } from "next";
import { DatabaseUnavailable } from "@/components/shared/database-unavailable";
import { PageHeader } from "@/components/shared/page-header";
import { addGroceryAction, copyGroceryAction, deleteGroceryAction, listGroceryAction, reorderGroceryAction, setGroceryStatusAction, updateGroceryAction } from "@/features/grocery/actions";
import { GroceryView } from "@/features/grocery/components/grocery-view";
import { groceryStartMonth, type GrocerySettings } from "@/features/grocery/model";
import { groceryPlaces, listGrocery, type GroceryItem } from "@/features/grocery/server/service";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { istDateOf } from "@/features/quick-pay/datetime";
import { getSettings } from "@/features/quick-pay/server/prefs";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";

export const metadata: Metadata = { title: "Grocery Notes" };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function GroceryPage({ searchParams }: PageProps<"/grocery">) {
  const user = await requireUser();
  const params = await searchParams;
  const today = istDateOf(new Date());

  let settings: GrocerySettings;
  let month: string;
  let items: GroceryItem[];
  let places: string[];
  try {
    const db = getPrisma();
    await ensureUserSetup(db, user);
    settings = (await getSettings(db, user.id)).grocery;
    // The month in the address, else the default chosen in Settings (the current month to begin with).
    const asked = one(params.month);
    month = /^\d{4}-(0[1-9]|1[0-2])$/.test(asked) ? asked : groceryStartMonth(today, settings.defaultPeriod);
    [items, places] = await Promise.all([listGrocery(db, user.id, month), groceryPlaces(db, user.id)]);
  } catch (error) {
    console.error("[grocery] could not load", error);
    return (
      <>
        <PageHeader title="Grocery Notes" />
        <DatabaseUnavailable />
      </>
    );
  }

  return (
    <GroceryView
      month={month}
      today={today}
      initialItems={items}
      settings={settings}
      places={places}
      actions={{ add: addGroceryAction, update: updateGroceryAction, setStatus: setGroceryStatusAction, remove: deleteGroceryAction, copy: copyGroceryAction, reorder: reorderGroceryAction, list: listGroceryAction }}
    />
  );
}
