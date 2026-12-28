import { BILLS_TITLE } from "@/features/monthly-due/model";
import type { MonthlyDueFigures } from "@/features/monthly-due/server/figures";
import { keywordsFor } from "@/features/quick-pay/availability";
import { startState, toQuickPayInput, withCategoryAction, withReason } from "@/features/quick-pay/entry-state";
import type { DueWidgetSettings, SleepWidgetSettings } from "@/features/quick-pay/settings-model";
import type { QuickPayOptions } from "@/features/quick-pay/types";
import type { EntryType, QuickPayInput } from "@/features/quick-pay/validation";
import type { SleepAction } from "@/features/sleep/tracking";

/** The widgets on the phone's home screen: what they offer or show, and how what they send becomes an entry. */

export interface PastEntry {
  reason: string;
  amountPaise: number;
  accountId: string;
  categoryId: string | null;
}

export type Favourite = PastEntry;

export const MAX_FAVOURITES = 4;

/** The debits made again and again (the same reason and amount), most often first, each with the bank and category used last. `past` is newest first. */
export function favouritesOf(past: readonly PastEntry[], options: Pick<QuickPayOptions, "banks" | "categories">): Favourite[] {
  const seen = new Map<string, { entry: PastEntry; count: number }>();
  for (const e of past) {
    const reason = e.reason.trim();
    if (!reason) continue;
    const key = `${reason.toLowerCase()}|${e.amountPaise}`;
    const known = seen.get(key);
    if (known) known.count++;
    else seen.set(key, { entry: { ...e, reason }, count: 1 });
  }
  return [...seen.values()]
    .filter(({ entry, count }) => count > 1 && options.banks.some((b) => b.id === entry.accountId))
    .sort((a, b) => b.count - a.count)
    .slice(0, MAX_FAVOURITES)
    .map(({ entry }) => ({ ...entry, categoryId: options.categories.some((c) => c.id === entry.categoryId) ? entry.categoryId : null }));
}

export interface WidgetPayment {
  type: EntryType;
  amount: string;
  reason: string;
  accountId: string;
  /** Given by a one-tap button; otherwise the Reason's keyword or your default picks it, as in Quick Entry. */
  categoryId?: string | null;
}

/** The entry Quick Entry itself would save for this: with its default split, and what the category does by itself. */
export function widgetEntry(payment: WidgetPayment, options: QuickPayOptions): QuickPayInput {
  const form = startState(payment.type, options);
  const filled = payment.categoryId ? { ...form, reason: payment.reason, categoryId: payment.categoryId } : withReason(form, payment.reason, keywordsFor(options, payment.type));
  return toQuickPayInput({ ...withCategoryAction(filled, options), amount: payment.amount, accountId: payment.accountId });
}

/** The Monthly Due widget's lines: the figures ticked in Settings, named and ordered as on the page. */
export function dueRows(f: MonthlyDueFigures, show: DueWidgetSettings): { name: string; amountPaise: number }[] {
  return [
    ...(show.myDue ? [{ name: "My Due", amountPaise: f.myDuePaise }] : []),
    ...(show.bills ? [{ name: BILLS_TITLE, amountPaise: f.billsPaise }] : []),
    ...(show.debt ? [{ name: "Debt Amount", amountPaise: f.debtPaise }] : []),
    ...(show.balance ? [{ name: "Balance Amount", amountPaise: f.balancePaise }] : []),
    ...(show.balanceOn ? [{ name: f.balanceOn.title, amountPaise: f.balanceOn.amountPaise }] : []),
  ];
}

/** The Sleep widget's buttons: the ones chosen in Settings that are still turned on, or else what comes next. */
export function sleepButtons(widget: SleepWidgetSettings, actions: readonly SleepAction[], next: readonly SleepAction[]): { id: string; name: string }[] {
  const chosen = widget.buttons === "chosen" ? actions.filter((a) => a.enabled && widget.actionIds.includes(a.id)) : [];
  return (chosen.length > 0 ? chosen : next).map(({ id, name }) => ({ id, name }));
}

/** Newest first, each text once. */
export function uniqueNotes(notes: readonly string[], max = 6): string[] {
  const seen = new Set<string>();
  return notes.filter((n) => n.trim() && !seen.has(n.trim().toLowerCase()) && seen.add(n.trim().toLowerCase())).slice(0, max);
}
