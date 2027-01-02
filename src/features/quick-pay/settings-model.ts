import { z } from "zod";
import { dashboardSchema } from "@/features/dashboard/model";
import { foodTrackSchema } from "@/features/food/track";
import { generalSchema } from "@/features/general/model";
import { grocerySchema } from "@/features/grocery/model";
import { LIFE_SCHEMAS } from "@/features/life/settings-registry";
import { monthsBetween, moveRangeByMonths } from "@/lib/date-range";
import { DEFAULT_PERCENT_OPTIONS } from "./split";

/**
 * Everything Settings keeps besides banks, categories and people: field labels and defaults,
 * Split settings, and Credits Added settings. One validated JSON document per user, with these defaults
 * filling in anything not set yet.
 */

export const FIELD_KEYS = ["amount", "reason", "category", "bank", "split", "creditsAdded"] as const;
export type FieldKey = (typeof FIELD_KEYS)[number];

export const DEFAULT_LABELS: Record<FieldKey, string> = {
  amount: "Amount",
  reason: "Reason",
  category: "Category",
  bank: "Through",
  split: "Split",
  creditsAdded: "Credit History",
};

export const CREDIT_SOURCES = ["recent_credits", "recent_transactions", "credit_values", "last_transaction"] as const;
export type CreditSource = (typeof CREDIT_SOURCES)[number];

export const CREDIT_SOURCE_LABEL: Record<CreditSource, string> = {
  recent_credits: "Recent Credits",
  recent_transactions: "Recent Transactions",
  credit_values: "Credit Transaction Values",
  last_transaction: "Last Transaction",
};

export const CREDIT_SELECTIONS = ["none", "latest", "custom"] as const;
export type CreditSelection = (typeof CREDIT_SELECTIONS)[number];

const uuid = z.uuid();
const percent = z.number().gt(0).lte(100).multipleOf(0.01);

export const fieldsSchema = z.object({
  labels: z.object(Object.fromEntries(FIELD_KEYS.map((k) => [k, z.string().trim().min(1, "Enter a label.").max(30, "Use at most 30 characters.")])) as Record<FieldKey, z.ZodString>),
  defaults: z.object({
    /** Which of Debit or Credit is selected when Quick Entry opens. */
    type: z.enum(["DEBIT", "CREDIT"]),
    /** A bank selected when Quick Entry opens, or null to leave it empty. */
    bankId: uuid.nullable(),
    /** A category selected when Quick Entry opens, or null to leave it empty. */
    categoryId: uuid.nullable(),
  }),
});

/** A saved group of people with their percentages, chosen in one go (for example "Flatmates": Arun 33.33%, Bala 33.33%). */
export const splitPresetSchema = z
  .object({
    id: z.string().min(1).max(40),
    name: z.string().trim().min(1, "Name the preset.").max(40, "Use at most 40 characters."),
    shares: z.array(z.object({ partyId: uuid, percent })).min(1, "Add at least one person to the preset.").max(20),
  })
  .refine((p) => new Set(p.shares.map((s) => s.partyId)).size === p.shares.length, { message: "A person can be in a preset only once.", path: ["shares"] })
  .refine((p) => Math.round(p.shares.reduce((sum, s) => sum + s.percent, 0) * 100) <= 10000, { message: "A preset's percentages add up to more than 100%.", path: ["shares"] });
export type SplitPreset = z.infer<typeof splitPresetSchema>;

export const splitSchema = z.object({
  /** Whether the Split box is ticked when Quick Entry opens. */
  enabledByDefault: z.boolean(),
  /** PERCENT: a person's share is a percentage of the amount. FIXED: you type the share as an amount. */
  method: z.enum(["PERCENT", "FIXED"]),
  defaultPercent: percent,
  /** The percentages offered in the Split dropdown (custom values can still be typed). */
  percentOptions: z.array(percent).min(1, "Add at least one percentage.").max(20, "At most 20 percentages."),
  defaultPartyId: uuid.nullable(),
  /** The share filled in for the FIXED method, in paise. 0 leaves it empty. */
  defaultFixedPaise: z.number().int().min(0).max(99_999_999_99),
  /** People who are not offered in Split (they stay in your list and in Debt Management). */
  hiddenPersonIds: z.array(uuid).max(500).default([]),
  /** Whether each person's line shows the percentage list and the amount box. */
  showPercent: z.boolean().default(true),
  showAmount: z.boolean().default(true),
  /** With several people chosen: divide equally (₹50 and two people is ₹25 each), or give each the default percentage. */
  equalDivide: z.boolean().default(true),
  /** The order people are listed in for a Split or a Debt (anyone not listed follows, in the order they were added). */
  order: z.array(uuid).max(500).default([]),
  /** Saved groups of people and percentages. */
  presets: z.array(splitPresetSchema).max(50).default([]),
  /** The preset a Split starts with when it is ticked (its people and percentages); null uses the default person. */
  defaultPresetId: z.string().max(40).nullable().default(null),
  /** Whether the people and percentages a preset or a category filled in can still be changed on the entry. */
  allowManualEdit: z.boolean().default(true),
});

