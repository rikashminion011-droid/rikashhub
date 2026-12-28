"use client";

import { Moon, Receipt, Soup, Wallet } from "lucide-react";
import { Fragment, useEffect, useRef, useState, useSyncExternalStore, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { FoodActions } from "../actions";
import { PeriodContext } from "@/features/quick-pay/components/period-context";
import { PeriodHeader } from "@/features/quick-pay/components/period-header";
import { SHOW_TRANSACTIONS_EVENT } from "@/features/quick-pay/components/transactions-panel";
import { periodFor, type Period } from "@/features/quick-pay/period";
import type { getPeriodTotalsAction, QuickAddActions, QuickPayActions } from "@/features/quick-pay/actions";
import type { DayList } from "@/features/quick-pay/types";
import type { SwitchSettings } from "@/features/quick-pay/settings-model";
import { FoodEntryForm } from "./food-entry-form";

const DESKTOP = "(min-width: 1024px)";
const subscribe = (notify: () => void) => {
  const query = window.matchMedia(DESKTOP);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
};
/** True on a wide screen. The server (and the first paint) assume a phone. */
const useIsDesktop = () => useSyncExternalStore(subscribe, () => window.matchMedia(DESKTOP).matches, () => false);

/** A very wide screen (a desktop monitor): the empty space beside Payment Entry is used, Transactions on the left and Food Entry on the right. */
const WIDE = "(min-width: 1536px)";
const subscribeWide = (notify: () => void) => {
  const query = window.matchMedia(WIDE);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
};
const useIsWide = () => useSyncExternalStore(subscribeWide, () => window.matchMedia(WIDE).matches, () => false);

type Panel = "transactions" | "payment" | "food" | "sleep";

/** Left to right, as you swipe: Transactions, Payment Entry, Food Entry. Self Transfer is the button beside Amount, not a page. */
const ORDER: readonly { id: Panel; label: string; icon: ReactNode }[] = [
  { id: "transactions", label: "Transactions", icon: <Receipt className="size-4 max-sm:size-3.5" aria-hidden /> },
  { id: "payment", label: "Payment Entry", icon: <Wallet className="size-4 max-sm:size-3.5" aria-hidden /> },
  { id: "food", label: "Food Entry", icon: <Soup className="size-4 max-sm:size-3.5" aria-hidden /> },
  { id: "sleep", label: "Sleep", icon: <Moon className="size-4 max-sm:size-3.5" aria-hidden /> },
];

/**
 * Quick Entry's screens: Transactions, Payment Entry and Food Entry, in that order, with one tab bar above.
 *
 * Payment Entry is showing when the page opens. On a phone you can also swipe left or right to move between the pages (or tap
 * a tab). Pages are hidden, not removed, so a half-typed payment is still there when you come back. The swipe is handled here
 * (not with a scrolling box) so dropdowns can open freely.
 */
export function EntryModeSwitch({
  transactions,
  payment,
  sleep,
  foodActions,
  foodNotesSwitch,
  foodNames,
  today,
  todayList: todayListPromise,
  getTotals,
  transactionActions,
}: {
  /** Lets Food Entry add a meal to the transactions (its "Add this to the transactions" box). */
  transactionActions?: QuickPayActions & QuickAddActions;
  transactions: ReactNode;
  payment: ReactNode;
  /** The Sleep screen: the last tab, or below Food Entry on a very wide screen. */
  sleep: ReactNode;
  foodActions: FoodActions;
  /** The switch beside Notes in Food Entry (Customize, Switch). */
  foodNotesSwitch: SwitchSettings;
  /** Settings › Food: the built-in profile's name and the word for a meal not eaten. */
  foodNames?: { builtInName: string; nilLabel: string };
  /** Today's date, YYYY-MM-DD in India time. */
  today: string;
  /** Today's transactions, on their way with the page. */
  todayList: Promise<DayList | null>;
  getTotals: typeof getPeriodTotalsAction;
}) {
  // One period for the whole page: the totals above the tabs and the Transactions list both follow it.
  const [period, setPeriod] = useState<Period>(() => periodFor("day", today));
  // Kept here once it arrives, so the totals and the Transactions tab show it the moment they are opened.
  const [todayList, setTodayList] = useState<DayList | null>(null);
  useEffect(() => {
    let cancelled = false;
    void todayListPromise.then((list) => !cancelled && list && setTodayList(list));
    return () => {
      cancelled = true;
    };
  }, [todayListPromise]);
  const desktop = useIsDesktop();
  const wide = useIsWide();
  const [active, setActive] = useState<Panel>("payment");
  // These pages are only created the first time they are opened (so Payment Entry's page load does no extra work).
  const [opened, setOpened] = useState<ReadonlySet<Panel>>(new Set(["payment"]));
  const [dragX, setDragX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  const gesture = useRef<{ id: number; x: number; y: number; horizontal: boolean | null } | null>(null);
  // The latest drag distance, kept in a ref as well so a quick flick (events arriving before a re-render) is not missed.
  const drag = useRef(0);

  const index = ORDER.findIndex((p) => p.id === active);

  // On a phone the three tabs can be wider than the screen. The bar scrolls (with some room at both ends so even the first and
  // last tab can reach the middle), and whichever page you are on, by tapping or swiping, is brought to the middle of it.
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (desktop) return;
    bar.current?.querySelector<HTMLElement>(`[data-tab="${active}"]`)?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
  }, [active, desktop]);
  const show = (next: Panel) => {
    setActive(next);
    setOpened((o) => (o.has(next) ? o : new Set([...o, next])));
    // Read the list again, so what was just saved in Payment Entry is in it.
    if (next === "transactions") window.dispatchEvent(new Event(SHOW_TRANSACTIONS_EVENT));
  };
  const width = () => frame.current?.clientWidth ?? 360;

  function onDown(event: ReactPointerEvent) {
    if (desktop || event.pointerType === "mouse" || !event.isPrimary) return;
    // A control that is dragged sideways itself (the Sleep slide buttons) keeps the finger: the page does not move with it.
    if (event.target instanceof Element && event.target.closest("[data-no-swipe]")) return;
    gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, horizontal: null };
  }

  function onMove(event: ReactPointerEvent) {
    const g = gesture.current;
    if (!g || g.id !== event.pointerId) return;
    const dx = event.clientX - g.x;
    const dy = event.clientY - g.y;
    if (g.horizontal === null) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      // A mostly-sideways movement is a swipe; a mostly-vertical one is the page scrolling.
      g.horizontal = Math.abs(dx) > Math.abs(dy) * 1.2;
      if (!g.horizontal) {
        gesture.current = null;
        return;
      }
      try {
        frame.current?.setPointerCapture(event.pointerId);
      } catch {
        // The pointer may already be gone; the swipe still works without capture.
      }
      setDragging(true);
    }
    // Pulling right goes to the page on the left, pulling left to the one on the right; nothing beyond the ends.
    const limit = width();
    const min = index < ORDER.length - 1 ? -limit : 0;
    const max = index > 0 ? limit : 0;
    drag.current = Math.max(min, Math.min(max, dx));
    setDragX(drag.current);
  }

  function end(event: ReactPointerEvent) {
    const g = gesture.current;
    if (!g || g.id !== event.pointerId) return;
    gesture.current = null;
    if (g.horizontal && Math.abs(drag.current) > width() * 0.2) {
      const target = ORDER[drag.current > 0 ? index - 1 : index + 1];
      if (target) show(target.id);
    }
    drag.current = 0;
    setDragX(0);
    setDragging(false);
  }

  const offset = desktop ? undefined : `translateX(calc(${-index * 100}% + ${dragX}px))`;

  const tab = (selected: boolean, onClick: () => void, label: string, icon: ReactNode, id: string) => (
    <button
      data-tab={id}
      type="button"
      role="tab"
      aria-selected={selected}
      onClick={onClick}
      className={cn(
        "flex h-10 flex-1 shrink-0 items-center justify-center gap-1.5 rounded-lg px-3.5 text-sm font-semibold whitespace-nowrap transition-colors max-sm:h-8 max-sm:gap-1 max-sm:px-2.5 max-sm:text-xs sm:flex-none sm:px-5",
        selected ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-background hover:text-foreground",
      )}
    >
      {icon}
      {label}
    </button>
  );

  const pages: Record<Panel, ReactNode> = {
    sleep: opened.has("sleep") ? sleep : null,
    transactions: opened.has("transactions") ? transactions : null,
    payment,
    food: opened.has("food") ? <FoodEntryForm actions={foodActions} notesSwitch={foodNotesSwitch} names={foodNames} today={today} transactionActions={transactionActions} /> : null,
  };

  // A very wide screen: Transactions fill the empty space on the left and Food Entry the space on the right, with Payment Entry
  // staying in the middle. Everything is on screen at once, so there is no tab bar.
  if (wide) {
    return (
      <PeriodContext.Provider value={{ period, today, onPeriod: setPeriod, todayList }}>
        <div className="mx-auto grid w-full max-w-[112rem] grid-cols-[minmax(0,1fr)_minmax(0,34rem)_minmax(0,1fr)] items-start gap-x-5 min-[1800px]:grid-cols-[minmax(0,1fr)_minmax(0,38rem)_minmax(0,1fr)] min-[1800px]:gap-x-12">
          <aside aria-label="Transactions" className="min-w-0 space-y-3">
            <h2 className="flex items-center gap-2 rounded-lg bg-header/70 px-3 py-2 text-sm font-semibold text-accent-foreground">
              <Receipt className="size-4" aria-hidden /> Transactions
            </h2>
            {transactions}
          </aside>
          <div className="min-w-0 space-y-4">
            <PeriodHeader period={period} onPeriod={setPeriod} today={today} food={false} todayList={todayList} getTotals={getTotals} getFoodTotal={foodActions.getTotal} />
            {payment}
          </div>
          <aside aria-label="Food Entry" className="min-w-0 space-y-3">
            <h2 className="flex items-center gap-2 rounded-lg bg-header/70 px-3 py-2 text-sm font-semibold text-accent-foreground">
              <Soup className="size-4" aria-hidden /> Food Entry
            </h2>
            <PeriodHeader period={period} onPeriod={setPeriod} today={today} food getTotals={getTotals} getFoodTotal={foodActions.getTotal} />
            <FoodEntryForm actions={foodActions} notesSwitch={foodNotesSwitch} names={foodNames} today={today} transactionActions={transactionActions} />
            <h2 className="flex items-center gap-2 rounded-lg bg-header/70 px-3 py-2 text-sm font-semibold text-accent-foreground">
              <Moon className="size-4" aria-hidden /> Sleep
            </h2>
            {sleep}
          </aside>
        </div>
      </PeriodContext.Provider>
    );
  }

  return (
    <PeriodContext.Provider value={{ period, today, onPeriod: setPeriod, todayList }}>
    <div className="mx-auto w-full max-w-3xl space-y-5 max-sm:space-y-1.5">
      {/* One tab bar for all the pages; on a phone it scrolls, with room at both ends so even the first and last tab can reach the middle */}
      <div
        ref={bar}
        role="tablist"
        aria-label="Quick Entry pages"
        className="flex w-full gap-1 overflow-x-auto rounded-xl bg-muted p-1 max-sm:rounded-lg max-sm:p-0.5 [scrollbar-width:none] before:w-[20%] before:shrink-0 after:w-[20%] after:shrink-0 sm:w-fit sm:overflow-visible sm:before:hidden sm:after:hidden [&::-webkit-scrollbar]:hidden"
      >
        {ORDER.map((p) => (
          <Fragment key={p.id}>{tab(active === p.id, () => show(p.id), p.label, p.icon, p.id)}</Fragment>
        ))}
      </div>

      {/* Totals and "‹ Today ›" under the tabs. Sleep has no use for them; hidden (not removed) so they are ready when you leave it. */}
      <div className={cn(active === "sleep" && "hidden")}>
        <PeriodHeader period={period} onPeriod={setPeriod} today={today} food={active === "food"} todayList={todayList} getTotals={getTotals} getFoodTotal={foodActions.getTotal} />
      </div>

      <div
        ref={frame}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={end}
        onPointerCancel={end}
        className="overflow-x-clip [touch-action:pan-y] lg:overflow-visible"
      >
        <div style={{ transform: offset, transition: dragging ? "none" : "transform 250ms ease-out" }} className="flex w-full lg:!transform-none">
          {ORDER.map((p) => (
            <section
              key={p.id}
              id={`entry-panel-${p.id}`}
              aria-label={p.label}
              inert={!desktop && active !== p.id}
              data-active={active === p.id}
              className="w-full shrink-0 lg:max-w-3xl lg:data-[active=false]:hidden"
            >
              {pages[p.id]}
            </section>
          ))}
        </div>
      </div>
    </div>
    </PeriodContext.Provider>
  );
}
