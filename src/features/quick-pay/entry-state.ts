import { matchCategory } from "./keywords";
import type { OthersDetail } from "@/lib/others";
import type { CategoryAction, QuickPaySettingsData } from "./settings-model";
import { evenPercents, singlePercent, type SplitKind } from "./shares";
import type { SplitMethod } from "./split";
import type { EntryDetails, QuickPayOptions, RecentCredit } from "./types";
import type { EntryType, QuickPayInput } from "./validation";

/**
 * The state of the Quick Entry form, shared by the page form and the edit pop-up, and the rules for filling it:
 * defaults from Settings, the category picked from the Reason, and Credits Added choices.
 */

export interface FormState {
  amount: string;
  type: EntryType;
  reason: string;
  accountId: string | null;
  categoryId: string | null;
  /** True once you picked or cleared the category yourself: from then on a keyword never changes it. */
  categoryManual: boolean;
  /** True while the category on screen was chosen by a keyword (so it can follow the Reason as you type). */
  categoryAuto: boolean;
  /** Split or Debt when the entry is shared with people; null when it is not. Only one of the two can be on. */
  splitKind: SplitKind | null;
  /** The chosen people with their shares, in the order chosen. */
  shares: FormShare[];
  creditsAdded: boolean;
  creditIds: string[];
  /** True once the credit was chosen (or deliberately left out) by hand: a new debit is then not given a credit by itself. */
  creditManual: boolean;
  /** The Shopping Records platform of this Debit (Shopping Portals), or null. */
  shoppingPlatformId: string | null;
  /** For a Credit: who credited it. Null means Others. */
  creditedById: string | null;
  /** The My Savings category it is saved to (Save to: a credit adds, a debit takes away), or null. */
  saveToGoalId?: string | null;
  /** What is typed beside an Others choice: "Local Vegetable Shop" for Others – Local Vegetable Shop. */
  others?: OthersDetail;
  /** Set while a category's action (Settings > Categories) filled in the Split, Debt or Shopping Portal: what it filled, and what was there before. */
  auto?: AutoFill | null;
}

/** The parts of the form a category's action fills in. */
export interface ActionPart {
  splitKind: SplitKind | null;
  shares: FormShare[];
  shoppingPlatformId: string | null;
}
export interface AutoFill {
  categoryId: string;
  before: ActionPart;
  after: ActionPart;
}

/** One chosen person. `edited` is true once you typed their share yourself, so choosing more people never changes it. */
export interface FormShare {
  partyId: string;
  method: SplitMethod;
  /** A percentage ("50") or, for FIXED, an amount ("25"). */
  value: string;
  edited: boolean;
}

const rupees = (paise: number) => (paise / 100).toFixed(2).replace(/\.00$/, "");

/** A new, empty form, with the defaults chosen in Settings. */
export function emptyState(settings: QuickPaySettingsData, options?: Pick<QuickPayOptions, "banks" | "categories" | "persons">): FormState {
  const { fields, split } = settings;
  // A default that has since been removed is ignored instead of leaving a dead selection.
  const bank = options && fields.defaults.bankId && !options.banks.some((b) => b.id === fields.defaults.bankId) ? null : fields.defaults.bankId;
  // The default category is a Debit category, so it is only used when the form opens as a Debit.
  const category = fields.defaults.type !== "DEBIT" || (options && fields.defaults.categoryId && !options.categories.some((c) => c.id === fields.defaults.categoryId)) ? null : fields.defaults.categoryId;
  const party = options && split.defaultPartyId && !options.persons.some((p) => p.id === split.defaultPartyId) ? null : split.defaultPartyId;
  // A default preset gives a ticked Split its people and percentages.
  const preset = split.enabledByDefault ? presetShares(settings, split.defaultPresetId, options?.persons) : [];
  return {
    amount: "",
    type: fields.defaults.type,
    reason: "",
    accountId: bank,
    categoryId: category,
    categoryManual: false,
    categoryAuto: false,
    splitKind: split.enabledByDefault ? "SPLIT" : null,
    shares:
      preset.length > 0
        ? preset
        : split.enabledByDefault && party
        ? [
            split.method === "PERCENT"
              ? { partyId: party, method: "PERCENT", value: String(split.defaultPercent), edited: false }
              : { partyId: party, method: "FIXED", value: split.defaultFixedPaise > 0 ? rupees(split.defaultFixedPaise) : "", edited: true },
          ]
        : [],
    creditsAdded: false,
    creditIds: [],
    creditManual: false,
    shoppingPlatformId: null,
    creditedById: null,
    auto: null,
  };
}