/** The Through list in Quick Entry: banks listed here are left out of its dropdowns (they still exist everywhere else). */
export const banksSchema = z.object({
  hiddenIds: z.array(uuid).max(500).default([]),
  /** Main files (a whole folder, such as Debit or GPay) left out of Quick Entry, whatever their accounts are set to. */
  hiddenMainIds: z.array(uuid).max(500).default([]),
  /** The order of the Through dropdown (anything not listed follows, in its own order). */
  order: z.array(uuid).max(500).default([]),
  /** Payment methods the Quick Switch (⇄ beside Through) skips. They can still be chosen from the dropdown. */
  switchHiddenIds: z.array(uuid).max(500).default([]),
  /** The order the Quick Switch moves through them, separate from the dropdown's. */
  switchOrder: z.array(uuid).max(500).default([]),
});

/**
 * What choosing a category does by itself, whether a Reason keyword picked it or you did: nothing, a Split with a saved preset,
 * a Debt on a person (Debt Management), or a Shopping Portal (Shopping Credits). Only one of these, so Split and Debt never
 * meet. Anything it fills in can still be changed before saving.
 */
export const CATEGORY_ACTIONS = ["NONE", "SPLIT", "DEBT", "SHOPPING"] as const;
export type CategoryActionKind = (typeof CATEGORY_ACTIONS)[number];
export const CATEGORY_ACTION_LABEL: Record<CategoryActionKind, string> = { NONE: "Do nothing", SPLIT: "Split", DEBT: "Debit To (Debt Management)", SHOPPING: "Shopping Credits" };
export const categoryActionSchema = z
  .object({
    categoryId: uuid,
    action: z.enum(CATEGORY_ACTIONS),
    presetId: z.string().max(40).nullable().default(null),
    partyId: uuid.nullable().default(null),
    platformId: z.string().max(60).nullable().default(null),
  })
  .refine((a) => a.action !== "SPLIT" || a.presetId, { message: "Choose the split preset for each category set to Split.", path: ["presetId"] })
  .refine((a) => a.action !== "DEBT" || a.partyId, { message: "Choose the person for each category set to Debit To.", path: ["partyId"] })
  .refine((a) => a.action !== "SHOPPING" || a.platformId, { message: "Choose the shopping portal for each category set to Shopping Credits.", path: ["platformId"] });
export type CategoryAction = z.infer<typeof categoryActionSchema>;

/** The order categories are listed in, and what each one does when chosen. */
export const categoriesSchema = z.object({
  order: z.array(uuid).max(1000).default([]),
  actions: z.array(categoryActionSchema).max(1000).default([]),
  /** Memory categories: typing a reason used before fills in the category it had then, and offers the others it has had. */
  memory: z.boolean().default(false),
});
export type CategorySettings = z.infer<typeof categoriesSchema>;

export const SWITCH_FEATURES = ["bank", "category", "split", "debt", "shopping", "credit", "foodNotes"] as const;
export type SwitchFeature = (typeof SWITCH_FEATURES)[number];
export const SWITCH_LABEL: Record<SwitchFeature, string> = { bank: "Through", category: "Category", split: "Split (person)", debt: "Debt (person)", shopping: "Shopping Portals", credit: "Credit History", foodNotes: "Food Entry notes" };

/** Switches that move through the other options of a list you can arrange. Credit History and Food Entry notes simply move to the next one. */
export const SWITCH_HAS_LIST: Record<SwitchFeature, boolean> = { bank: true, category: true, split: true, debt: true, shopping: true, credit: false, foodNotes: false };

