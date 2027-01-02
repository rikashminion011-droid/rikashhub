import type { HubData } from "@/features/hub/model";
import { addMonthsClamped } from "@/lib/date-range";

/** An EMI worked out: interest on what is still owed, GST on that interest, and one row for each month. */

export interface EmiMonth {
  number: number;
  date: string;
  principalPaise: number;
  interestPaise: number;
  gstPaise: number;
  /** What is paid that month, GST included. */
  totalPaise: number;
  /** Still owed after it. */
  balancePaise: number;
  paid: boolean;
}
export interface EmiPlan {
  monthlyPaise: number;
  months: EmiMonth[];
  interestPaise: number;
  gstPaise: number;
  totalPaise: number;
  paidPaise: number;
  leftPaise: number;
  next: EmiMonth | null;
}

/** The usual bank formula: the same amount each month, before GST. */
export function monthlyAmount(amountPaise: number, months: number, yearlyPercent: number): number {
  const r = yearlyPercent / 1200;
  return Math.round(r === 0 ? amountPaise / months : (amountPaise * r) / (1 - (1 + r) ** -months));
}

export function emiPlan(e: Pick<HubData<"emi">, "amountPaise" | "months" | "interest" | "gst" | "monthlyPaise" | "firstDate" | "paid">): EmiPlan {
  const monthlyPaise = e.monthlyPaise ?? monthlyAmount(e.amountPaise, e.months, e.interest);
  let balance = e.amountPaise;
  const months = Array.from({ length: e.months }, (_, i): EmiMonth => {
    const interestPaise = Math.round((balance * e.interest) / 1200);
    // The last month clears whatever rounding, or an amount typed by hand, has left.
    const principalPaise = i === e.months - 1 ? balance : Math.max(0, Math.min(balance, monthlyPaise - interestPaise));
    balance -= principalPaise;
    const gstPaise = Math.round((interestPaise * e.gst) / 100);
    return { number: i + 1, date: addMonthsClamped(e.firstDate, i), principalPaise, interestPaise, gstPaise, totalPaise: principalPaise + interestPaise + gstPaise, balancePaise: balance, paid: e.paid.includes(i + 1) };
  });
  const sum = (of: (m: EmiMonth) => number, list = months) => list.reduce((s, m) => s + of(m), 0);
  const total = sum((m) => m.totalPaise);
  const paid = sum((m) => m.totalPaise, months.filter((m) => m.paid));
  return { monthlyPaise, months, interestPaise: sum((m) => m.interestPaise), gstPaise: sum((m) => m.gstPaise), totalPaise: total, paidPaise: paid, leftPaise: total - paid, next: months.find((m) => !m.paid) ?? null };
}