/** A new entry that starts as this type, whichever one Settings opens with. The default category and split are for debits. */
export function startState(type: EntryType, options: Pick<QuickPayOptions, "banks" | "categories" | "persons" | "settings">): FormState {
  const start = emptyState(options.settings, options);
  if (type === "CREDIT") return { ...start, type, categoryId: null, splitKind: null, shares: [] };
  const usual = options.settings.fields.defaults.categoryId;
  return { ...start, type, categoryId: options.categories.some((c) => c.id === usual) ? usual : null };
}

/** The people and percentages of a saved Split preset, ready for the form (people no longer in your list are left out). */
export function presetShares(settings: Pick<QuickPaySettingsData, "split">, presetId: string | null, persons?: readonly { id: string }[]): FormShare[] {
  const preset = presetId ? settings.split.presets.find((p) => p.id === presetId) : undefined;
  if (!preset) return [];
  return preset.shares.filter((s) => !persons || persons.some((p) => p.id === s.partyId)).map((s) => ({ partyId: s.partyId, method: "PERCENT" as const, value: String(s.percent), edited: true }));
}

/** The form filled from a saved entry (for editing). Its category counts as chosen by you. */
export function fromEntry(entry: EntryDetails, settings: QuickPaySettingsData): FormState {
  const base = emptyState(settings);
  return {
    ...base,
    amount: (entry.amountPaise / 100).toFixed(2),
    type: entry.type,
    reason: entry.reason,
    accountId: entry.accountId,
    categoryId: entry.categoryId,
    categoryManual: true,
    categoryAuto: false,
    splitKind: entry.splitKind,
    // What was saved is kept as it is: opening an entry to edit it never re-divides anyone's share.
    shares: entry.shares.map((x) => ({ partyId: x.partyId, method: "PERCENT" as const, value: String(Number(x.percent.toFixed(2))), edited: true })),
    creditsAdded: entry.creditIds.length > 0,
    creditIds: [...entry.creditIds],
    creditManual: true,
    shoppingPlatformId: entry.shoppingPlatformId,
    creditedById: entry.creditedById,
    saveToGoalId: entry.saveToGoalId ?? null,
    others: { ...entry.others },
    auto: null,
  };
}

/**
 * The form after the Reason changes. `keywords` are the ones for this kind of entry (see keywordsFor). If you have not chosen the category yourself, a keyword in the Reason picks it;
 * with none, the category the reason had last time (`remembered`, Memory categories) is used;
 * if a keyword picked it earlier and no longer matches, it is cleared again. A category you chose is never touched.
 */
export function withReason(form: FormState, reason: string, keywords: QuickPayOptions["keywords"], remembered: readonly string[] = []): FormState {
  const next = { ...form, reason };
  if (form.categoryManual) return next;
  const matched = matchCategory(reason, keywords) ?? remembered[0];
  if (matched) return { ...next, categoryId: matched, categoryAuto: true };
  if (form.categoryAuto) return { ...next, categoryId: null, categoryAuto: false };
  return next;
}

/** You chose (or cleared) the category: keywords stop changing it for this entry. */
export const withCategory = (form: FormState, categoryId: string | null): FormState => ({ ...form, categoryId, categoryManual: true, categoryAuto: false });