const switchFeatureSchema = z.object({
  /** Whether the switch icon is shown beside it. */
  enabled: z.boolean(),
  /** SEQUENTIAL: the list in its own order. CUSTOM: only the options in `order`, in that order. */
  mode: z.enum(["SEQUENTIAL", "CUSTOM"]),
  /** For CUSTOM: ids of the options, in the order the switch moves through them. */
  order: z.array(z.string().max(60)).max(200),
  /** The option the first press lands on when nothing is chosen yet; null means the first one. */
  startId: z.string().max(60).nullable(),
});
export type SwitchSettings = z.infer<typeof switchFeatureSchema>;
const DEFAULT_SWITCH = { enabled: true, mode: "SEQUENTIAL" as const, order: [] as string[], startId: null };
// The newer switches have defaults, so settings saved before they existed still read correctly.
export const switchSchema = z.object({
  bank: switchFeatureSchema,
  split: switchFeatureSchema,
  credit: switchFeatureSchema,
  category: switchFeatureSchema.default(DEFAULT_SWITCH),
  debt: switchFeatureSchema.default(DEFAULT_SWITCH),
  shopping: switchFeatureSchema.default(DEFAULT_SWITCH),
  foodNotes: switchFeatureSchema.default(DEFAULT_SWITCH),
});

export const DEBT_COLUMNS = ["splitAmount", "splitPercent", "paid", "remaining", "details"] as const;
export type DebtColumn = (typeof DEBT_COLUMNS)[number];
export const DEBT_COLUMN_LABEL: Record<DebtColumn, string> = {
  splitAmount: "Total Split Amount",
  splitPercent: "Split Percentage",
  paid: "Amount Paid",
  remaining: "Remaining Amount",
  details: "Transaction Details",
};

/** How Debt Management looks, and how a Debt starts in Quick Entry. */
export const debtSchema = z.object({
  columns: z.object({ splitAmount: z.boolean(), splitPercent: z.boolean(), paid: z.boolean(), remaining: z.boolean(), details: z.boolean() }),
  /** The three totals above the table. */
  showTotals: z.boolean(),
  /** Leave out people who owe nothing and have paid nothing ahead. */
  hideSettled: z.boolean(),
  /** People who are not shown in Debt Management or offered for a Debt in Quick Entry. */
  hiddenPersonIds: z.array(uuid).max(500),
  /** The percentage a single person starts with when Debt is ticked. */
  defaultPercent: percent,
});

export const creditsSchema = z.object({
  source: z.enum(CREDIT_SOURCES),
  /** How many rows to show. */
  listSize: z.number().int().min(1).max(50),
  defaultSelection: z.enum(CREDIT_SELECTIONS),
  /** For "custom": how many of the newest rows are selected automatically. */
  customCount: z.number().int().min(1).max(50),
});

/**
 * The date filter each page opens on, until a month or dates are chosen on the page itself. "general" is the page's main Month /
 * Dates filter; "hdfc" is its HDFC statement date filter (on the pages that have one).
 */
export const DATE_PAGES = [
  { id: "dashboard", label: "Dashboard", hdfc: true },
  { id: "creditPortal", label: "Credit Portal", hdfc: false },
  { id: "monthlyDue", label: "Monthly Due", hdfc: true },
  { id: "debt", label: "Debt Management", hdfc: true },
  { id: "shopping", label: "Shopping Records", hdfc: false },
] as const;
export type DatePage = (typeof DATE_PAGES)[number]["id"];
export const GENERAL_DATE_DEFAULTS = ["month", "all", "custom"] as const;
export const HDFC_DATE_DEFAULTS = ["cycle", "all", "custom"] as const;
export type GeneralDateDefault = (typeof GENERAL_DATE_DEFAULTS)[number];
export type HdfcDateDefault = (typeof HDFC_DATE_DEFAULTS)[number];
const isoDate = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, "Choose a date.");
const isoMonth = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Choose a month.");
/** What saved custom dates do as months pass: "always" keeps the very same dates; "monthly" moves them on by a month each month;
 * "current" keeps them until their last day has passed, then moves them on by a month. */
export const DATE_REPEATS = ["always", "monthly", "current"] as const;
export type DateRepeat = (typeof DATE_REPEATS)[number];
/**
 * Custom dates: a From and To chosen in Settings (both empty unless "custom" is chosen), whether they move every month, and the
 * month they were chosen in ("2026-12"), which the moving is counted from.
 */
