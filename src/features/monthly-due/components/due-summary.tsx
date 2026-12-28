"use client";

import { ChevronDown, Pencil, Plus } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ListViewSwitch, signedINR as signed, useListView } from "@/features/debt/components/list-view";
import { groupItems, type ItemGroup } from "@/features/debt/groups";
import { SOURCE_LABEL } from "@/features/debt/recipient-view";
import type { saveSettingsAction } from "@/features/quick-pay/actions";
import { formatClock, formatLongDate } from "@/features/quick-pay/date-format";
import { istDateOf, istTimeOf } from "@/features/quick-pay/datetime";
import type { DueTicks } from "@/features/quick-pay/settings-model";
import { formatINR } from "@/lib/finance";
import { cn } from "@/lib/utils";
import type { DueActions } from "../actions";
import { BILLS_TITLE, EXPENSES_TITLE, balanceOnTitle, billKey, countedDebt, debtItemKey, itemDate, latestDueDate, tickedFigures, type BoxPeriod, type DueBox } from "../model";
import type { DueOverview, DuePurchase, ExpenseKind, ExpenseRow } from "../server/service";
import { BoxDates } from "./box-dates";
import { MonthlyItemsEditor } from "./monthly-items-editor";

type SaveTicks = typeof saveSettingsAction;
type Key = "myDue" | "bills" | "debt" | "balance" | "after";
type Part = "food" | "hdfc" | "shopping" | "expenses";
type Person = DueOverview["debt"]["people"][number];
type PersonItem = Person["items"][number];

/** A typed list with every row of the months its box covers, for adding and editing. */
export interface EditableList {
  rows: ExpenseRow[];
  scope: string[];
  defaultMonth: string;
}

/** Where My Due's ticks used to be kept (this browser only). They are moved to the account once, then this is cleared. */
const OLD_COUNTED_KEY = "rikash.myDue.counted";

/**
 * The ticks of Monthly Due, saved to the account: they stay after a refresh, on other devices and after signing in again until
 * changed. The screen changes at once; the save follows, and a failed save puts the tick back.
 */
function useTicks(initial: DueTicks, save: SaveTicks): [DueTicks, (next: DueTicks) => void] {
  const [ticks, setTicks] = useState(initial);
  const latest = useRef(initial);
  const update = useCallback(
    (next: DueTicks) => {
      const before = latest.current;
      latest.current = next;
      setTicks(next);
      void save({ section: "dueTicks", value: next }).then(
        (r) => {
          if (r.ok || latest.current !== next) return;
          latest.current = before;
          setTicks(before);
          toast.error(`The tick could not be saved. ${r.error}`);
        },
        () => {
          if (latest.current !== next) return;
          latest.current = before;
          setTicks(before);
          toast.error("The tick could not be saved. Check your connection and try again.");
        },
      );
    },
    [save],
  );
  // Ticks kept in this browser by an earlier version are moved to the account once.
  useEffect(() => {
    try {
      const old = window.localStorage.getItem(OLD_COUNTED_KEY);
      if (!old) return;
      window.localStorage.removeItem(OLD_COUNTED_KEY);
      const parsed = JSON.parse(old) as Partial<DueTicks["myDue"]>;
      const untouched = Object.values(latest.current.myDue).every(Boolean);
      if (untouched && Object.values(parsed).some((v) => v === false)) update({ ...latest.current, myDue: { ...latest.current.myDue, ...parsed } });
    } catch {
      /* storage is blocked or the old value is unreadable: nothing to move */
    }
  }, [update]);
  return [ticks, update];
}

const when = (iso: string) => {
  const d = new Date(iso);
  return `${formatLongDate(istDateOf(d))}, ${formatClock(istTimeOf(d))}`;
};
const monthName = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", month: "long", year: "numeric" });
const monthLabel = (month: string) => monthName.format(new Date(`${month}-01T00:00:00Z`));

/** The list without these keys, or with them added. */
const without = (list: readonly string[], keys: readonly string[]) => {
  const drop = new Set(keys);
  return list.filter((k) => !drop.has(k));
};
const withKeys = (list: readonly string[], keys: readonly string[]) => [...new Set([...list, ...keys])];