/** The item after `current` in `ids`, wrapping to the first after the last (or the first when nothing is chosen yet). */
export function cycleId(ids: readonly string[], current: string | null): string | null {
  if (ids.length === 0) return null;
  const at = current === null ? -1 : ids.indexOf(current);
  return ids[(at + 1) % ids.length]!;
}

/** Which credit is chosen when Credit History first opens, per Settings. Only one credit can be chosen. */
export function defaultCreditSelection(choices: readonly RecentCredit[], settings: QuickPaySettingsData["credits"]): string[] {
  const credits = choices.filter((c) => c.type === "CREDIT");
  if (settings.defaultSelection === "latest" || settings.defaultSelection === "custom") return credits.slice(0, 1).map((c) => c.id);
  return [];
}

/**
 * The people chosen for a Split or Debt. A person's share you have not typed yourself is worked out again whenever the
 * group changes: one person gets the default percentage (50% for a Split, 100% for a Debt, both set in Settings),
 * several divide the amount equally. Shares you typed stay as they are.
 */
export function withPeople(form: FormState, ids: readonly string[], settings: QuickPaySettingsData): FormState {
  if (!form.splitKind) return form;
  return { ...form, shares: peopleShares(form.shares, ids, form.splitKind, settings) };
}

/** The shares for a chosen group of people (see withPeople). Also used by the Add Bulk sheet, one row at a time. */
export function peopleShares(current: readonly FormShare[], ids: readonly string[], kind: SplitKind, settings: QuickPaySettingsData): FormShare[] {
  const existing = new Map(current.map((s) => [s.partyId, s]));
  const people = ids.map((id) => existing.get(id) ?? ({ partyId: id, method: "PERCENT", value: "", edited: false } satisfies FormShare));
  const single = singlePercent(kind, settings.split.defaultPercent, settings.debt.defaultPercent);
  // Several people share equally (50% each for two); with "equal" turned off each one starts at the default percentage.
  const autos = settings.split.equalDivide || people.length === 1 ? evenPercents(people.length, single) : people.map(() => single);
  return people.map((p, i) => (p.edited ? p : { ...p, method: "PERCENT" as const, value: String(autos[i]) }));
}

/** A person's share typed by hand, on a list of shares. */
export const shareValueOf = (shares: readonly FormShare[], partyId: string, method: SplitMethod, value: string): FormShare[] =>
  shares.map((s) => (s.partyId === partyId ? { ...s, method, value, edited: true } : s));

/** Switches between Split and Debt (or off), keeping the chosen people and working their shares out again. */
export function withKind(form: FormState, kind: SplitKind | null, settings: QuickPaySettingsData, defaultPartyId: string | null): FormState {
  if (kind === null) return { ...form, splitKind: null, shares: [] };
  // Ticking Split with nobody chosen yet starts with the default preset's people and percentages, when one is set.
  if (kind === "SPLIT" && form.shares.length === 0 && defaultPartyId === settings.split.defaultPartyId) {
    const preset = presetShares(settings, settings.split.defaultPresetId);
    if (preset.length > 0) return { ...form, splitKind: "SPLIT", shares: preset };
  }
  // A Debt is for one person: moving from a Split of several keeps only the first.
  if (kind === "DEBT" && form.shares.length > 1) form = { ...form, shares: form.shares.slice(0, 1) };
  const ids = form.shares.length > 0 ? form.shares.map((s) => s.partyId) : defaultPartyId ? [defaultPartyId] : [];
  // The shares are re-divided for the new kind, so a Debt starts at 100% where a Split starts at 50%.
  return withPeople({ ...form, splitKind: kind, shares: form.shares.map((s) => ({ ...s, edited: false })) }, ids, settings);
}

/** You typed one person's share (a percentage or an amount). */
export function withShareValue(form: FormState, partyId: string, method: SplitMethod, value: string): FormState {
  return { ...form, shares: form.shares.map((s) => (s.partyId === partyId ? { ...s, method, value, edited: true } : s)) };
}

