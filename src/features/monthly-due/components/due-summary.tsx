"use client";

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Checkbox } from "@/components/ui/checkbox";
import { formatClock, formatLongDate } from "@/features/quick-pay/date-format";
import { istDateOf, istTimeOf } from "@/features/quick-pay/datetime";
import { formatINR } from "@/lib/finance";
import { cn } from "@/lib/utils";
import type { saveSettingsAction } from "@/features/quick-pay/actions";
import type { DueTicks } from "@/features/quick-pay/settings-model";
import { billKey, itemDate, tickedFigures, type BoxPeriod, type DueBox } from "../model";
import { BoxDates } from "./box-dates";

type SaveTicks = typeof saveSettingsAction;
import type { DueItem, DueOverview } from "../server/service";

type Key = "myDue" | "bills" | "debt" | "myBalance" | "new";
type Part = "food" | "hdfc" | "shopping" | "expenses";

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

const signed = (paise: number) => (paise < 0 ? `−${formatINR(-paise)}` : formatINR(paise));
const when = (iso: string) => {
  const d = new Date(iso);
  return `${formatLongDate(istDateOf(d))}, ${formatClock(istTimeOf(d))}`;
};
const monthName = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", month: "long", year: "numeric" });
const monthLabel = (month: string) => monthName.format(new Date(`${month}-01T00:00:00Z`));

/**
 * The figures of Monthly Due. My Due is Food + HDFC statement (your lines) + Shopping Records (your part) + My other expenses:
 * each shows as a title with its amount and a tick (all ticked to begin with), and only the ticked ones are added; press a title
 * to see what it is made of. My monthly bills have their own total. The Debt Amount is what the chosen recipients still owe;
 * My Balance is Debt Amount - My monthly bills - My Due; New Balance is the total of Update Balance + My Balance.
 */
