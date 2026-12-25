"use client";

import { createContext, useContext } from "react";
import { periodFor, periodRange, type Period } from "../period";
import type { DayList } from "../types";

/** Sent whenever something is saved, edited or deleted, so the totals at the top and the Transactions list read themselves again. */
export const DATA_CHANGED_EVENT = "quickpay:data-changed";
export const notifyDataChanged = () => window.dispatchEvent(new Event(DATA_CHANGED_EVENT));

/** The period chosen in the header above the tabs; the Transactions list shows the same one. */
export const PeriodContext = createContext<{ period: Period; today: string; /** Changes it for the whole page. */ onPeriod?: (next: Period) => void; /** Today's list, sent with the page. */ todayList?: DayList | null } | null>(null);

/** The list that came with the page, when it covers this period: shown at once while the latest is read. */
export function readyList(list: DayList | null | undefined, period: Period): DayList | null {
  const { from, to } = periodRange(period);
  return list && from === list.date && to === list.date ? list : null;
}

export function usePeriod(fallbackToday: string): { period: Period; today: string; todayList?: DayList | null } {
  return useContext(PeriodContext) ?? { period: periodFor("day", fallbackToday), today: fallbackToday };
}
