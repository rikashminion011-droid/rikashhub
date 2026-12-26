import { keywordsFor } from "@/features/quick-pay/availability";
import { emptyState, toQuickPayInput, withCategoryAction, withReason } from "@/features/quick-pay/entry-state";
import type { QuickPayOptions } from "@/features/quick-pay/types";
import type { EntryType, QuickPayInput } from "@/features/quick-pay/validation";

/** The payment and food widgets on the phone's home screen: what they offer, and how what they send becomes an entry. */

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
  const start = emptyState(options.settings, options);
  // The default category and split are for debits.
  const form = payment.type === "DEBIT" ? { ...start, type: payment.type, categoryId: start.categoryId ?? defaultCategory(options) } : { ...start, type: payment.type, categoryId: null, splitKind: null, shares: [] };
  const filled = payment.categoryId ? { ...form, reason: payment.reason, categoryId: payment.categoryId } : withReason(form, payment.reason, keywordsFor(options, payment.type));
  return toQuickPayInput({ ...withCategoryAction(filled, options), amount: payment.amount, accountId: payment.accountId });
}

/** The default category, also when Quick Entry is set to open as a Credit. */
function defaultCategory(options: QuickPayOptions): string | null {
  const id = options.settings.fields.defaults.categoryId;
  return options.categories.some((c) => c.id === id) ? id : null;
}

/** Newest first, each text once. */
export function uniqueNotes(notes: readonly string[], max = 6): string[] {
  const seen = new Set<string>();
  return notes.filter((n) => n.trim() && !seen.has(n.trim().toLowerCase()) && seen.add(n.trim().toLowerCase())).slice(0, max);
}
