import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { DatabaseUnavailable } from "@/components/shared/database-unavailable";
import { PageHeader } from "@/components/shared/page-header";
import {
  addBankAction,
  addCategoryAction,
  addSubBankAction,
  addSubCategoryAction,
  removeBankAction,
  removeCategoryAction,
  renameBankAction,
  renameCategoryAction,
  resetSettingsAction,
  saveSettingsAction,
  setKeywordsAction,
} from "@/features/quick-pay/actions";
import { SettingsCenter } from "@/features/quick-pay/components/settings-center";
import { isSettingsPage, readSettingsTab, type SettingsTab } from "@/features/quick-pay/settings-tabs";
import { addFoodItemAction, deleteFoodItemAction, setMealPriceAction, updateFoodItemAction } from "@/features/food/actions";
import { getFoodPricing } from "@/features/food/server/service";
import type { FoodPricing } from "@/features/food/types";
import { getBankTree, getCategoryTree, getQuickPayOptions } from "@/features/quick-pay/server/settings";
import type { BankTreeNode, CategoryTreeNode, QuickPayOptions } from "@/features/quick-pay/types";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { addPersonAction, removePersonAction, renamePersonAction } from "@/features/users/actions";
import { listPeople } from "@/features/users/server/service";
import type { PersonRow } from "@/features/users/types";
import { accessOf, requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";
import { ALL_NAV_ITEMS } from "@/config/navigation";
import { addPortalAction, removePortalAction, renamePortalAction, setCardInfoAction } from "@/features/credit-portal/actions";
import { listPortals, type PortalRow } from "@/features/credit-portal/server/service";
import { saveProfileAction } from "@/features/general/actions";
import { getProfile, type ProfileData } from "@/features/general/server";
import { getNavLayout } from "@/features/navigation/server/service";
import { titleOf } from "@/features/navigation/model";
import { blockedPages } from "@/features/users/plans";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage({ searchParams }: PageProps<"/quick-pay/settings">) {
  const user = await requireUser();
  const params = await searchParams;
  const tab: SettingsTab = readSettingsTab(params.tab);

  let banks: BankTreeNode[];
  let categories: CategoryTreeNode[];
  let creditCategories: CategoryTreeNode[];
  let people: PersonRow[];
  let options: QuickPayOptions;
  let gpayOptions: QuickPayOptions;
  let food: FoodPricing;
  let profile: ProfileData;
  let portals: PortalRow[];
  let pages: { href: string; title: string }[];
  try {
    const db = getPrisma();
    await ensureUserSetup(db, user);
    [banks, categories, creditCategories, people, options, gpayOptions, food] = await Promise.all([getBankTree(db, user.id), getCategoryTree(db, user.id, "DEBIT"), getCategoryTree(db, user.id, "CREDIT"), listPeople(db, user.id), getQuickPayOptions(db, user.id), getQuickPayOptions(db, user.id, "gpay"), getFoodPricing(db, user.id)]);
    const [layout, access] = await Promise.all([getNavLayout(db, user.id), accessOf(user.id)]);
    const blocked = new Set(blockedPages(access));
    // The pages you can open, named as in your menu, in menu order: for the start page and the phone footer.
    const inMenu = layout.sections.flatMap((sec) => sec.itemIds);
    pages = [...inMenu, ...ALL_NAV_ITEMS.map((i) => i.href).filter((h) => !inMenu.includes(h))].filter((h) => !blocked.has(h)).map((href) => ({ href, title: titleOf(layout, href) }));
    [profile, portals] = await Promise.all([getProfile(db, user.id, user.name), listPortals(db, user.id)]);
  } catch (error) {
    console.error("[quick-pay] could not load settings", error);
    return (
      <>
        <PageHeader title="Settings" />
        <DatabaseUnavailable />
      </>
    );
  }

  return (
    <>
      <div className="mx-auto w-full max-w-3xl">
        <PageHeader
          title="Settings"
          description="Choose a page, then set it up section by section. Changes apply across the whole app as soon as you save."
          actions={
            <Link href="/quick-pay" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
              <ArrowLeft className="size-3.5" /> Back to Quick Entry
            </Link>
          }
        />
      </div>
      <SettingsCenter
        initialTab={tab}
        initialPage={isSettingsPage(params.page) ? params.page : params.tab ? "quick-entry" : "general"}
        profile={profile}
        pages={pages}
        portals={portals}
        banks={banks}
        categories={categories}
        creditCategories={creditCategories}
        people={people}
        options={options}
        gpaySettings={gpayOptions.settings}
        food={food}
        actions={{
          addBank: addBankAction,
          addSubBank: addSubBankAction,
          renameBank: renameBankAction,
          removeBank: removeBankAction,
          addCategory: addCategoryAction,
          addSubCategory: addSubCategoryAction,
          renameCategory: renameCategoryAction,
          removeCategory: removeCategoryAction,
          setKeywords: setKeywordsAction,
          save: saveSettingsAction,
          reset: resetSettingsAction,
          people: { addPerson: addPersonAction, renamePerson: renamePersonAction, removePerson: removePersonAction },
          saveProfile: saveProfileAction,
          portals: { add: addPortalAction, rename: renamePortalAction, remove: removePortalAction, setCardInfo: setCardInfoAction },
          food: { addItem: addFoodItemAction, updateItem: updateFoodItemAction, deleteItem: deleteFoodItemAction, setMealPrice: setMealPriceAction },
        }}
      />
    </>
  );
}