const pageDates = (general: GeneralDateDefault, hdfc: HdfcDateDefault) =>
  z
    .object({
      general: z.enum(GENERAL_DATE_DEFAULTS).default(general),
      from: isoDate.or(z.literal("")).default(""),
      to: isoDate.or(z.literal("")).default(""),
      repeat: z.enum(DATE_REPEATS).default("always"),
      anchor: isoMonth.or(z.literal("")).default(""),
      hdfc: z.enum(HDFC_DATE_DEFAULTS).default(hdfc),
      hfrom: isoDate.or(z.literal("")).default(""),
      hto: isoDate.or(z.literal("")).default(""),
      hrepeat: z.enum(DATE_REPEATS).default("always"),
      hanchor: isoMonth.or(z.literal("")).default(""),
    })
    .refine((d) => d.general !== "custom" || (d.from !== "" && d.to !== "" && d.from <= d.to), { message: "Choose a From date on or before the To date.", path: ["from"] })
    .refine((d) => d.hdfc !== "custom" || (d.hfrom !== "" && d.hto !== "" && d.hfrom <= d.hto), { message: "Choose an HDFC From date on or before the To date.", path: ["hfrom"] })
    .default({ general, from: "", to: "", repeat: "always", anchor: "", hdfc, hfrom: "", hto: "", hrepeat: "always", hanchor: "" });

/** Saved custom dates as they are at a day ("2026-12-20") or in a month ("2026-12"): the same dates, or moved on. */
export function datesInMonth(from: string, to: string, repeat: DateRepeat, anchor: string, at: string): { from: string; to: string } {
  if (repeat === "monthly" && anchor) return moveRangeByMonths(from, to, monthsBetween(anchor, at.slice(0, 7)));
  if (repeat === "current") {
    const day = at.length === 7 ? `${at}-01` : at;
    // The first month's move whose last day has not passed yet; dates still to come stay as they are.
    for (let months = Math.max(0, monthsBetween(to.slice(0, 7), day.slice(0, 7))); ; months++) {
      const moved = moveRangeByMonths(from, to, months);
      if (moved.to >= day) return moved;
    }
  }
  return { from, to };
}
/** The custom From and To a page opens on today (or in a month), when its default is Custom dates. */
export function customDefault(d: { general: GeneralDateDefault; from: string; to: string; repeat: DateRepeat; anchor: string }, at: string): { from: string; to: string } | undefined {
  return d.general === "custom" && d.from && d.to ? datesInMonth(d.from, d.to, d.repeat, d.anchor, at) : undefined;
}
/** The custom HDFC From and To a page opens on in this month, when its HDFC default is Custom dates. */
export function customHdfcDefault(d: { hdfc: HdfcDateDefault; hfrom: string; hto: string; hrepeat: DateRepeat; hanchor: string }, month: string, today?: string): { from: string; to: string } | undefined {
  return d.hdfc === "custom" && d.hfrom && d.hto ? datesInMonth(d.hfrom, d.hto, d.hrepeat, d.hanchor, today?.startsWith(month) ? today : month) : undefined;
}
export const datesSchema = z.object({
  dashboard: pageDates("month", "cycle"),
  creditPortal: pageDates("month", "cycle"),
  monthlyDue: pageDates("month", "cycle"),
  // Debt Management opens on everything recorded so far, its HDFC statement lines included.
  debt: pageDates("all", "all"),
  shopping: pageDates("month", "cycle"),
});
export type DateDefaults = z.infer<typeof datesSchema>;

/**
 * The ticks of Monthly Due: which parts are counted. Kept in the account, so they stay after a refresh, on other devices and
 * after signing in again, until changed. Lists hold what is unticked, so anything new starts ticked.
 */
const tick = z.boolean().default(true);
export const dueTicksSchema = z.object({
  /** The four parts of My Due. */
  myDue: z.object({ food: tick, hdfc: tick, shopping: tick, expenses: tick }).default({ food: true, hdfc: true, shopping: true, expenses: true }),
  /** What "Balance on <date>" adds to and takes from the Balance Amount (+ Debt Amount − My Monthly Bills − My Due). */
  balance: z.object({ debt: tick, bills: tick, myDue: tick }).default({ debt: true, bills: true, myDue: true }),
  /** My Monthly Bills that are left out, by month and name ("2026-11:electricity"), so a bill stays unticked when the list is saved again. */
  billsOff: z.array(z.string().max(300)).max(1000).default([]),
  /** Recipients left out of the Debt Amount. */
  debtOff: z.array(uuid).max(500).default([]),
  /** Single transactions of a recipient left out of the Debt Amount ("<recipient>:<transaction>"). */
  debtItemsOff: z.array(z.string().max(160)).max(5000).default([]),
  /** HDFC statement lines and shopping purchases left out of My Due. */
  hdfcOff: z.array(z.string().max(100)).max(5000).default([]),
  shoppingOff: z.array(z.string().max(100)).max(5000).default([]),
});
export type DueTicks = z.infer<typeof dueTicksSchema>;

