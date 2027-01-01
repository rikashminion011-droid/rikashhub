import type { SplitKind } from "./shares";
import { keywordKey, type KeywordEntry } from "./keywords";
import type { BankOption, CategoryOption, PersonOption, QuickPayOptions } from "./types";
import type { EntryType } from "./validation";

/**
 * What Settings lets Quick Entry offer. Banks and people left out there stay in your lists everywhere else, and one
 * that is already chosen on an entry is still shown, so opening an old entry never loses its bank or person.
 */

/**
 * A list put in a chosen order: the ids in `order` first, in that order, then everything else in its own order. Ids that no
 * longer exist are skipped, so a removed bank or person never breaks the list.
 */
export function inOrder<T extends { id: string }>(items: readonly T[], order: readonly string[] | undefined): T[] {
  if (!order || order.length === 0) return [...items];
  const rank = new Map<string, number>();
  order.forEach((id, i) => !rank.has(id) && rank.set(id, i));
  return items
    .map((item, i) => ({ item, i }))
    .sort((a, b) => (rank.get(a.item.id) ?? order.length + a.i) - (rank.get(b.item.id) ?? order.length + b.i))
    .map(({ item }) => item);
}

/** The banks offered in Through dropdowns, in the dropdown order. `keep` are ids that must stay (the bank already chosen). */
export function visibleBanks(options: Pick<QuickPayOptions, "banks" | "settings">, keep: readonly (string | null)[] = []): BankOption[] {
  const hidden = new Set(options.settings.banks.hiddenIds);
  const mains = new Set(options.settings.banks.hiddenMainIds ?? []);
  return inOrder(options.banks.filter((b) => !(hidden.has(b.id) || (b.mainId && mains.has(b.mainId))) || keep.includes(b.id)), options.settings.banks.order);
}

/** The payment methods the Quick Switch (⇄ beside Through) moves through, in its own order. */
export function switchBanks(options: Pick<QuickPayOptions, "banks" | "settings">): BankOption[] {
  const skipped = new Set(options.settings.banks.switchHiddenIds ?? []);
  const mains = new Set(options.settings.banks.hiddenMainIds ?? []);
  return inOrder(options.banks.filter((b) => !skipped.has(b.id) && !(b.mainId && mains.has(b.mainId))), options.settings.banks.switchOrder);
}

/** The people offered for a Split or a Debt. `keep` are people already chosen. */
export function availablePersons(options: Pick<QuickPayOptions, "persons" | "settings">, kind: SplitKind, keep: readonly string[] = []): PersonOption[] {
  const hidden = new Set(kind === "DEBT" ? options.settings.debt.hiddenPersonIds : options.settings.split.hiddenPersonIds);
  return inOrder(options.persons.filter((p) => !hidden.has(p.id) || keep.includes(p.id)), options.settings.split.order);
}

/**
 * One list of categories for both a Debit and a Credit: every category, whichever kind it was first created as (the
 * Debit ones first, in their main and sub order, then the Credit ones). Nothing already saved is lost, and a category
 * can be used on either kind of entry.
 */
export function sharedCategories(debit: readonly CategoryOption[], credit: readonly CategoryOption[]): CategoryOption[] {
  const seen = new Set<string>();
  const names = new Set<string>();
  return [...debit, ...credit].filter((c) => {
    if (seen.has(c.id)) return false;
    seen.add(c.id);
    // A Credit category with the same name as a Debit one (OFFICE and Office) is the same choice: it is listed once, the Debit one.
    const name = c.label.trim().toLowerCase();
    if (names.has(name)) return false;
    names.add(name);
    return true;
  });
}

/** The categories offered on an entry. A Debit and a Credit share the same list (see `sharedCategories`). */
export function categoriesFor(options: Pick<QuickPayOptions, "categories" | "creditCategories"> & { settings?: Pick<QuickPayOptions["settings"], "categories"> }, type?: EntryType): CategoryOption[] {
  void type;
  // The order chosen in Settings > Categories (sub-categories stay under their main one).
  return inOrder(sharedCategories(options.categories, options.creditCategories), options.settings?.categories?.order);
}

/** Memory categories: the categories this reason has had, the latest first, that can still be chosen. Empty while it is off. */
export function rememberedFor(options: Pick<QuickPayOptions, "categories" | "creditCategories" | "reasonMemory">, reason: string, type: EntryType): string[] {
  const ids = options.reasonMemory && Object.hasOwn(options.reasonMemory, keywordKey(reason)) ? options.reasonMemory[keywordKey(reason)]! : [];
  const known = new Set(categoriesFor(options, type).map((c) => c.id));
  return ids.filter((id) => known.has(id));
}

/** The reason keywords that belong to the categories of a Debit, or of a Credit (a word never picks a category of the other kind). */
export function keywordsFor(options: Pick<QuickPayOptions, "categories" | "creditCategories" | "keywords">, type: EntryType): KeywordEntry[] {
  const ids = new Set(categoriesFor(options, type).map((c) => c.id));
  return options.keywords.filter((k) => ids.has(k.categoryId));
}
