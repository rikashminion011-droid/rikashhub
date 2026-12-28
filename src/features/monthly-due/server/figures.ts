import type { PrismaClient } from "@/generated/prisma/client";
import { istDateOf } from "@/features/quick-pay/datetime";
import { getSettings } from "@/features/quick-pay/server/prefs";
import { customDefault, customHdfcDefault, type DateDefaults, type DueTicks } from "@/features/quick-pay/settings-model";
import { boxPeriod, hdfcFromParams, monthShown, periodFromParams, type HdfcPeriod, type PagePeriod } from "@/lib/period-params";
import { DUE_BOXES, balanceOnTitle, latestDueDate, tickedFigures, type BoxPeriod, type DueBox } from "../model";
import { getDueOverview, type DueOverview } from "./service";

/** Monthly Due as the page shows it: the saved default dates and ticks, and the figures they give. The page and the phone widget both read it here. */

export interface MonthlyDueView {
  dates: DateDefaults["monthlyDue"];
  ticks: DueTicks;
  period: PagePeriod;
  /** Custom dates saved as the page's default, as they are this month. */
  defaultRange: { from: string; to: string } | undefined;
  hdfc: HdfcPeriod;
  /** The same for the HDFC statement date, in the month shown. */
  hdfcDefault: { from: string; to: string } | undefined;
  boxes: Record<DueBox, BoxPeriod>;
  overview: DueOverview;
}

/** `params` is the page's address: a month or dates chosen there win over the saved defaults. The dates chosen inside a box are saved, and stay until changed. */
export async function loadMonthlyDue(db: PrismaClient, userId: string, params: Record<string, string | string[] | undefined>, now: Date): Promise<MonthlyDueView> {
  const today = istDateOf(now);
  const saved = await getSettings(db, userId);
  const dates = saved.dates.monthlyDue;
  const defaultRange = customDefault(dates, today.slice(0, 7));
  const period = periodFromParams(params, today, dates.general === "all", defaultRange);
  const hdfcDefault = customHdfcDefault(dates, monthShown(period, today));
  const hdfc = hdfcFromParams(params, today, dates.hdfc === "all", hdfcDefault);
  const boxes = Object.fromEntries(DUE_BOXES.map((b) => [b, boxPeriod(saved.dueBoxes[b], period, today)])) as Record<DueBox, BoxPeriod>;
  const overview = await getDueOverview(db, userId, { from: period.from, to: period.to }, { from: hdfc.from, to: hdfc.to }, boxes);
  return { dates, ticks: saved.dueTicks, period, defaultRange, hdfc, hdfcDefault, boxes, overview };
}

export interface MonthlyDueFigures {
  myDuePaise: number;
  billsPaise: number;
  debtPaise: number;
  /** Balance Amount: every account together. */
  balancePaise: number;
  /** "Balance on 6th December": the day after the latest due date. */
  balanceOn: { title: string; amountPaise: number; latestDueDate: string | null };
  /** The dates the figures cover. */
  period: { from: string; to: string; all: boolean };
  hdfc: { from: string; to: string; all: boolean };
}

/** The figures of Monthly Due as it opens (its saved default dates, each box's saved dates and the saved ticks), with no page or address needed. */
export async function monthlyDueFigures(db: PrismaClient, userId: string, now = new Date()): Promise<MonthlyDueFigures> {
  const { overview, ticks, period, hdfc } = await loadMonthlyDue(db, userId, {}, now);
  const f = tickedFigures(overview, ticks);
  const due = latestDueDate(overview, ticks);
  return {
    myDuePaise: f.myDuePaise,
    billsPaise: f.billsPaise,
    debtPaise: f.debtPaise,
    balancePaise: overview.updateBalance.totalPaise,
    balanceOn: { title: balanceOnTitle(due), amountPaise: f.newBalancePaise, latestDueDate: due },
    period: { from: period.from, to: period.to, all: period.all },
    hdfc: { from: hdfc.from, to: hdfc.to, all: hdfc.all },
  };
}