/**
 * The dates chosen inside a box of Monthly Due (My Due, My Monthly Bills, Debt Amount). Kept in the account until changed there;
 * "page" follows the page's own dates. The page's month and HDFC statement date are not kept: they open on the default dates.
 */
const boxDates = z
  .object({ mode: z.enum(["page", "all", "dates"]).default("page"), from: isoDate.or(z.literal("")).default(""), to: isoDate.or(z.literal("")).default("") })
  .refine((d) => d.mode !== "dates" || (d.from !== "" && d.to !== "" && d.from <= d.to), { message: "Choose a From date on or before the To date.", path: ["from"] });
const samePage = { mode: "page" as const, from: "", to: "" };
export const dueBoxesSchema = z.object({ myDue: boxDates.default(samePage), bills: boxDates.default(samePage), debt: boxDates.default(samePage) });
export type DueBoxDates = z.infer<typeof dueBoxesSchema>;

/** The figures of Monthly Due the phone's home-screen widget shows, in the order of the page. */
export const dueWidgetSchema = z
  .object({ myDue: tick, bills: tick, debt: tick, balance: tick, balanceOn: tick })
  .refine((s) => Object.values(s).some(Boolean), "Tick at least one amount for the widget.");
export type DueWidgetSettings = z.infer<typeof dueWidgetSchema>;

/** The phone's Sleep widget: the actions that make sense next (as on the Sleep screen), or always the same chosen ones. */
export const SLEEP_WIDGET_MAX = 6;
export const sleepWidgetSchema = z
  .object({
    buttons: z.enum(["next", "chosen"]).default("next"),
    actionIds: z.array(z.string().min(1).max(40)).max(SLEEP_WIDGET_MAX, `The widget has room for ${SLEEP_WIDGET_MAX} actions.`).default([]),
    /** Asks for a second tap, so a touch by accident records nothing. */
    confirm: tick,
  })
  .refine((s) => s.buttons === "next" || s.actionIds.length > 0, "Tick at least one action for the widget.");
export type SleepWidgetSettings = z.infer<typeof sleepWidgetSchema>;

/** The phone's Balances widget: its accounts in order. None chosen: those of Monthly Due. */
export const balanceWidgetSchema = z.object({ accountIds: z.array(z.string().min(1).max(40)).max(50).default([]) });
/** The phone's My Savings widget: under the total saved, what is left and a line for each goal. */
export const savingsWidgetSchema = z.object({ left: tick, goals: tick, show: z.enum(["saved", "left"]).default("saved") });

export const settingsSchema = z.object({ fields: fieldsSchema, split: splitSchema, credits: creditsSchema, banks: banksSchema, switch: switchSchema, debt: debtSchema, dates: datesSchema, dueTicks: dueTicksSchema, dueBoxes: dueBoxesSchema, dueWidget: dueWidgetSchema, sleepWidget: sleepWidgetSchema, balanceWidget: balanceWidgetSchema, savingsWidget: savingsWidgetSchema, categories: categoriesSchema, grocery: grocerySchema, general: generalSchema, dashboard: dashboardSchema, foodTrack: foodTrackSchema, ...LIFE_SCHEMAS });

export type FieldsSettings = z.infer<typeof fieldsSchema>;
export type SplitSettings = z.infer<typeof splitSchema>;
export type CreditsSettings = z.infer<typeof creditsSchema>;
export type BanksSettings = z.infer<typeof banksSchema>;
export type SwitchAllSettings = z.infer<typeof switchSchema>;
export type DebtSettings = z.infer<typeof debtSchema>;
export type QuickPaySettingsData = z.infer<typeof settingsSchema>;
export type SettingsSection = keyof QuickPaySettingsData;

