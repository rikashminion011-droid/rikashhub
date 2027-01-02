"use client";

import { ChevronLeft, ChevronRight, ExternalLink, Pencil, Plus, Trash2 } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DatePicker, MonthPicker } from "@/components/shared/date-picker";
import { ConfirmDialog } from "@/components/shared/option-dialogs";
import { Button } from "@/components/ui/button";
import { SearchSelect } from "@/components/shared/search-select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { deleteItemAction, saveItemAction } from "@/features/hub/actions";
import { CART_STATUS, CART_STATUS_LABEL, fileUrl, type CartStatus, type HubData, type HubRow } from "@/features/hub/model";
import { Field } from "@/features/life/components/fields";
import { formatDay, formatTime } from "@/features/life/dates";
import { istDateOf, istInstant, istTimeOf } from "@/features/quick-pay/datetime";
import { formatINR } from "@/lib/finance";
import { parseAmountInput } from "@/lib/finance/money";
import { useTxParams } from "@/features/quick-pay/components/use-tx-params";
import { cn } from "@/lib/utils";
import type { CartActions } from "../actions";
import type { CartCategory, CartItem } from "../server/service";
import { CartItemDialog, type CartExtra } from "./cart-item-dialog";

const entryDate = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric" });
/** The date an item was put in the cart, in India time: "06 Dec 2026". */
const entryLabel = (iso: string) => entryDate.format(new Date(iso));

const monthName = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", month: "long", year: "numeric" });
export const monthLabel = (month: string) => monthName.format(new Date(`${month}-01T00:00:00Z`));

