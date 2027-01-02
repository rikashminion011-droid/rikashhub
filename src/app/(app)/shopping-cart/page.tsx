import type { Metadata } from "next";
import { DatabaseUnavailable } from "@/components/shared/database-unavailable";
import { PageHeader } from "@/components/shared/page-header";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { istDateOf } from "@/features/quick-pay/datetime";
import { getSettings } from "@/features/quick-pay/server/prefs";
import { addCartItemAction, deleteCartItemAction, saveCartViewAction, updateCartItemAction } from "@/features/shopping-cart/actions";
import { CartView } from "@/features/shopping-cart/components/cart-view";
import { listCartCategories, listCartItems, type CartCategory, type CartItem } from "@/features/shopping-cart/server/service";
import type { HubRow } from "@/features/hub/model";
import { listItems } from "@/features/hub/server/service";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";

export const metadata: Metadata = { title: "Shopping Cart" };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ShoppingCartPage({ searchParams }: PageProps<"/shopping-cart">) {
  const user = await requireUser();
  const params = await searchParams;
  const currentMonth = istDateOf(new Date()).slice(0, 7);
  let month: string | null = currentMonth;
  let categoryId: string | null = null;

  let items: CartItem[];
  let categories: CartCategory[];
  let extras: HubRow[];
  try {
    const db = getPrisma();
    await ensureUserSetup(db, user);
    // The address wins; without it, the filters chosen last time (kept in the account), then the current month. "all" is every month or category.
    const saved = (await getSettings(db, user.id)).cartView;
    const rawMonth = one(params.month) || saved.month;
    month = rawMonth === "all" ? null : /^\d{4}-(0[1-9]|1[0-2])$/.test(rawMonth) ? rawMonth : currentMonth;
    const rawCategory = one(params.cat) || saved.categoryId;
    categoryId = UUID.test(rawCategory) ? rawCategory : null;
    categories = await listCartCategories(db, user.id);
    // A category deleted since it was chosen must not leave the page empty.
    if (!categories.some((c) => c.id === categoryId)) categoryId = null;
    [items, extras] = await Promise.all([listCartItems(db, user.id, { month, categoryId }), listItems(db, user.id, "cart", "cartSub")]);
  } catch (error) {
    console.error("[shopping-cart] could not load", error);
    return (
      <>
        <PageHeader title="Shopping Cart" />
        <DatabaseUnavailable />
      </>
    );
  }

  return (
    <>
      <PageHeader title="Shopping Cart" />
      <CartView items={items} extras={extras} categories={categories} month={month} categoryId={categoryId} currentMonth={currentMonth} actions={{ saveView: saveCartViewAction, add: addCartItemAction, update: updateCartItemAction, remove: deleteCartItemAction }} />
    </>
  );
}
