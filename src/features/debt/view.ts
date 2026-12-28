import type { DebtSettings } from "@/features/quick-pay/settings-model";
import type { DebtRow, DebtSummary } from "./types";

/**
 * What the Debt Management page shows, following Settings: people left out there are not listed, and (when asked)
 * so are people who are settled. The totals are worked out again from the people who are listed.
 */
/** Adds up a list of rows into a summary. Pure, so the page and the server share it. */
export function totals(rows: DebtRow[]): DebtSummary {
  const sum = (pick: (r: DebtRow) => number) => rows.reduce((s, r) => s + pick(r), 0);
  return {
    rows,
    totalSplitPaise: sum((r) => r.totalSplitPaise),
    totalShoppingPaise: sum((r) => r.shoppingPaise),
    totalPortalPaise: sum((r) => r.portalPaise),
    totalDebtPaise: sum((r) => r.totalDebtPaise),
    totalPaidPaise: sum((r) => r.paidPaise),
    totalRemainingPaise: sum((r) => r.remainingPaise),
  };
}

export function visibleDebtRows(summary: DebtSummary, settings: Pick<DebtSettings, "hiddenPersonIds" | "hideSettled">): DebtSummary {
  const hidden = new Set(settings.hiddenPersonIds);
  const rows = summary.rows.filter((r: DebtRow) => !hidden.has(r.partyId) && !(settings.hideSettled && r.remainingPaise === 0));
  return totals(rows);
}

/** The payment filter above the table. */
export type PaymentFilter = "all" | "settled" | "pending";

/** How many people the table lists under All until "Show all" is pressed. */
export const FIRST_PEOPLE = 5;

/** Settled means nothing is left to pay, which includes people who have paid ahead. Pending means money is still owed. */
export function filterByPayment(summary: DebtSummary, filter: PaymentFilter): DebtSummary {
  if (filter === "all") return summary;
  return totals(summary.rows.filter((r) => (filter === "pending" ? r.remainingPaise > 0 : r.remainingPaise <= 0)));
}