/** What the form sends to be validated and saved. A Credit carries a Credit category but never a Debt or Credits Added. */
export function toQuickPayInput(form: FormState): QuickPayInput {
  const debit = form.type === "DEBIT";
  return {
    amount: form.amount,
    type: form.type,
    reason: form.reason,
    accountId: form.accountId,
    categoryId: form.categoryId,
    split: {
      enabled: form.splitKind !== null && (debit || form.splitKind === "SPLIT"),
      kind: form.splitKind ?? "SPLIT",
      shares: form.shares.map(({ partyId, method, value }) => ({ partyId, method, value })),
    },
    creditIds: debit ? form.creditIds : [],
    creditAuto: debit && !form.creditManual,
    shoppingPlatformId: debit ? form.shoppingPlatformId : null,
    creditedById: debit ? null : form.creditedById,
    saveToGoalId: form.saveToGoalId ?? null,
    others: form.others ?? {},
  };
}

/**
 * The person a category puts the Debt on by itself: choosing the category Office means the Debt is to the person called
 * Office. Null when the category is something else or there is no person called Office.
 */
export function officeDebtPerson(categoryId: string | null, options: Pick<QuickPayOptions, "categories" | "persons">): string | null {
  if (!categoryId) return null;
  const category = options.categories.find((c) => c.id === categoryId);
  if (!category || category.mainName.trim().toLowerCase() !== "office") return null;
  return options.persons.find((p) => p.name.trim().toLowerCase() === "office")?.id ?? null;
}

/** Choosing the category Office on a Debit that is not shared yet puts the Debt on Office (you can change or clear it). */
export function withOfficeDebt(form: FormState, options: Pick<QuickPayOptions, "categories" | "persons" | "settings">): FormState {
  if (form.type !== "DEBIT" || form.splitKind !== null) return form;
  const person = officeDebtPerson(form.categoryId, options);
  return person ? withKind(form, "DEBT", options.settings, person) : form;
}

const partOf = (form: FormState): ActionPart => ({ splitKind: form.splitKind, shares: form.shares, shoppingPlatformId: form.shoppingPlatformId });
const samePart = (a: ActionPart, b: ActionPart) => JSON.stringify(a) === JSON.stringify(b);

/** What a category is set to do in Settings > Categories, or null when nothing was set for it. */
export function categoryActionFor(settings: Pick<QuickPaySettingsData, "categories">, categoryId: string | null): CategoryAction | null {
  if (!categoryId) return null;
  return settings.categories?.actions.find((a) => a.categoryId === categoryId) ?? null;
}

/** The person a category puts the Debt on by itself: its Debit To person in Settings > Categories or, with no action set, Office. */
export function categoryDebtPerson(categoryId: string | null, options: Pick<QuickPayOptions, "categories" | "persons" | "settings">): string | null {
  const action = categoryActionFor(options.settings, categoryId);
  if (!action) return officeDebtPerson(categoryId, options);
  return action.action === "DEBT" && action.partyId && options.persons.some((p) => p.id === action.partyId) ? action.partyId : null;
}

/**
 * True when the category changes from `from` to `to` and the sharing is only the Debt that `from` puts on by itself (one
 * person, as a Debt), which `to` does not put on: that Debt then stops. A Debt to someone else, or a Split, is yours and stays.
 */
export function leavesCategoryDebt(
  sharing: { splitKind?: SplitKind | null; shares: readonly { partyId: string }[] },
  from: string | null,
  to: string | null,
  options: Pick<QuickPayOptions, "categories" | "persons" | "settings">,
): boolean {
  if (from === to || sharing.splitKind !== "DEBT" || sharing.shares.length !== 1) return false;
  const person = categoryDebtPerson(from, options);
  return person !== null && sharing.shares[0].partyId === person && categoryDebtPerson(to, options) !== person;
}