export function DueSummary({ o, boxes, queries, ticks: savedTicks, saveTicks }: { o: DueOverview; /** The dates each box covers: its own, or the page's. */ boxes: Record<DueBox, BoxPeriod>; /** The same dates, for the pages the figures open. */ queries: { myDue: string; debt: string }; ticks: DueTicks; saveTicks: SaveTicks }) {
  const [open, setOpen] = useState<Key | null>("myDue");
  const [ticks, setTicks] = useTicks(savedTicks, saveTicks);
  const counted = ticks.myDue;
  const setCounted = (part: Part, on: boolean) => setTicks({ ...ticks, myDue: { ...ticks.myDue, [part]: on } });
  const billOn = (r: { month: string; name: string }) => !ticks.billsOff.includes(billKey(r));
  const setBill = (r: { month: string; name: string }, on: boolean) => setTicks({ ...ticks, billsOff: on ? ticks.billsOff.filter((k) => k !== billKey(r)) : [...new Set([...ticks.billsOff, billKey(r)])] });
  const debtOn = (partyId: string) => !ticks.debtOff.includes(partyId);
  const setDebt = (partyId: string, on: boolean) => setTicks({ ...ticks, debtOff: on ? ticks.debtOff.filter((k) => k !== partyId) : [...new Set([...ticks.debtOff, partyId])] });
  const setBalance = (term: keyof DueTicks["balance"], on: boolean) => setTicks({ ...ticks, balance: { ...ticks.balance, [term]: on } });
  const [shown, setShown] = useState<Record<Part, boolean>>({ food: false, hdfc: false, shopping: false, expenses: false });
  const toggle = (k: Key) => setOpen((cur) => (cur === k ? null : k));

  const parts: { key: Part; title: string; totalPaise: number; link?: { href: string; label: string } }[] = [
    { key: "food", title: "Food", totalPaise: o.food.totalPaise, link: { href: `/food${queries.myDue}`, label: "Open Food Tracking" } },
    { key: "hdfc", title: boxes.myDue.own && boxes.myDue.all ? "HDFC statement · All time" : `HDFC statement · ${formatLongDate(o.hdfc.range.from)} to ${formatLongDate(o.hdfc.range.to)}`, totalPaise: o.hdfc.totalPaise, link: { href: "/credit-cards", label: "Open Credit Portal" } },
    { key: "shopping", title: "Shopping Records", totalPaise: o.shopping.totalPaise, link: { href: "/shopping", label: "Open Shopping Records" } },
    { key: "expenses", title: "My other expenses", totalPaise: o.expenses.totalPaise },
  ];
  const { myDuePaise: myDue, billsPaise, debtPaise, myBalancePaise, newBalancePaise } = tickedFigures(o, ticks);

  const cards: { key: Key; label: string; value: string; note: string; tone?: string }[] = [
    { key: "myDue", label: "My Due", value: formatINR(myDue), note: "Ticked: Food, HDFC statement, Shopping, My other expenses" },
    { key: "bills", label: "My monthly bills", value: formatINR(billsPaise), note: "Ticked bills in this period" },
    { key: "debt", label: "Debt Amount", value: formatINR(debtPaise), note: "Remaining, from the ticked recipients chosen in Debt Management" },
    { key: "myBalance", label: "My Balance", value: signed(myBalancePaise), note: "Ticked: Debt Amount − My monthly bills − My Due", tone: myBalancePaise < 0 ? "text-destructive" : undefined },
    { key: "new", label: "New Balance", value: signed(newBalancePaise), note: "Total of Update Balance + My Balance", tone: newBalancePaise < 0 ? "text-destructive" : undefined },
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
            className={cn("rounded-xl border bg-card px-4 py-3 text-left outline-none transition-colors hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/50", open === c.key && "border-foreground")}
          >
            <p className="text-xs text-muted-foreground">{c.label}</p>
            <p className={cn("text-xl font-semibold tabular-nums", c.tone)}>{c.value}</p>
            <p className="mt-0.5 text-[11px] leading-tight text-muted-foreground">{c.note}</p>
            {ownDates(c.key) ? <p className="mt-1 text-[11px] leading-tight font-medium text-primary">{ownDates(c.key)}</p> : null}
          </button>
        ))}
      </div>

      {open === "myDue" ? (
        <div className="space-y-2 rounded-xl border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">My Due{o.personalName ? ` · ${o.personalName}` : ""}</h2>
            <BoxDates box="myDue" label="My Due" period={boxes.myDue} />
          </div>
          <p className="text-xs text-muted-foreground">{boxes.myDue.own && boxes.myDue.all ? "Everything recorded, with every HDFC statement." : "These dates are for Food, Shopping Records and My other expenses. The HDFC statement follows the HDFC statement date above."}</p>
          {!o.personalPartyId ? <p className="text-sm text-muted-foreground">Choose your name above to include your HDFC statement and shopping amounts.</p> : null}
          <ul className="divide-y rounded-lg border">
            {parts.map((p) => (
              <li key={p.key} className="px-3 py-2">
                <div className="flex items-center gap-3">
                  <Checkbox checked={counted[p.key]} onCheckedChange={(on) => setCounted(p.key, on === true)} aria-label={`Count ${p.title} in My Due`} />
                  <button type="button" aria-expanded={shown[p.key]} onClick={() => setShown((s) => ({ ...s, [p.key]: !s[p.key] }))} className="flex min-w-0 flex-1 items-center justify-between gap-3 text-left text-sm font-semibold outline-none focus-visible:underline">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <ChevronDown className={cn("size-4 shrink-0 transition-transform", !shown[p.key] && "-rotate-90")} aria-hidden />
                      <span className="break-words">{p.title}</span>
                    </span>
                    <span className={cn("shrink-0 tabular-nums", !counted[p.key] && "text-muted-foreground line-through")}>{formatINR(p.totalPaise)}</span>
                  </button>
                </div>
                {shown[p.key] ? (
                  <div className="mt-2 space-y-2 pl-7">
                    {p.link ? (
                      <Link href={p.link.href} className="text-xs font-medium underline underline-offset-4">
                        {p.link.label}
                      </Link>
                    ) : null}
                    {p.key === "food" ? (
                      o.food.days.length === 0 ? (
                        <p className="text-sm text-muted-foreground">No meals in this period.</p>
                      ) : (
                        <ul className="divide-y rounded-lg border text-sm">
                          {o.food.days.map((d) => (
                            <li key={d.date} className="flex items-center justify-between px-3 py-1.5">
                              <span>{formatLongDate(d.date)}</span>
                              <span className="font-medium tabular-nums">{formatINR(d.totalPaise)}</span>
                            </li>
                          ))}
                        </ul>
                      )
                    ) : p.key === "hdfc" ? (
                      <Items items={o.hdfc.items} />
                    ) : p.key === "shopping" ? (
                      <Items items={o.shopping.items} />
                    ) : (
                      <MonthRows rows={o.expenses.rows} />
                    )}
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
          <p className="flex justify-between gap-4 px-3 pt-1 text-sm font-semibold tabular-nums">
            <span>My Due (ticked)</span>
            <span>{formatINR(myDue)}</span>
          </p>
        </div>
      ) : null}

      {open === "bills" ? (
        <div className="space-y-2 rounded-xl border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">My monthly bills</h2>
            <BoxDates box="bills" label="My monthly bills" period={boxes.bills} />
          </div>
          <MonthRows rows={o.bills.rows} isOn={billOn} onToggle={setBill} />
          <p className="flex justify-between gap-4 pt-1 text-sm font-semibold tabular-nums">
            <span>Total (ticked)</span>
            <span>{formatINR(billsPaise)}</span>
          </p>
        </div>
      ) : null}

      {open === "debt" ? (
        <div className="space-y-3 rounded-xl border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Debt Amount, person by person</h2>
            <Link href={`/debt${queries.debt}`} className="text-sm font-medium underline underline-offset-4">
              Open Debt Management
            </Link>
          </div>
          <BoxDates box="debt" label="Debt Amount" period={boxes.debt} />
          <p className="text-xs text-muted-foreground">{boxes.debt.own && boxes.debt.all ? "Everything recorded, with every HDFC statement: the same as All time in Debt Management." : "HDFC statement amounts follow the HDFC statement date above."}</p>
          {o.debt.people.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing is owed by the chosen recipients in this period.</p>
          ) : (
            <table className="w-full max-w-md text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr className="border-b">
                  <th scope="col" className="w-8 py-2 pr-1 text-left font-medium"><span className="sr-only">Counted</span></th>
                  <th scope="col" className="py-2 pr-3 text-left font-medium">Recipient</th>
                  <th scope="col" className="py-2 pl-3 text-right font-medium">Remaining</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {o.debt.people.map((p) => (
                  <tr key={p.partyId} className={cn(!debtOn(p.partyId) && "text-muted-foreground")}>
                    <td className="py-2 pr-1">
                      <Checkbox checked={debtOn(p.partyId)} onCheckedChange={(on) => setDebt(p.partyId, on === true)} aria-label={`Count ${p.name} in the Debt Amount`} />
                    </td>
                    <td className="py-2 pr-3">
                      <Link href={`/debt/${p.partyId}${queries.debt}`} className="font-medium underline-offset-4 hover:underline">
                        {p.name}
                      </Link>
                    </td>
                    <td className={cn("py-2 pl-3 text-right font-medium tabular-nums", !debtOn(p.partyId) && "line-through")}>{signed(p.remainingPaise)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t font-semibold">
                  <td />
                  <td className="py-2 pr-3">Debt Amount (ticked)</td>
                  <td className="py-2 pl-3 text-right tabular-nums">{signed(debtPaise)}</td>
                </tr>
              </tfoot>
            </table>
          )}
        </div>
      ) : null}

      {open === "myBalance" ? (
        <div className="max-w-md space-y-1 rounded-xl border bg-card p-4 text-sm">
          <h2 className="text-sm font-semibold">My Balance</h2>
          {(
            [
              ["debt", "Debt Amount", formatINR(debtPaise)],
              ["bills", "− My monthly bills", formatINR(billsPaise)],
              ["myDue", "− My Due", formatINR(myDue)],
            ] as const
          ).map(([term, label, value]) => (
            <label key={term} className="flex cursor-pointer items-center gap-3 tabular-nums">
              <Checkbox checked={ticks.balance[term]} onCheckedChange={(on) => setBalance(term, on === true)} aria-label={`Count ${label.replace("− ", "")} in My Balance`} />
              <span className="flex-1 text-muted-foreground">{label}</span>
              <span className={cn(!ticks.balance[term] && "text-muted-foreground line-through")}>{value}</span>
            </label>
          ))}
          <p className="flex justify-between gap-4 border-t pt-1 font-semibold tabular-nums">
            <span>My Balance</span>
            <span>{signed(myBalancePaise)}</span>
          </p>
        </div>
      ) : null}

      {open === "new" ? (
        <div className="max-w-md space-y-2 rounded-xl border bg-card p-4 text-sm">
          <h2 className="text-sm font-semibold">New Balance</h2>
          <ul className="divide-y rounded-lg border">
            {o.updateBalance.rows.map((r) => (
              <li key={r.id} className="flex items-center justify-between px-3 py-1.5">
                <span>{r.name}</span>
                <span className="font-medium tabular-nums">{signed(r.amountPaise)}</span>
              </li>
            ))}
          </ul>
          <p className="flex justify-between gap-4 font-medium tabular-nums">
            <span className="text-muted-foreground">Total of Update Balance</span>
            <span>{signed(o.updateBalance.totalPaise)}</span>
          </p>
          <p className="flex justify-between gap-4 tabular-nums">
            <span className="text-muted-foreground">+ My Balance</span>
            <span>{signed(myBalancePaise)}</span>
          </p>
          <p className="flex justify-between gap-4 border-t pt-1 font-semibold tabular-nums">
            <span>New Balance</span>
            <span>{signed(newBalancePaise)}</span>
          </p>
        </div>
      ) : null}
    </div>
  );
}

/** Named amounts with the month each belongs to. With isOn and onToggle, each row has a tick and an unticked row is struck out. */
function MonthRows({ rows, isOn, onToggle }: { rows: { id: string; name: string; amountPaise: number; month: string; day: number | null }[]; isOn?: (row: { month: string; name: string }) => boolean; onToggle?: (row: { month: string; name: string }, on: boolean) => void }) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">Nothing in this period.</p>;
  return (
    <ul className="divide-y rounded-lg border text-sm">
      {rows.map((r) => {
        const on = isOn ? isOn(r) : true;
        return (
          <li key={r.id} className={cn("flex items-center justify-between gap-3 px-3 py-1.5", !on && "text-muted-foreground")}>
            <span className="flex min-w-0 items-center gap-3">
              {onToggle ? <Checkbox checked={on} onCheckedChange={(v) => onToggle(r, v === true)} aria-label={`Count ${r.name} (${monthLabel(r.month)}) in My monthly bills`} /> : null}
              <span className="min-w-0 break-words">
                {r.name} <span className="text-xs text-muted-foreground">· {r.day ? formatLongDate(itemDate(r)) : monthLabel(r.month)}</span>
              </span>
            </span>
            <span className={cn("shrink-0 font-medium tabular-nums", !on && "line-through")}>{formatINR(r.amountPaise)}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** Dated lines, with the reason opening the original entry. A plain list, not boxes. */
function Items({ items }: { items: DueItem[] }) {
  if (items.length === 0) return <p className="text-sm text-muted-foreground">Nothing in this period.</p>;
  return (
    <div className="table-wrap-cards overflow-x-auto">
      <table className="table-cards w-full min-w-[30rem] text-sm">
        <thead className="text-xs text-muted-foreground">
          <tr className="border-b">
            <th scope="col" className="py-2 pr-3 text-left font-medium">Date and time</th>
            <th scope="col" className="px-3 py-2 text-left font-medium">Reason</th>
            <th scope="col" className="px-3 py-2 text-left font-medium">Portal / platform</th>
            <th scope="col" className="py-2 pl-3 text-right font-medium">Amount</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {items.map((i) => (
            <tr key={i.id}>
              <td className="py-1.5 pr-3 whitespace-nowrap">{when(i.occurredAt)}</td>
              <td className="px-3 py-1.5" data-label="Reason">
                {i.href ? (
                  <Link href={i.href} className="underline-offset-4 hover:underline">
                    {i.reason || "Open"}
                  </Link>
                ) : (
                  i.reason || "—"
                )}
              </td>
              <td className="px-3 py-1.5" data-label="Portal / platform">{i.related || "—"}</td>
              <td className="py-1.5 pl-3 text-right tabular-nums" data-label="Amount">{formatINR(i.amountPaise)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