export const SECTION_SCHEMAS = { fields: fieldsSchema, split: splitSchema, credits: creditsSchema, banks: banksSchema, switch: switchSchema, debt: debtSchema, dates: datesSchema, dueTicks: dueTicksSchema, dueBoxes: dueBoxesSchema, dueWidget: dueWidgetSchema, sleepWidget: sleepWidgetSchema, balanceWidget: balanceWidgetSchema, savingsWidget: savingsWidgetSchema, categories: categoriesSchema, grocery: grocerySchema, general: generalSchema, dashboard: dashboardSchema, foodTrack: foodTrackSchema, ...LIFE_SCHEMAS } as const;
export const SETTINGS_SECTIONS = Object.keys(SECTION_SCHEMAS) as [SettingsSection, ...SettingsSection[]];

export const DEFAULT_SETTINGS: QuickPaySettingsData = {
  fields: { labels: { ...DEFAULT_LABELS }, defaults: { type: "DEBIT", bankId: null, categoryId: null } },
  split: {
    enabledByDefault: false,
    method: "PERCENT",
    defaultPercent: 50,
    percentOptions: [...DEFAULT_PERCENT_OPTIONS],
    defaultPartyId: null,
    defaultFixedPaise: 0,
    hiddenPersonIds: [],
    showPercent: true,
    showAmount: true,
    equalDivide: true,
    order: [],
    presets: [],
    defaultPresetId: null,
    allowManualEdit: true,
  },
  credits: { source: "recent_credits", listSize: 10, defaultSelection: "none", customCount: 1 },
  banks: { hiddenIds: [], hiddenMainIds: [], order: [], switchHiddenIds: [], switchOrder: [] },
  switch: {
    bank: { enabled: true, mode: "SEQUENTIAL", order: [], startId: null },
    split: { enabled: true, mode: "SEQUENTIAL", order: [], startId: null },
    credit: { enabled: true, mode: "SEQUENTIAL", order: [], startId: null },
    category: { enabled: true, mode: "SEQUENTIAL", order: [], startId: null },
    debt: { enabled: true, mode: "SEQUENTIAL", order: [], startId: null },
    shopping: { enabled: true, mode: "SEQUENTIAL", order: [], startId: null },
    foodNotes: { enabled: true, mode: "SEQUENTIAL", order: [], startId: null },
  },
  debt: {
    columns: { splitAmount: true, splitPercent: true, paid: true, remaining: true, details: true },
    showTotals: true,
    hideSettled: false,
    hiddenPersonIds: [],
    defaultPercent: 100,
  },
  dates: datesSchema.parse({}),
  dueTicks: dueTicksSchema.parse({}),
  dueBoxes: dueBoxesSchema.parse({}),
  dueWidget: dueWidgetSchema.parse({}),
  sleepWidget: sleepWidgetSchema.parse({}),
  balanceWidget: balanceWidgetSchema.parse({}),
  savingsWidget: savingsWidgetSchema.parse({}),
  categories: { order: [], actions: [], memory: false },
  grocery: grocerySchema.parse({}),
  general: generalSchema.parse({}),
  dashboard: dashboardSchema.parse({}),
  foodTrack: foodTrackSchema.parse({}),
  ...(Object.fromEntries(Object.entries(LIFE_SCHEMAS).map(([k, schema]) => [k, schema.parse({})])) as { [K in keyof typeof LIFE_SCHEMAS]: z.infer<(typeof LIFE_SCHEMAS)[K]> }),
};

/** Percentages sorted, without repeats. */
export const tidyPercents = (values: readonly number[]) => [...new Set(values.map((v) => Math.round(v * 100) / 100))].sort((a, b) => a - b);

/**
 * Reads saved settings. Each section is checked on its own; one that is missing or no longer valid is replaced by
 * its defaults, so a bad value can never stop Quick Entry from opening.
 */
export function parseSettings(stored: unknown): QuickPaySettingsData {
  const raw = stored && typeof stored === "object" ? (stored as Record<string, unknown>) : {};
  const read = <K extends SettingsSection>(key: K): QuickPaySettingsData[K] => {
    const parsed = SECTION_SCHEMAS[key].safeParse(raw[key]);
    return (parsed.success ? parsed.data : DEFAULT_SETTINGS[key]) as QuickPaySettingsData[K];
  };
  return Object.fromEntries(SETTINGS_SECTIONS.map((k) => [k, read(k)])) as QuickPaySettingsData;
}

/** Which page a set of settings is for. Transaction History (with its edit pop-up and Add Bulk) can differ from Quick Entry. */
export const SETTINGS_SCOPES = ["quick-entry", "gpay"] as const;
export type SettingsScope = (typeof SETTINGS_SCOPES)[number];