/**
 * The form after its category changed (picked by a Reason keyword or by you): the category's action fills in a Split preset,
 * a Debt on a person, or a Shopping Portal. It only fills what is still empty (or still just as the last category's action
 * left it), so anything you set yourself stays. What the previous category filled in, untouched since, is taken back first.
 * A category with no action set keeps the older rule: Office puts the Debt on the person called Office. Pass the category it
 * changed from as `fromCategoryId`, so the Debt that category put on stops (see leavesCategoryDebt).
 */
export function withCategoryAction(
  form: FormState,
  options: Pick<QuickPayOptions, "categories" | "persons" | "settings" | "shoppingPlatforms">,
  fromCategoryId?: string | null,
): FormState {
  if (form.auto && form.auto.categoryId === form.categoryId) return form;
  // Take back what the previous category filled in, if it is still exactly as it was left.
  if (form.auto) {
    const untouched = samePart(partOf(form), form.auto.after);
    form = { ...form, ...(untouched ? form.auto.before : {}), auto: null };
  }
  // The Debt the previous category put on (Office's Debt to Office) stops when the category is no longer that category,
  // also on an entry opened to edit it and when its share was changed since.
  if (fromCategoryId !== undefined && leavesCategoryDebt(form, fromCategoryId, form.categoryId, options)) form = { ...form, splitKind: null, shares: [] };
  const action = categoryActionFor(options.settings, form.categoryId);
  if (!action) return withOfficeDebt(form, options);
  if (action.action === "NONE" || !form.categoryId) return form;

  const before = partOf(form);
  // A Split that is only a default (nobody's share typed, or a preset as it is) can be replaced; anything you chose yourself is kept.
  const start = emptyState(options.settings);
  const sharesFree = form.splitKind === null || (form.splitKind === start.splitKind && samePart({ ...before, shoppingPlatformId: null }, { ...partOf(start), shoppingPlatformId: null })) || (form.splitKind === "SPLIT" && matchesPreset(form.shares, options.settings));
  let next: FormState = form;
  if (action.action === "SPLIT" && sharesFree) {
    const shares = presetShares(options.settings, action.presetId, options.persons);
    if (shares.length > 0) next = { ...form, splitKind: "SPLIT", shares };
  } else if (action.action === "DEBT" && sharesFree && form.type === "DEBIT") {
    const person = action.partyId && options.persons.some((p) => p.id === action.partyId) ? action.partyId : null;
    if (person) next = withKind({ ...form, splitKind: null, shares: [] }, "DEBT", options.settings, person);
  } else if (action.action === "SHOPPING" && form.shoppingPlatformId === null && form.type === "DEBIT") {
    const platform = options.shoppingPlatforms.find((p) => p.id === action.platformId);
    if (platform) next = { ...form, shoppingPlatformId: platform.id };
  }
  if (next === form) return form;
  return { ...next, auto: { categoryId: form.categoryId, before, after: partOf(next) } };
}

/** True when the shares are exactly one of the saved Split presets (the same people with the same percentages). */
export function matchesPreset(shares: readonly FormShare[], settings: Pick<QuickPaySettingsData, "split">): boolean {
  if (shares.length === 0) return false;
  const key = (list: readonly { partyId: string; percent: number }[]) => list.map((s) => `${s.partyId}:${Math.round(s.percent * 100)}`).sort().join(",");
  const typed = shares.every((s) => s.method === "PERCENT") ? key(shares.map((s) => ({ partyId: s.partyId, percent: Number(s.value) }))) : null;
  return typed !== null && settings.split.presets.some((p) => key(p.shares) === typed);
}

/**
 * Whether the people and percentages on screen are locked: Settings > Split turned off changing them by hand, and they are a
 * preset's (chosen by a category or as the default). Untick Split to clear them.
 */
export const sharesLocked = (form: FormState, settings: Pick<QuickPaySettingsData, "split">) => !settings.split.allowManualEdit && form.splitKind === "SPLIT" && matchesPreset(form.shares, settings);
