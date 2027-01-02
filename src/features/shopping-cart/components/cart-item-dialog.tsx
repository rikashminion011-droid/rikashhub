"use client";

import { SearchSelect } from "@/components/shared/search-select";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { MonthPicker } from "@/components/shared/date-picker";
import { OthersInput } from "@/components/shared/others-input";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { FilesField } from "@/features/hub/components/files-field";
import type { HubData, HubRow } from "@/features/hub/model";
import { isOthersName } from "@/lib/others";
import type { CartActions } from "../actions";
import type { CartCategory, CartItem } from "../server/service";

const NEW = "__new";

export interface CartExtra {
  data: HubData<"cart">;
  subs: HubRow<"cartSub">[];
  /** Saves the pictures and sub category of the item; a new sub category is given by name. Returns what went wrong. */
  save: (itemId: string, categoryId: string | null, data: HubData<"cart">, newSub: string) => Promise<string | null>;
}

/**
 * Add or edit a Shopping Cart item: its name, the month and year it is planned for, a category (choose one or make a new one
 * right here) and the product link. The cart number is given automatically and never changes.
 */
export function CartItemDialog({
  open,
  onOpenChange,
  item,
  categories,
  defaultMonth,
  actions,
  extra,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The item being edited, or null to add a new one. */
  item: CartItem | null;
  categories: CartCategory[];
  defaultMonth: string;
  actions: Pick<CartActions, "add" | "update">;
  /** On the Shopping Cart page: its pictures and sub category too. */
  extra?: CartExtra;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">{open ? <Body key={item?.id ?? "new"} item={item} categories={categories} defaultMonth={defaultMonth} actions={actions} extra={extra} onClose={() => onOpenChange(false)} /> : null}</DialogContent>
    </Dialog>
  );
}

function Body({ item, categories, defaultMonth, actions, extra, onClose }: { extra?: CartExtra; item: CartItem | null; categories: CartCategory[]; defaultMonth: string; actions: Pick<CartActions, "add" | "update">; onClose: () => void }) {
  const router = useRouter();
  const [name, setName] = useState(item?.name ?? "");
  const [month, setMonth] = useState(item?.plannedMonth ?? defaultMonth);
  const [category, setCategory] = useState<string>(item?.categoryId ?? "");
  const [newCategory, setNewCategory] = useState("");
  const [categoryDetail, setCategoryDetail] = useState(item?.categoryDetail ?? "");
  const categoryIsOthers = isOthersName(category === NEW ? newCategory : categories.find((c) => c.id === category)?.name);
  const [link, setLink] = useState(item?.productLink ?? "");
  const [pictures, setPictures] = useState(extra?.data.pictures ?? []);
  const [subId, setSubId] = useState(extra?.data.subId ?? "");
  const [newSub, setNewSub] = useState("");
  const subs = (extra?.subs ?? []).filter((x) => x.refId === category);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setSaving(true);
    setError(null);
    const body = { name, plannedMonth: month, categoryId: category && category !== NEW ? category : null, newCategory: category === NEW ? newCategory : undefined, categoryDetail: categoryIsOthers ? categoryDetail : undefined, productLink: link };
    const r = item ? await actions.update({ id: item.id, ...body }) : await actions.add(body);
    if (!r.ok) {
      setSaving(false);
      return setError(r.error);
    }
    if (extra) {
      const subStays = subId === NEW || subs.some((x) => x.id === subId);
      const failed = await extra.save(r.item.id, r.item.categoryId, { ...extra.data, pictures, subId: subStays && subId !== NEW ? subId || null : null }, subId === NEW ? newSub : "");
      if (failed) toast.error(`The item is saved, but not its pictures and sub category: ${failed}`);
    }
    setSaving(false);
    toast.success(item ? "Item updated." : `${r.item.cartLabel} added.`);
    router.refresh();
    onClose();
  }

  const field = "h-10 w-full rounded-lg border border-input bg-background px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:text-sm";
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      className="space-y-3"
    >
      <DialogHeader>
        <DialogTitle>{item ? `Edit ${item.cartLabel}` : "Add to Shopping Cart"}</DialogTitle>
      </DialogHeader>
      <div className="space-y-1">
        <label htmlFor="cart-name" className="text-xs font-medium text-muted-foreground">
          Item name
        </label>
        <Input id="cart-name" value={name} maxLength={120} autoFocus={!item} onChange={(e) => setName(e.target.value)} placeholder="What to buy" className="h-10 text-base sm:text-sm" />
      </div>
      <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
        <div className="space-y-1">
          <span className="text-xs font-medium text-muted-foreground">Planned month and year</span>
          <MonthPicker value={month} ariaLabel="Planned month and year" className="w-full" onChange={(m) => m && setMonth(m)} />
        </div>
        <div className="space-y-1">
          <label htmlFor="cart-category" className="text-xs font-medium text-muted-foreground">
            Category
          </label>
          <SearchSelect id="cart-category" value={category} onChange={(e) => setCategory(e.target.value)} className={field}>
            <option value="">No category</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
            <option value={NEW}>+ New category…</option>
          </SearchSelect>
        </div>
      </div>
      {category === NEW ? <Input aria-label="New category name" value={newCategory} maxLength={40} onChange={(e) => setNewCategory(e.target.value)} placeholder="New category name" className="h-10 text-base sm:text-sm" /> : null}
      {categoryIsOthers ? <OthersInput label="Category" value={categoryDetail} onChange={setCategoryDetail} className="h-10" /> : null}
      <div className="space-y-1">
        <label htmlFor="cart-link" className="text-xs font-medium text-muted-foreground">
          Product link (optional)
        </label>
        <Input id="cart-link" inputMode="url" value={link} maxLength={2000} onChange={(e) => setLink(e.target.value)} placeholder="https://…" className="h-10 text-base sm:text-sm" />
      </div>
      {extra ? (
        <>
          {category ? (
            <div className="space-y-1">
              <label htmlFor="cart-sub" className="text-xs font-medium text-muted-foreground">
                Sub category (optional)
              </label>
              <SearchSelect id="cart-sub" value={subId} onChange={(e) => setSubId(e.target.value)} className={field}>
                <option value="">No sub category</option>
                {subs.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.data.name}
                  </option>
                ))}
                <option value={NEW}>+ New sub category…</option>
              </SearchSelect>
              {subId === NEW ? <Input aria-label="New sub category name" value={newSub} maxLength={60} onChange={(e) => setNewSub(e.target.value)} placeholder="New sub category name" className="h-10 text-base sm:text-sm" /> : null}
            </div>
          ) : null}
          <div className="space-y-1">
            <span className="text-xs font-medium text-muted-foreground">Pictures (optional)</span>
            <FilesField value={pictures} onChange={setPictures} />
          </div>
        </>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving}>
          {saving ? <Loader2 className="animate-spin" /> : null} Save
        </Button>
      </DialogFooter>
    </form>
  );
}