/**
 * The figures of Monthly Due. My Due is Food + HDFC statement (your lines) + Shopping Records (your part) + My Monthly Expenses:
 * each shows as a row with its amount and a tick (all ticked to begin with), and only what is ticked is added; press a row to see
 * what it is made of, and to add or change the typed ones. HDFC lines, purchases and each recipient's transactions have ticks of
 * their own. Balance Amount is every account together; "Balance on <date>" is that + Debt Amount - My Monthly Bills - My Due,
 * named after the day following the latest due date.
 */
export function DueSummary({
  o,
  boxes,
  queries,
  ticks: savedTicks,
  saveTicks,
  lists,
  saveItems,
  saveBoxDates,
}: {
  o: DueOverview;
  /** The dates each box covers: its own, or the page's. */
  boxes: Record<DueBox, BoxPeriod>;
  /** The same dates, for the pages the figures open. */
  queries: { myDue: string; debt: string };
  ticks: DueTicks;
  saveTicks: SaveTicks;
  lists: Record<"expenses" | "bills", EditableList>;
  saveItems: DueActions["saveItems"];
  saveBoxDates: DueActions["saveBoxDates"];
}) {
  const [open, setOpen] = useState<Key | null>("myDue");
  const [ticks, setTicks] = useTicks(savedTicks, saveTicks);
  const [shown, setShown] = useState<Record<Part, boolean>>({ food: false, hdfc: false, shopping: false, expenses: false });
  const toggle = (k: Key) => setOpen((cur) => (cur === k ? null : k));
  const counted = ticks.myDue;
  const setBill = (r: { month: string; name: string }, on: boolean) => setTicks({ ...ticks, billsOff: on ? without(ticks.billsOff, [billKey(r)]) : withKeys(ticks.billsOff, [billKey(r)]) });
  const setLines = (list: "hdfcOff" | "shoppingOff") => (ids: string[], on: boolean) => setTicks({ ...ticks, [list]: on ? without(ticks[list], ids) : withKeys(ticks[list], ids) });

  const f = tickedFigures(o, ticks);
  const afterTitle = balanceOnTitle(latestDueDate(o, ticks));
  const balance = o.updateBalance.totalPaise;

  const parts: { key: Part; title: string; totalPaise: number; link?: { href: string; label: string } }[] = [
    { key: "food", title: "Food", totalPaise: o.food.totalPaise, link: { href: `/food${queries.myDue}`, label: "Open Food Tracking" } },
    { key: "hdfc", title: boxes.myDue.own && boxes.myDue.all ? "HDFC statement · All time" : `HDFC statement · ${formatLongDate(o.hdfc.range.from)} to ${formatLongDate(o.hdfc.range.to)}`, totalPaise: f.hdfcPaise, link: { href: "/credit-cards", label: "Open Credit Portal" } },
    { key: "shopping", title: "Shopping Records", totalPaise: f.shoppingPaise, link: { href: "/shopping", label: "Open Shopping Records" } },
    { key: "expenses", title: EXPENSES_TITLE, totalPaise: o.expenses.totalPaise },
  ];

  const red = (paise: number) => (paise < 0 ? "text-destructive" : undefined);
  const cards: { key: Key; label: string; value: string; note: string; tone?: string }[] = [
    { key: "myDue", label: "My Due", value: signed(f.myDuePaise), note: "Food, HDFC statement, Shopping, My Monthly Expenses" },
    { key: "bills", label: BILLS_TITLE, value: formatINR(f.billsPaise), note: "Ticked bills in this period" },
    { key: "debt", label: "Debt Amount", value: signed(f.debtPaise), note: "What the ticked recipients still owe you" },
    { key: "balance", label: "Balance Amount", value: signed(balance), note: "Every account together, now", tone: red(balance) },
    { key: "after", label: afterTitle, value: signed(f.newBalancePaise), note: "Once everything ticked is settled", tone: red(f.newBalancePaise) },
  ];

  // A box with dates of its own says so, so its figure is never mistaken for the page's period.
  const ownDates = (k: Key) => {
    const b = k === "myDue" || k === "bills" || k === "debt" ? boxes[k] : null;
    return !b?.own ? null : b.all ? "All time" : `${formatLongDate(b.from)} to ${formatLongDate(b.to)}`;
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {cards.map((c) => (
          <button
            key={c.key}
            type="button"
            aria-expanded={open === c.key}
            onClick={() => toggle(c.key)}
            className={cn("rounded-xl border bg-card px-4 py-3 text-left outline-none transition-colors hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/50 max-lg:last:col-span-2", open === c.key && "border-foreground")}
          >
            <p className="text-xs text-muted-foreground">{c.label}</p>
            <p className={cn("text-xl font-semibold tabular-nums", c.tone)}>{c.value}</p>
            <p className="mt-0.5 text-[11px] leading-tight text-muted-foreground">{c.note}</p>
            {ownDates(c.key) ? <p className="mt-1 text-[11px] leading-tight font-medium text-primary">{ownDates(c.key)}</p> : null}
          </button>
        ))}
      </div>

      {open === "myDue" ? (
        <div className="space-y-2 rounded-xl border bg-card p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">My Due</h2>
            <BoxDates box="myDue" label="My Due" period={boxes.myDue} save={saveBoxDates} />
          </div>
          <p className="text-xs text-muted-foreground">{boxes.myDue.own && boxes.myDue.all ? "Everything recorded, with every HDFC statement." : "The HDFC statement follows the HDFC statement date above; the rest follow these dates."}</p>
          {!o.personalPartyId ? (
            <p className="text-sm text-muted-foreground">
              No recipient has your profile name, so your HDFC statement and shopping amounts are not included. Make the name in{" "}
              <Link href="/quick-pay/settings?page=general" className="font-medium text-foreground underline underline-offset-4">
                your profile
              </Link>{" "}
              the same as in your recipient list.
            </p>
          ) : null}
          <ul className="divide-y rounded-lg border">
            {parts.map((p) => (
              <li key={p.key} className="px-3 py-2">
                <Row
                  checked={counted[p.key]}
                  onCheck={(on) => setTicks({ ...ticks, myDue: { ...ticks.myDue, [p.key]: on } })}
                  label={`Count ${p.title} in My Due`}
                  title={p.title}
                  amount={signed(p.totalPaise)}
                  counted={counted[p.key]}
                  open={shown[p.key]}
                  onToggle={() => setShown((s) => ({ ...s, [p.key]: !s[p.key] }))}
                />
                {shown[p.key] ? (
                  <div className="mt-2 space-y-2 sm:pl-7">
                    {p.link ? (
                      <Link href={p.link.href} className="text-xs font-medium underline underline-offset-4">
                        {p.link.label}
                      </Link>
                    ) : null}
                    {p.key === "food" ? (
                      <FoodDays days={o.food.days} />
                    ) : p.key === "hdfc" ? (
                      <TickList what="HDFC statement lines" items={o.hdfc.items.map((i) => ({ id: i.id, title: i.reason || "—", note: when(i.occurredAt), amountPaise: i.amountPaise, href: i.href }))} isOn={(id) => !ticks.hdfcOff.includes(id)} onToggle={setLines("hdfcOff")} />
                    ) : p.key === "shopping" ? (
                      <Purchases items={o.shopping.items} isOn={(id) => !ticks.shoppingOff.includes(id)} onToggle={setLines("shoppingOff")} />
                    ) : (
                      <TypedList kind="OTHER" title={EXPENSES_TITLE} rows={o.expenses.rows} list={lists.expenses} saveItems={saveItems} />
                    )}
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
          <Total label="My Due (ticked)" value={signed(f.myDuePaise)} className="px-3" />
        </div>
      ) : null}

      {open === "bills" ? (
        <div className="space-y-2 rounded-xl border bg-card p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">{BILLS_TITLE}</h2>
            <BoxDates box="bills" label={BILLS_TITLE} period={boxes.bills} save={saveBoxDates} />
          </div>
          <TypedList kind="BILL" title={BILLS_TITLE} rows={o.bills.rows} list={lists.bills} saveItems={saveItems} isOn={(r) => !ticks.billsOff.includes(billKey(r))} onToggle={setBill} />
          <Total label="Total (ticked)" value={formatINR(f.billsPaise)} />
        </div>
      ) : null}

      {open === "debt" ? (
        <div className="space-y-3 rounded-xl border bg-card p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Debt Amount, person by person</h2>
            <Link href={`/debt${queries.debt}`} className="text-sm font-medium underline underline-offset-4">
              Open Debt Management
            </Link>
          </div>
          <BoxDates box="debt" label="Debt Amount" period={boxes.debt} save={saveBoxDates} />
          <p className="text-xs text-muted-foreground">Untick a person to leave them out, or press the arrow to choose from their transactions. {boxes.debt.own && boxes.debt.all ? "Everything recorded, with every HDFC statement: the same as All time in Debt Management." : "HDFC statement amounts follow the HDFC statement date above."}</p>
          {o.debt.people.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing is owed by the chosen recipients in this period.</p>
          ) : (
            <ul className="divide-y rounded-lg border">
              {o.debt.people.map((p) => (
                <DebtPerson key={p.partyId} person={p} ticks={ticks} setTicks={setTicks} href={`/debt/${p.partyId}${queries.debt}`} />
              ))}
            </ul>
          )}
          <Total label="Debt Amount (ticked)" value={signed(f.debtPaise)} className="px-3" />
        </div>
      ) : null}

      {open === "balance" ? (
        <div className="max-w-md space-y-2 rounded-xl border bg-card p-3 text-sm sm:p-4">
          <h2 className="text-sm font-semibold">Balance Amount</h2>
          <ul className="divide-y rounded-lg border">
            {o.updateBalance.rows.map((r) => (
              <li key={r.id} className="flex items-center justify-between px-3 py-1.5">
                <span>{r.name}</span>
                <span className="font-medium tabular-nums">{signed(r.amountPaise)}</span>
              </li>
            ))}
          </ul>
          <Total label="Every account together" value={signed(balance)} className="px-3" />
        </div>
      ) : null}

      {open === "after" ? (
        <div className="max-w-md space-y-1 rounded-xl border bg-card p-3 text-sm sm:p-4">
          <h2 className="text-sm font-semibold">{afterTitle}</h2>
          {afterTitle === balanceOnTitle(null) ? <p className="pb-1 text-xs text-muted-foreground">Pick a due date for your monthly expenses or bills, and the date shows here.</p> : null}
          <p className="flex justify-between gap-4 py-0.5 tabular-nums">
            <span className="text-muted-foreground">Balance Amount</span>
            <span>{signed(balance)}</span>
          </p>
          {(
            [
              ["debt", "+ Debt Amount", signed(f.debtPaise)],
              ["bills", `− ${BILLS_TITLE}`, formatINR(f.billsPaise)],
              ["myDue", "− My Due", signed(f.myDuePaise)],
            ] as const
          ).map(([term, label, value]) => (
            <label key={term} className="flex cursor-pointer items-center gap-3 py-0.5 tabular-nums">
              <Checkbox checked={ticks.balance[term]} onCheckedChange={(on) => setTicks({ ...ticks, balance: { ...ticks.balance, [term]: on === true } })} aria-label={`Count ${label.slice(2)} in ${afterTitle}`} />
              <span className="flex-1 text-muted-foreground">{label}</span>
              <span className={cn(!ticks.balance[term] && "text-muted-foreground line-through")}>{value}</span>
            </label>
          ))}
          <Total label={afterTitle} value={signed(f.newBalancePaise)} className="border-t" />
        </div>
      ) : null}
    </div>
  );
}

function Total({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <p className={cn("flex justify-between gap-4 pt-1 text-sm font-semibold tabular-nums", className)}>
      <span>{label}</span>
      <span>{value}</span>
    </p>
  );
}

/** A ticked line that opens: the tick, a small arrow with the title, and the amount (struck out when it is not counted). */
function Row({ checked, indeterminate, onCheck, label, title, note, amount, counted, open, onToggle }: { checked: boolean; indeterminate?: boolean; onCheck: (on: boolean) => void; label: string; title: string; note?: string; amount: string; counted: boolean; open: boolean; onToggle: () => void }) {
  return (
    <div className="flex items-center gap-3">
      <Checkbox checked={checked} indeterminate={indeterminate} onCheckedChange={(on) => onCheck(on === true)} aria-label={label} />
      <button type="button" aria-expanded={open} onClick={onToggle} className="flex min-h-7 min-w-0 flex-1 items-center justify-between gap-3 text-left text-sm font-semibold outline-none focus-visible:underline">
        <span className="flex min-w-0 items-center gap-1.5">
          <ChevronDown className={cn("size-4 shrink-0 transition-transform", !open && "-rotate-90")} aria-hidden />
          <span className="min-w-0 break-words">
            {title}
            {note ? <span className="block text-xs font-normal text-muted-foreground">{note}</span> : null}
          </span>
        </span>
        <span className={cn("shrink-0 tabular-nums", !counted && "text-muted-foreground line-through")}>{amount}</span>
      </button>
    </div>
  );
}

/** One recipient: a tick for everything they owe, and an arrow that opens their transactions, each with a tick of its own. */
function DebtPerson({ person: p, ticks, setTicks, href }: { person: Person; ticks: DueTicks; setTicks: (next: DueTicks) => void; href: string }) {
  const [open, setOpen] = useState(false);
  const [view] = useListView();
  const leftOut = ticks.debtOff.includes(p.partyId);
  const off = new Set(ticks.debtItemsOff);
  const isOn = (id: string) => !leftOut && !off.has(debtItemKey(p.partyId, id));
  const all = p.items.map((i) => i.id);
  const on = all.filter(isOn).length;
  const none = leftOut || (all.length > 0 && on === 0);
  const some = !none && on < all.length;

  const setPerson = (count: boolean) => setTicks({ ...ticks, debtOff: count ? without(ticks.debtOff, [p.partyId]) : withKeys(ticks.debtOff, [p.partyId]), debtItemsOff: without(ticks.debtItemsOff, all.map((id) => debtItemKey(p.partyId, id))) });
  // Ticking one transaction of a person who is left out brings the person back with only that one.
  const setItems = (ids: string[], count: boolean) => {
    const change = new Set(ids);
    const nextOff = all.filter((id) => (change.has(id) ? !count : !isOn(id)));
    const kept = without(ticks.debtItemsOff, all.map((id) => debtItemKey(p.partyId, id)));
    setTicks({ ...ticks, debtOff: without(ticks.debtOff, [p.partyId]), debtItemsOff: [...kept, ...nextOff.map((id) => debtItemKey(p.partyId, id))] });
  };

  return (
    <li className="px-3 py-2">
      <Row
        checked={!none && !some}
        indeterminate={some}
        onCheck={() => setPerson(none || some)}
        label={`Count ${p.name} in the Debt Amount`}
        title={p.name}
        note={some ? `${on} of ${all.length} transactions` : undefined}
        amount={signed(none ? p.remainingPaise : countedDebt(p, ticks))}
        counted={!none}
        open={open}
        onToggle={() => setOpen((v) => !v)}
      />
      {open ? (
        <div className="mt-2 space-y-2 sm:pl-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link href={href} className="text-xs font-medium underline underline-offset-4">
              Open {p.name} in Debt Management
            </Link>
            {all.length > 0 ? <ListViewSwitch /> : null}
          </div>
          {view === "category" && all.length > 0 ? (
            <div className="overflow-hidden rounded-lg border text-sm">
              <SelectAll what={`transactions of ${p.name}`} ids={all} isOn={isOn} onToggle={setItems} />
              <ul className="divide-y border-t">
                {groupItems(p.items).map((g) => (
                  <TickGroup key={g.key} group={g} person={p.name} isOn={isOn} onToggle={setItems} />
                ))}
              </ul>
            </div>
          ) : (
            <TickList what={`transactions of ${p.name}`} items={p.items.map(debtLine)} isOn={isOn} onToggle={setItems} />
          )}
        </div>
      ) : null}
    </li>
  );
}

interface TickLine {
  id: string;
  title: string;
  note: string;
  amountPaise: number;
  href: string | null;
}

const debtLine = (i: PersonItem): TickLine => ({ id: i.id, title: i.reason || SOURCE_LABEL[i.source], note: [...new Set([when(i.occurredAt), SOURCE_LABEL[i.source], i.related])].filter(Boolean).join(" · "), amountPaise: i.amountPaise, href: i.href });

/** One group of the category wise list: a tick for all of it, its amount (of what is ticked), and an arrow that opens its parts or its transactions. */
function TickGroup({ group: g, person, isOn, onToggle }: { group: ItemGroup<PersonItem>; person: string; isOn: (id: string) => boolean; onToggle: (ids: string[], on: boolean) => void }) {
  const [open, setOpen] = useState(false);
  const ids = g.items.map((i) => i.id);
  const ticked = g.items.filter((i) => isOn(i.id));
  const none = ticked.length === 0;
  const some = !none && ticked.length < ids.length;
  return (
    <li className="px-3 py-2">
      <Row
        checked={!none && !some}
        indeterminate={some}
        onCheck={() => onToggle(ids, none || some)}
        label={`Count ${g.title} of ${person}`}
        title={g.title}
        note={some ? `${ticked.length} of ${ids.length} transactions` : `${ids.length} ${ids.length === 1 ? "transaction" : "transactions"}`}
        amount={signed(none ? g.totalPaise : ticked.reduce((s, i) => s + i.amountPaise, 0))}
        counted={!none}
        open={open}
        onToggle={() => setOpen((v) => !v)}
      />
      {open ? (
        <div className="mt-2 sm:pl-7">
          {g.parts.length > 0 ? (
            <ul className="divide-y rounded-lg border">
              {g.parts.map((part) => (
                <TickGroup key={part.key} group={part} person={person} isOn={isOn} onToggle={onToggle} />
              ))}
            </ul>
          ) : (
            <TickList what={`${g.title} of ${person}`} selectAll={false} items={g.items.map(debtLine)} isOn={isOn} onToggle={onToggle} />
          )}
        </div>
      ) : null}
    </li>
  );
}

/** "Select all" over a list whose lines have ticks: ticked, partly ticked or not, with how many are counted. */
function SelectAll({ what, ids, isOn, onToggle }: { what: string; ids: string[]; isOn: (id: string) => boolean; onToggle: (ids: string[], on: boolean) => void }) {
  const on = ids.filter(isOn).length;
  return (
    <label className="flex cursor-pointer items-center gap-3 bg-muted/40 px-3 py-2 text-xs font-medium">
      <Checkbox checked={on === ids.length} indeterminate={on > 0 && on < ids.length} onCheckedChange={() => onToggle(ids, on < ids.length)} aria-label={`Select all ${what}`} />
      <span className="flex-1">Select all</span>
      <span className="font-normal text-muted-foreground tabular-nums">
        {on} of {ids.length} selected
      </span>
    </label>
  );
}

/** Dated lines, each with a tick, under a Select all (unless what holds the list has a tick for all of it). The title opens the original entry. */
function TickList({ what, items, isOn, onToggle, selectAll = true }: { what: string; selectAll?: boolean; items: TickLine[]; isOn: (id: string) => boolean; onToggle: (ids: string[], on: boolean) => void }) {
  if (items.length === 0) return <Empty />;
  return (
    <div className="overflow-hidden rounded-lg border text-sm">
      {selectAll ? <SelectAll what={what} ids={items.map((i) => i.id)} isOn={isOn} onToggle={onToggle} /> : null}
      <ul className={cn("divide-y", selectAll && "border-t")}>
        {items.map((i) => {
          const on = isOn(i.id);
          return (
            <li key={i.id} className={cn("flex items-center gap-3 px-3 py-2", !on && "text-muted-foreground")}>
              <Checkbox checked={on} onCheckedChange={(v) => onToggle([i.id], v === true)} aria-label={`Count ${i.title}, ${i.note}`} />
              <span className="min-w-0 flex-1 break-words">
                {i.href ? (
                  <Link href={i.href} className="underline-offset-4 hover:underline">
                    {i.title}
                  </Link>
                ) : (
                  i.title
                )}
                <span className="block text-xs text-muted-foreground">{i.note}</span>
              </span>
              <span className={cn("shrink-0 font-medium tabular-nums", !on && "line-through")}>{signed(i.amountPaise)}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Your purchases by name ("DMart 1", "DMart 2"), each with a tick; press a name to see what was bought. */
function Purchases({ items, isOn, onToggle }: { items: DuePurchase[]; isOn: (id: string) => boolean; onToggle: (ids: string[], on: boolean) => void }) {
  const [open, setOpen] = useState<readonly string[]>([]);
  if (items.length === 0) return <Empty />;
  return (
    <div className="overflow-hidden rounded-lg border text-sm">
      <SelectAll what="purchases" ids={items.map((i) => i.id)} isOn={isOn} onToggle={onToggle} />
      <ul className="divide-y border-t">
        {items.map((p) => (
          <li key={p.id} className="px-3 py-2">
            <Row checked={isOn(p.id)} onCheck={(on) => onToggle([p.id], on)} label={`Count ${p.name} in My Due`} title={p.name} amount={signed(p.amountPaise)} counted={isOn(p.id)} open={open.includes(p.id)} onToggle={() => setOpen((cur) => (cur.includes(p.id) ? without(cur, [p.id]) : [...cur, p.id]))} />
            {open.includes(p.id) ? (
              <div className="mt-2 space-y-1.5 sm:pl-7">
                <p className="text-xs text-muted-foreground">
                  {when(p.occurredAt)} ·{" "}
                  <Link href={p.href} className="font-medium text-foreground underline underline-offset-4">
                    Open {p.name}
                  </Link>
                </p>
                <ul className="divide-y rounded-lg border">
                  {p.items.map((i, n) => (
                    <li key={n} className="flex items-center justify-between gap-3 px-3 py-1.5">
                      <span className="min-w-0 break-words">
                        {i.name || "—"}
                        {i.quantity !== null || i.sharedWith > 1 ? <span className="block text-xs text-muted-foreground">{[i.quantity !== null && i.ratePaise !== null ? `${i.quantity} × ${formatINR(i.ratePaise)}` : "", i.sharedWith > 1 ? `shared by ${i.sharedWith}` : ""].filter(Boolean).join(" · ")}</span> : null}
                      </span>
                      <span className="shrink-0 font-medium tabular-nums">{signed(i.paise)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

function FoodDays({ days }: { days: DueOverview["food"]["days"] }) {
  if (days.length === 0) return <p className="text-sm text-muted-foreground">No meals in this period.</p>;
  return (
    <ul className="divide-y rounded-lg border text-sm">
      {days.map((d) => (
        <li key={d.date} className="flex items-center justify-between px-3 py-1.5">
          <span>{formatLongDate(d.date)}</span>
          <span className="font-medium tabular-nums">{formatINR(d.totalPaise)}</span>
        </li>
      ))}
    </ul>
  );
}

const Empty = (): ReactNode => <p className="text-sm text-muted-foreground">Nothing in this period.</p>;

/** A typed list (monthly expenses or bills): the rows that count, and a button that opens them for adding and changing. */
function TypedList({ kind, title, rows, list, saveItems, isOn, onToggle }: { kind: ExpenseKind; title: string; rows: ExpenseRow[]; list: EditableList; saveItems: DueActions["saveItems"]; isOn?: (row: ExpenseRow) => boolean; onToggle?: (row: ExpenseRow, on: boolean) => void }) {
  const [editing, setEditing] = useState(false);
  if (editing) return <MonthlyItemsEditor kind={kind} title={title} rows={list.rows} scope={list.scope} defaultMonth={list.defaultMonth} saveItems={saveItems} onClose={() => setEditing(false)} />;
  return (
    <div className="space-y-2">
      <MonthRows title={title} rows={rows} isOn={isOn} onToggle={onToggle} />
      <Button type="button" variant="outline" size="sm" onClick={() => setEditing(true)}>
        {list.rows.length === 0 ? <Plus /> : <Pencil />} {list.rows.length === 0 ? "Add" : "Add or edit"}
      </Button>
    </div>
  );
}

/** Named amounts with the month or due date of each. With isOn and onToggle, each row has a tick and an unticked row is struck out. */
function MonthRows({ title, rows, isOn, onToggle }: { title: string; rows: ExpenseRow[]; isOn?: (row: ExpenseRow) => boolean; onToggle?: (row: ExpenseRow, on: boolean) => void }) {
  if (rows.length === 0) return <Empty />;
  return (
    <ul className="divide-y rounded-lg border text-sm">
      {rows.map((r) => {
        const on = isOn ? isOn(r) : true;
        return (
          <li key={r.id} className={cn("flex items-center justify-between gap-3 px-3 py-1.5", !on && "text-muted-foreground")}>
            <span className="flex min-w-0 items-center gap-3">
              {onToggle ? <Checkbox checked={on} onCheckedChange={(v) => onToggle(r, v === true)} aria-label={`Count ${r.name} (${monthLabel(r.month)}) in ${title}`} /> : null}
              <span className="min-w-0 break-words">
                {r.name} <span className="text-xs text-muted-foreground">· {r.day ? `Due ${formatLongDate(itemDate(r))}` : monthLabel(r.month)}</span>
              </span>
            </span>
            <span className={cn("shrink-0 font-medium tabular-nums", !on && "line-through")}>{formatINR(r.amountPaise)}</span>
          </li>
        );
      })}
    </ul>
  );
}