/** "2026-11" moved by a number of months. */
export function shiftMonth(month: string, by: number): string {
  const total = Number(month.slice(0, 4)) * 12 + (Number(month.slice(5, 7)) - 1) + by;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

const SHOWN = ["cart", "cartSub"] as const;
const NO_EXTRA: HubData<"cart"> = { status: "PLANNED", boughtAt: null, pricePaise: null, pictures: [], subId: null, note: "" };
const STATUS_TONE: Record<CartStatus, string> = {
  PLANNED: "border-input bg-background",
  ORDERED: "border-sky-500/40 bg-sky-500/10",
  PURCHASED: "border-emerald-500/40 bg-emerald-500/10",
  DROPPED: "border-input bg-muted text-muted-foreground",
};

/** When it was bought and for how much. */
function BoughtDialog({ name, data, onClose, onSave }: { name: string; data: HubData<"cart">; onClose: () => void; onSave: (boughtAt: string, pricePaise: number | null) => Promise<string | null> }) {
  const at = data.boughtAt ? new Date(data.boughtAt) : new Date();
  const [date, setDate] = useState(istDateOf(at));
  const [time, setTime] = useState(istTimeOf(at));
  const [price, setPrice] = useState(data.pricePaise !== null ? String(data.pricePaise / 100) : "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <form
          noValidate
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const paise = price.trim() ? parseAmountInput(price) : null;
            if (price.trim() && paise === null) return setError("Check the price.");
            if (!date || !time) return setError("Choose the date and time.");
            setBusy(true);
            const err = await onSave(istInstant(date, time).toISOString(), paise);
            setBusy(false);
            if (err) setError(err);
            else onClose();
          }}
        >
          <DialogHeader>
            <DialogTitle>Bought: {name}</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Purchase date">
              <DatePicker value={date} onChange={setDate} ariaLabel="Purchase date" />
            </Field>
            <Field label="Time">
              <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="text-base sm:text-sm" />
            </Field>
          </div>
          <Field label="Price (optional)">
            <Input inputMode="decimal" placeholder="₹" value={price} onChange={(e) => setPrice(e.target.value)} className="text-base tabular-nums sm:text-sm" />
          </Field>
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button type="submit" disabled={busy}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Adds, renames and deletes the sub categories of a category. Items of a deleted one stay in the category. */
function SubDialog({ categoryId, name, subs, onClose, onRows }: { categoryId: string; name: string; subs: HubRow<"cartSub">[]; onClose: () => void; onRows: (rows: HubRow[]) => void }) {
  const [text, setText] = useState("");
  const took = (r: Awaited<ReturnType<typeof saveItemAction>>) => {
    if (r.ok) onRows(r.items);
    else toast.error(r.error);
    return r.ok;
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Sub categories of {name}</DialogTitle>
        </DialogHeader>
        <ul className="space-y-1.5">
          {subs.map((x) => (
            <li key={x.id} className="flex items-center gap-1">
              <Input
                aria-label={`Name of ${x.data.name}`}
                defaultValue={x.data.name}
                maxLength={60}
                onBlur={async (e) => {
                  const next = e.target.value.trim();
                  if (next && next !== x.data.name) took(await saveItemAction({ show: SHOWN, kind: "cartSub", id: x.id, data: { name: next } }));
                }}
                className="text-base sm:text-sm"
              />
              <Button type="button" size="icon-sm" variant="ghost" aria-label={`Delete ${x.data.name}`} onClick={async () => took(await deleteItemAction({ show: SHOWN, id: x.id }))}>
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
        <form
          className="flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (text.trim() && took(await saveItemAction({ show: SHOWN, kind: "cartSub", refId: categoryId, data: { name: text } }))) setText("");
          }}
        >
          <Input aria-label="New sub category" placeholder="New sub category" value={text} maxLength={60} onChange={(e) => setText(e.target.value)} className="text-base sm:text-sm" />
          <Button type="submit" variant="outline">
            <Plus /> Add
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * The Shopping Cart page: category chips (every category, new ones included, scrolling sideways on a phone), a month and year
 * filter with previous / next and All Months, the totals of bought and not bought, and a card for each item. The two filters live in the address, each changing on its own
 * without touching the other.
 */
export function CartView({ items: loaded, extras, categories, month, categoryId, currentMonth, actions }: { items: CartItem[]; /** Status, pictures and sub categories (see hub/model). */ extras: HubRow[]; categories: CartCategory[]; /** "YYYY-MM", or null for every month. */ month: string | null; categoryId: string | null; currentMonth: string; actions: CartActions }) {
  const router = useRouter();
  const { go } = useTxParams();
  /** Shows the choice at once and keeps it in the account, so it is still there after a refresh or signing in again. */
  const choose = (changes: { month?: string; cat?: string }) => {
    go(changes);
    const cat = changes.cat ?? categoryId ?? "";
    void actions
      .saveView({ month: changes.month ?? month ?? "all", categoryId: cat === "all" ? "" : cat })
      .then((r) => !r.ok && toast.error(`The filter is not remembered: ${r.error}`))
      .catch(() => toast.error("The filter is not remembered. Check your connection."));
  };
  // The page loads again after a change to the items; what is saved here shows at once.
  const [saved, setSaved] = useState<{ from: HubRow[]; rows: HubRow[] }>({ from: extras, rows: extras });
  const rows = saved.from === extras ? saved.rows : extras;
  const setRows = (next: HubRow[]) => setSaved({ from: extras, rows: next });
  const subs = rows.filter((r): r is HubRow<"cartSub"> => r.kind === "cartSub");
  const dataOf = (id: string) => rows.find((r): r is HubRow<"cart"> => r.kind === "cart" && r.refId === id)?.data ?? NO_EXTRA;
  const [show, setShow] = useState<"all" | "open" | "bought">("all");
  const [subChosen, setSub] = useState<string | null>(null);
  const [managing, setManaging] = useState(false);
  const [buying, setBuying] = useState<CartItem | null>(null);
  const subsHere = categoryId ? subs.filter((x) => x.refId === categoryId) : [];
  const sub = subsHere.some((x) => x.id === subChosen) ? subChosen : null;
  const inSub = loaded.filter((i) => !sub || dataOf(i.id).subId === sub);
  const bought = (i: CartItem) => dataOf(i.id).status === "PURCHASED";
  const items = inSub.filter((i) => show === "all" || (show === "bought") === bought(i));
  const boughtItems = inSub.filter(bought);
  const spent = boughtItems.reduce((s, i) => s + (dataOf(i.id).pricePaise ?? 0), 0);

  const store = async (itemId: string, data: HubData<"cart">): Promise<string | null> => {
    const r = await saveItemAction({ show: SHOWN, kind: "cart", refId: itemId, data }).catch(() => ({ ok: false as const, error: "Not saved. Check your connection and try again." }));
    if (!r.ok) return r.error;
    setRows(r.items);
    return null;
  };
  const saveExtra: CartExtra["save"] = async (itemId, itemCategory, data, newSub) => {
    let subId = itemCategory ? data.subId : null;
    if (newSub.trim() && itemCategory) {
      const same = subs.find((x) => x.refId === itemCategory && x.data.name.toLowerCase() === newSub.trim().toLowerCase());
      if (same) subId = same.id;
      else {
        const made = await saveItemAction({ show: SHOWN, kind: "cartSub", refId: itemCategory, data: { name: newSub } });
        if (!made.ok) return made.error;
        subId = made.id;
      }
    }
    return store(itemId, { ...data, subId });
  };
  const extraOf = (i: CartItem | null): CartExtra => ({ data: i ? dataOf(i.id) : { ...NO_EXTRA, subId: sub }, subs, save: saveExtra });
  const setStatus = async (i: CartItem, status: CartStatus) => {
    if (status === "PURCHASED") return setBuying(i);
    const error = await store(i.id, { ...dataOf(i.id), status, boughtAt: null });
    if (error) toast.error(error);
  };
  const statusControl = (i: CartItem) => (
    <SearchSelect aria-label={`Status of ${i.name}`} value={dataOf(i.id).status} onChange={(e) => void setStatus(i, e.target.value as CartStatus)} className={cn("h-8 w-full min-w-28 rounded-lg border px-2 text-xs font-medium", STATUS_TONE[dataOf(i.id).status])}>
      {CART_STATUS.map((s) => (
        <option key={s} value={s}>
          {CART_STATUS_LABEL[s]}
        </option>
      ))}
    </SearchSelect>
  );
  const boughtLine = (i: CartItem) => {
    const d = dataOf(i.id);
    if (d.status !== "PURCHASED" || !d.boughtAt) return null;
    const at = new Date(d.boughtAt);
    return (
      <button type="button" onClick={() => setBuying(i)} className="text-left text-xs text-muted-foreground underline-offset-4 hover:underline">
        {formatDay(istDateOf(at))}, {formatTime(istTimeOf(at))}
        {d.pricePaise !== null ? <span className="font-medium text-foreground tabular-nums"> · {formatINR(d.pricePaise)}</span> : null}
      </button>
    );
  };
  const subName = (i: CartItem) => subs.find((x) => x.id === dataOf(i.id).subId)?.data.name;
  const [editing, setEditing] = useState<CartItem | null>(null);
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<CartItem | null>(null);

  const chip = (label: string, active: boolean, onClick: () => void) => (
    <button key={label} type="button" aria-pressed={active} onClick={onClick} className={cn("h-9 shrink-0 rounded-full border px-4 text-sm font-medium whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50", active ? "border-primary bg-primary text-primary-foreground" : "border-input bg-background hover:bg-muted")}>
      {label}
    </button>
  );
  const arrow = "flex size-10 shrink-0 items-center justify-center rounded-lg border border-input bg-background outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50";

  return (
    <div className="min-w-0 space-y-4">
      {/* Categories: one row that scrolls sideways inside its own box, so the page itself never grows wider */}
      <div className="-mx-1 min-w-0 overflow-x-auto px-1 pb-1 [scrollbar-width:thin]">
        <div className="flex w-max gap-2" role="group" aria-label="Categories">
          {chip("All", categoryId === null, () => choose({ cat: "all" }))}
          {categories.map((c) => chip(c.name, categoryId === c.id, () => choose({ cat: c.id })))}
        </div>
      </div>

      {categoryId ? (
        <div className="-mx-1 min-w-0 overflow-x-auto px-1 pb-1 [scrollbar-width:thin]">
          <div className="flex w-max gap-1.5" role="group" aria-label="Sub categories">
            {[{ id: null, name: "All of it" }, ...subsHere.map((x) => ({ id: x.id, name: x.data.name }))].map((x) => (
              <button key={x.id ?? "all"} type="button" aria-pressed={sub === x.id} onClick={() => setSub(x.id)} className={cn("h-8 shrink-0 rounded-full border px-3 text-xs font-medium whitespace-nowrap", sub === x.id ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted")}>
                {x.name}
              </button>
            ))}
            <button type="button" onClick={() => setManaging(true)} className="h-8 shrink-0 rounded-full border border-dashed px-3 text-xs font-medium text-muted-foreground hover:bg-muted">
              Edit sub categories
            </button>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1.5" role="group" aria-label="Month and year">
          <button type="button" aria-label="Previous month" disabled={month === null} onClick={() => month && choose({ month: shiftMonth(month, -1) })} className={cn(arrow, "disabled:opacity-40")}>
            <ChevronLeft className="size-4" />
          </button>
          <MonthPicker value={month ?? ""} ariaLabel="Month and year" className="w-48" onChange={(m) => m && choose({ month: m })} />
          <button type="button" aria-label="Next month" disabled={month === null} onClick={() => month && choose({ month: shiftMonth(month, 1) })} className={cn(arrow, "disabled:opacity-40")}>
            <ChevronRight className="size-4" />
          </button>
        </div>
        {chip("All Months", month === null, () => choose({ month: month === null ? currentMonth : "all" }))}
        <Button type="button" className="ml-auto" onClick={() => setAdding(true)}>
          <Plus /> Add item
        </Button>
      </div>

      <div className="grid grid-cols-3 gap-2" role="group" aria-label="Show">
        {(
          [
            ["all", "Total items", inSub.length, ""],
            ["bought", "Bought", boughtItems.length, spent ? formatINR(spent) : ""],
            ["open", "Not bought", inSub.length - boughtItems.length, ""],
          ] as const
        ).map(([id, label, count, note]) => (
          <button key={id} type="button" aria-pressed={show === id} onClick={() => setShow(id)} className={cn("rounded-xl border px-3 py-2 text-left", show === id ? "border-primary bg-primary/5" : "bg-card hover:bg-muted/40")}>
            <span className="block text-xs text-muted-foreground">{label}</span>
            <span className="text-lg font-semibold tabular-nums">{count}</span>
            {note ? <span className="ml-1.5 text-xs text-muted-foreground tabular-nums">{note}</span> : null}
          </button>
        ))}
      </div>

      {items.length === 0 ? (
        <p className="rounded-xl border border-dashed py-12 text-center text-sm text-muted-foreground">Nothing in the cart for this month and category. Use Add item to plan a purchase.</p>
      ) : (
        <>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {items.map((i, index) => {
              const d = dataOf(i.id);
              const [first, ...others] = d.pictures;
              return (
                <li key={i.id} className={cn("flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-card", d.status === "DROPPED" && "opacity-60")}>
                  {first ? (
                    <a href={fileUrl(first)} target="_blank" rel="noopener noreferrer" className="relative block aspect-[4/3] bg-muted">
                      <Image src={fileUrl(first)} alt={i.name} fill unoptimized className="object-contain" />
                      {others.length ? <span className="absolute right-2 bottom-2 rounded-full bg-black/65 px-2 py-0.5 text-xs font-medium text-white">+{others.length}</span> : null}
                    </a>
                  ) : null}
                  <div className="flex flex-1 flex-col gap-2 p-3">
                    <div className="flex items-start gap-1">
                      <div className="min-w-0 flex-1">
                        <p className="text-xs text-muted-foreground">
                          <span className="font-semibold text-primary">Item {index + 1}</span> · {entryLabel(i.createdAt)}
                        </p>
                        <p className="font-semibold break-words">{i.name}</p>
                      </div>
                      <Button variant="ghost" size="icon-sm" aria-label={`Edit ${i.cartLabel}`} onClick={() => setEditing(i)}>
                        <Pencil />
                      </Button>
                      <Button variant="ghost" size="icon-sm" aria-label={`Delete ${i.cartLabel}`} onClick={() => setDeleting(i)} className="text-muted-foreground hover:text-destructive">
                        <Trash2 />
                      </Button>
                    </div>
                    <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      {i.category ? <span className="rounded-md bg-muted px-2 py-0.5 font-medium text-foreground">{i.category}</span> : null}
                      {subName(i) ? <span className="rounded-md border px-2 py-0.5 font-medium text-foreground">{subName(i)}</span> : null}
                      <span>For {monthLabel(i.plannedMonth)}</span>
                      {i.productLink ? (
                        <a href={i.productLink} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-primary underline-offset-4 hover:underline">
                          Open link <ExternalLink className="size-3" aria-hidden />
                        </a>
                      ) : null}
                    </p>
                    <div className="mt-auto grid grid-cols-2 items-center gap-2">
                      {statusControl(i)}
                      {boughtLine(i)}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}

      <CartItemDialog open={adding} onOpenChange={setAdding} extra={extraOf(null)} item={null} categories={categories} defaultMonth={month ?? currentMonth} actions={actions} />
      <CartItemDialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)} extra={extraOf(editing)} item={editing} categories={categories} defaultMonth={currentMonth} actions={actions} />
      {buying ? (
        <BoughtDialog
          key={buying.id}
          name={buying.name}
          data={dataOf(buying.id)}
          onClose={() => setBuying(null)}
          onSave={async (boughtAt, pricePaise) => {
            const error = await store(buying.id, { ...dataOf(buying.id), status: "PURCHASED", boughtAt, pricePaise });
            if (!error) toast.success(`${buying.name} is bought.`);
            return error;
          }}
        />
      ) : null}
      {managing && categoryId ? <SubDialog categoryId={categoryId} name={categories.find((c) => c.id === categoryId)?.name ?? ""} subs={subsHere} onClose={() => setManaging(false)} onRows={setRows} /> : null}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={deleting ? `Delete ${deleting.cartLabel}?` : "Delete"}
        description={deleting ? `${deleting.name} is removed from the cart. Its number ${deleting.cartLabel} is not used again.` : ""}
        confirmLabel="Delete"
        onConfirm={async () => {
          if (!deleting) return null;
          const r = await actions.remove({ id: deleting.id });
          if (!r.ok) return r.error;
          toast.success("Item deleted.");
          router.refresh();
          return null;
        }}
      />
    </div>
  );
}
