import { hdfcCycle } from "@/features/credit-portal/model";
import { monthBounds } from "@/features/quick-pay/datetime";
import { ALL_TIME_FROM, endOfMonth } from "@/lib/date-range";

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);
const isMonth = (v: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(v);

export interface PagePeriod {
  from: string;
  to: string;
  /** The month the period starts in ("2026-11"): what a month-based control edits. For All time, the current month. */
  month: string;
  /** True when From and To dates were chosen instead of a month. */
  custom: boolean;
  /** True for All time: everything recorded, up to the end of this month. */
  all: boolean;
}

/** Everything recorded so far, up to the end of the current month (so a bill typed for this month is still in it). */
export const allTimeRange = (today: string) => ({ from: ALL_TIME_FROM, to: endOfMonth(today) });

/**
 * The period a page covers, from its address: ?from=…&to=… for dates, ?month=… for a month, ?all=1 for All time. With none
 * of those, the page's saved default (Settings > Default dates): the current month, or All time. Every page that has
 * the month and From/To controls reads it this way, so they all agree.
 */
export function periodFromParams(params: Record<string, string | string[] | undefined>, today: string, defaultAll = false, defaultRange?: { from: string; to: string }): PagePeriod {
  const rawFrom = one(params.from);
  const rawTo = one(params.to);
  if (isDate(rawFrom) || isDate(rawTo)) {
    let from = isDate(rawFrom) ? rawFrom : rawTo;
    let to = isDate(rawTo) ? rawTo : from;
    if (from > to) [from, to] = [to, from];
    return { from, to, month: from.slice(0, 7), custom: true, all: false };
  }
  const rawMonth = one(params.month);
  if (one(params.all) === "1" || (defaultAll && !isMonth(rawMonth))) return { ...allTimeRange(today), month: today.slice(0, 7), custom: false, all: true };
  // Custom dates saved as the page's default.
  if (!isMonth(rawMonth) && defaultRange && isDate(defaultRange.from) && isDate(defaultRange.to)) {
    const [from, to] = defaultRange.from <= defaultRange.to ? [defaultRange.from, defaultRange.to] : [defaultRange.to, defaultRange.from];
    return { from, to, month: from.slice(0, 7), custom: true, all: false };
  }
  const month = isMonth(rawMonth) ? rawMonth : today.slice(0, 7);
  const bounds = monthBounds(month)!;
  return { from: bounds.from, to: bounds.to, month, custom: false, all: false };
}

/** The month saved dates that move every month are shown for: the month the page is on, or today's when it shows dates or All time. */
export const monthShown = (period: PagePeriod, today: string) => (period.custom || period.all ? today.slice(0, 7) : period.month);

export interface HdfcPeriod {
  from: string;
  to: string;
  /** True when From and To were chosen instead of the billing cycle. */
  custom: boolean;
  /** True for All time. */
  all: boolean;
}

/**
 * The Credit Portal > HDFC > Statement date filter, kept apart from the general one: ?hfrom=…&hto=… for dates, ?hall=1 for All
 * time, ?hcycle=1 for the billing cycle; else the page's saved default (the 15th to 15th cycle of today, or All time).
 */
export function hdfcFromParams(params: Record<string, string | string[] | undefined>, today: string, defaultAll = false, defaultRange?: { from: string; to: string }): HdfcPeriod {
  const rawFrom = one(params.hfrom);
  const rawTo = one(params.hto);
  if (isDate(rawFrom) || isDate(rawTo)) {
    let from = isDate(rawFrom) ? rawFrom : rawTo;
    let to = isDate(rawTo) ? rawTo : from;
    if (from > to) [from, to] = [to, from];
    return { from, to, custom: true, all: false };
  }
  if (one(params.hall) === "1" || (defaultAll && one(params.hcycle) !== "1")) return { ...allTimeRange(today), custom: false, all: true };
  // Custom dates saved as the page's HDFC default.
  if (one(params.hcycle) !== "1" && defaultRange && isDate(defaultRange.from) && isDate(defaultRange.to)) {
    const [from, to] = defaultRange.from <= defaultRange.to ? [defaultRange.from, defaultRange.to] : [defaultRange.to, defaultRange.from];
    return { from, to, custom: true, all: false };
  }
  return { ...hdfcCycle(today), custom: false, all: false };
}

/** The dates a box covers: the ones saved for it, or else the page's period. */
export function boxPeriod(saved: { mode: "page" | "all" | "dates"; from: string; to: string }, page: PagePeriod, today: string): { from: string; to: string; all: boolean; own: boolean } {
  if (saved.mode === "all") return { ...allTimeRange(today), all: true, own: true };
  if (saved.mode === "dates" && isDate(saved.from) && isDate(saved.to)) return { from: saved.from, to: saved.to, all: false, own: true };
  return { from: page.from, to: page.to, all: page.all, own: false };
}

/** The address parts that carry a chosen period (general and HDFC) to another page, so it shows the same dates. */
export function carryPeriod(period: PagePeriod, hdfc?: HdfcPeriod): URLSearchParams {
  const q = new URLSearchParams();
  if (period.custom) {
    q.set("from", period.from);
    q.set("to", period.to);
  } else if (period.all) q.set("all", "1");
  else q.set("month", period.month);
  if (hdfc?.custom) {
    q.set("hfrom", hdfc.from);
    q.set("hto", hdfc.to);
  } else if (hdfc?.all) q.set("hall", "1");
  else if (hdfc) q.set("hcycle", "1");
  return q;
}
