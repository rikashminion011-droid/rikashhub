import { describe, expect, it } from "vitest";
import { categoriesFor, inOrder, switchBanks, visibleBanks } from "@/features/quick-pay/availability";
import { rowCategorySharing } from "@/features/quick-pay/bulk-rows";
import { emptyState, fromEntry, leavesCategoryDebt, matchesPreset, sharesLocked, withCategory, withCategoryAction, withKind, withReason, withShareValue } from "@/features/quick-pay/entry-state";
import type { EntryDetails } from "@/features/quick-pay/types";
import { categoriesSchema, DEFAULT_SETTINGS, parseSettings, splitPresetSchema, type QuickPaySettingsData } from "@/features/quick-pay/settings-model";

const P1 = "11111111-1111-4111-8111-111111111111";
const P2 = "22222222-2222-4222-8222-222222222222";
const FOOD = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OFFICE = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const SHOP = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const AMAZON = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

const preset = { id: "flat", name: "Flatmates", shares: [{ partyId: P1, percent: 30 }, { partyId: P2, percent: 30 }] };
const settings = (over: Partial<QuickPaySettingsData> = {}): QuickPaySettingsData => ({
  ...DEFAULT_SETTINGS,
  split: { ...DEFAULT_SETTINGS.split, presets: [preset] },
  categories: {
    order: [],
    memory: false,
    actions: [
      { categoryId: FOOD, action: "SPLIT", presetId: "flat", partyId: null, platformId: null },
      { categoryId: OFFICE, action: "DEBT", partyId: P1, presetId: null, platformId: null },
      { categoryId: SHOP, action: "SHOPPING", platformId: AMAZON, presetId: null, partyId: null },
    ],
  },
  ...over,
});
const cat = (id: string, name: string) => ({ id, label: name, mainName: name, name, isSub: false });
const options = (s = settings()) => ({
  banks: [],
  categories: [cat(FOOD, "Food"), cat(OFFICE, "Office"), cat(SHOP, "Shopping")],
  creditCategories: [],
  persons: [{ id: P1, name: "Arun" }, { id: P2, name: "Bala" }],
  shoppingPlatforms: [{ id: AMAZON, name: "Amazon" }],
  keywords: [{ keyword: "dinner", categoryId: FOOD }],
  settings: s,
});

describe("category actions", () => {
  it("a Split category fills in its preset's people and percentages", () => {
    const o = options();
    const f = withCategoryAction(withCategory(emptyState(o.settings), FOOD), o);
    expect(f.splitKind).toBe("SPLIT");
    expect(f.shares.map((s) => [s.partyId, s.value])).toEqual([[P1, "30"], [P2, "30"]]);
  });
  it("works the same when a Reason keyword picks the category", () => {
    const o = options();
    const f = withCategoryAction(withReason(emptyState(o.settings), "team dinner", o.keywords), o);
    expect(f.categoryId).toBe(FOOD);
    expect(f.splitKind).toBe("SPLIT");
  });
  it("a Debit To category puts the Debt on its person, a Shopping one sets the portal", () => {
    const o = options();
    expect(withCategoryAction(withCategory(emptyState(o.settings), OFFICE), o)).toMatchObject({ splitKind: "DEBT", shares: [{ partyId: P1 }] });
    expect(withCategoryAction(withCategory(emptyState(o.settings), SHOP), o)).toMatchObject({ shoppingPlatformId: AMAZON, splitKind: null });
  });
  it("takes back what the previous category filled in when the category changes", () => {
    const o = options();
    let f = withCategoryAction(withCategory(emptyState(o.settings), FOOD), o);
    f = withCategoryAction(withCategory(f, OFFICE), o);
    expect(f).toMatchObject({ splitKind: "DEBT", shares: [{ partyId: P1 }] });
    f = withCategoryAction(withCategory(f, null), o);
    expect(f).toMatchObject({ splitKind: null, shares: [] });
  });
  it("never replaces what you set yourself, and keeps your changes when the category changes", () => {
    const o = options();
    // You chose a Debt on Bala before the category.
    const mine = withKind(emptyState(o.settings), "DEBT", o.settings, P2);
    expect(withCategoryAction(withCategory(mine, FOOD), o)).toMatchObject({ splitKind: "DEBT", shares: [{ partyId: P2 }] });
    // You changed a share the category filled in: changing the category keeps it.
    let f = withCategoryAction(withCategory(emptyState(o.settings), FOOD), o);
    f = withShareValue(f, P1, "PERCENT", "40");
    f = withCategoryAction(withCategory(f, null), o);
    expect(f.splitKind).toBe("SPLIT");
    expect(f.shares[0]?.value).toBe("40");
  });
  it("Do nothing (no action) on a non-Office category leaves the form alone; Office still works with nothing set", () => {
    const o = options(settings({ categories: { order: [], actions: [], memory: false } }));
    expect(withCategoryAction(withCategory(emptyState(o.settings), FOOD), o).splitKind).toBeNull();
    const office = { ...o, persons: [...o.persons, { id: "office-person", name: "Office" }] };
    expect(withCategoryAction(withCategory(emptyState(o.settings), OFFICE), office)).toMatchObject({ splitKind: "DEBT", shares: [{ partyId: "office-person" }] });
  });
  it("a Debt or Shopping action is for a Debit only", () => {
    const o = options();
    const credit = { ...emptyState(o.settings), type: "CREDIT" as const };
    expect(withCategoryAction(withCategory(credit, OFFICE), o).splitKind).toBeNull();
    expect(withCategoryAction(withCategory(credit, SHOP), o).shoppingPlatformId).toBeNull();
  });
});

describe("the Debt to Office stops when the category is no longer Office", () => {
  const OFFICE_P = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
  // No action set for any category: the older rule, Office puts the Debt on the person called Office.
  const plain = () => {
    const o = options(settings({ categories: { order: [], actions: [], memory: false } }));
    return { ...o, persons: [...o.persons, { id: OFFICE_P, name: "Office" }] };
  };
  const change = (f: ReturnType<typeof emptyState>, to: string | null, o: ReturnType<typeof plain>) => withCategoryAction(withCategory(f, to), o, f.categoryId);

  it("Quick Entry: Office puts the Debt on Office, another category takes it away", () => {
    const o = plain();
    let f = change(emptyState(o.settings), OFFICE, o);
    expect(f).toMatchObject({ splitKind: "DEBT", shares: [{ partyId: OFFICE_P }] });
    f = change(f, FOOD, o);
    expect(f).toMatchObject({ splitKind: null, shares: [] });
    f = change(change(f, OFFICE, o), null, o);
    expect(f).toMatchObject({ splitKind: null, shares: [] });
  });

  it("also when the Debt's share was changed, and when a Reason keyword changes the category", () => {
    const o = plain();
    let f = withShareValue(change(emptyState(o.settings), OFFICE, o), OFFICE_P, "PERCENT", "40");
    expect(change(f, FOOD, o).splitKind).toBeNull();
    f = { ...change(emptyState(o.settings), OFFICE, o), categoryManual: false, categoryAuto: true };
    f = withCategoryAction(withReason(f, "team dinner", o.keywords), o, f.categoryId);
    expect(f).toMatchObject({ categoryId: FOOD, splitKind: null, shares: [] });
  });

  it("an entry opened to edit (Transaction History) loses its Debt to Office when its category changes", () => {
    const o = plain();
    const entry: EntryDetails = {
      id: "e1", type: "DEBIT", amountPaise: 50000, reason: "cab", accountId: "acc", categoryId: OFFICE, occurredAt: "2026-12-01T10:00:00.000Z",
      splitKind: "DEBT", shares: [{ partyId: OFFICE_P, name: "Office", percent: 100, sharePaise: 50000 }], creditIds: [], shoppingPlatformId: null, creditedById: null,
    };
    const f = fromEntry(entry, o.settings);
    expect(change(f, FOOD, o)).toMatchObject({ categoryId: FOOD, splitKind: null, shares: [] });
    // A Debt you put on someone else is yours and stays.
    const bala = { ...f, shares: [{ ...f.shares[0], partyId: P2 }] };
    expect(change(bala, FOOD, o)).toMatchObject({ splitKind: "DEBT", shares: [{ partyId: P2 }] });
  });

  it("a Debit To action set in Settings works the same way", () => {
    const o = options();
    let f = change(emptyState(o.settings), OFFICE, o);
    f = withShareValue(f, P1, "PERCENT", "60");
    expect(change(f, null, o)).toMatchObject({ splitKind: null, shares: [] });
  });

  it("only the category's own Debt stops: a Split, or the same person on the new category, stays", () => {
    const o = plain();
    expect(leavesCategoryDebt({ splitKind: "SPLIT", shares: [{ partyId: OFFICE_P }] }, OFFICE, FOOD, o)).toBe(false);
    expect(leavesCategoryDebt({ splitKind: "DEBT", shares: [{ partyId: OFFICE_P }, { partyId: P1 }] }, OFFICE, FOOD, o)).toBe(false);
    expect(leavesCategoryDebt({ splitKind: "DEBT", shares: [{ partyId: OFFICE_P }] }, OFFICE, OFFICE, o)).toBe(false);
    const sub = { ...o, categories: [...o.categories, { id: "sub", label: "Office → Cab", mainName: "Office", name: "Cab", isSub: true }] };
    expect(leavesCategoryDebt({ splitKind: "DEBT", shares: [{ partyId: OFFICE_P }] }, OFFICE, "sub", sub)).toBe(false);
    expect(leavesCategoryDebt({ splitKind: "DEBT", shares: [{ partyId: OFFICE_P }] }, OFFICE, FOOD, o)).toBe(true);
  });

  it("Add Bulk and the Transaction History table: the row's Debt to Office comes and goes with the category", () => {
    const o = plain();
    const row = { debit: "500", credit: "", shares: [] as { partyId: string; method: "PERCENT"; value: string }[], splitKind: null };
    const office = rowCategorySharing(row, null, OFFICE, o);
    expect(office).toMatchObject({ splitKind: "DEBT", shares: [{ partyId: OFFICE_P }] });
    const onOffice = { ...row, ...office, shares: [...(office.shares ?? [])] };
    expect(rowCategorySharing(onOffice, OFFICE, FOOD, o)).toEqual({ splitKind: null, shares: [] });
    expect(rowCategorySharing(onOffice, OFFICE, null, o)).toEqual({ splitKind: null, shares: [] });
    // Moving straight to a category with its own Split puts that on instead.
    const withPreset = { ...o, settings: settings({ categories: { order: [], memory: false, actions: [{ categoryId: FOOD, action: "SPLIT", presetId: "flat", partyId: null, platformId: null }] } }) };
    expect(rowCategorySharing(onOffice, OFFICE, FOOD, withPreset)).toMatchObject({ splitKind: "SPLIT", shares: [{ partyId: P1 }, { partyId: P2 }] });
    // A Debt you chose for someone else stays, and a Credit row never gets a Debt.
    expect(rowCategorySharing({ ...row, splitKind: "DEBT", shares: [{ partyId: P2, method: "PERCENT", value: "100" }] }, OFFICE, FOOD, o)).toEqual({});
    expect(rowCategorySharing({ ...row, debit: "", credit: "500" }, null, OFFICE, o)).toEqual({});
  });
});

describe("split presets", () => {
  it("refuses a person twice or more than 100% in all", () => {
    expect(splitPresetSchema.safeParse({ ...preset, shares: [{ partyId: P1, percent: 30 }, { partyId: P1, percent: 30 }] }).success).toBe(false);
    expect(splitPresetSchema.safeParse({ ...preset, shares: [{ partyId: P1, percent: 60 }, { partyId: P2, percent: 50 }] }).success).toBe(false);
    expect(splitPresetSchema.safeParse(preset).success).toBe(true);
  });
  it("the default preset fills a ticked Split", () => {
    const s = settings({ split: { ...DEFAULT_SETTINGS.split, presets: [preset], defaultPresetId: "flat", enabledByDefault: true } });
    expect(emptyState(s).shares.map((x) => x.partyId)).toEqual([P1, P2]);
    expect(withKind(emptyState(settings()), "SPLIT", s, s.split.defaultPartyId).shares.map((x) => x.partyId)).toEqual([P1, P2]);
  });
  it("locks a preset's shares only when manual changes are turned off", () => {
    const o = options();
    const f = withCategoryAction(withCategory(emptyState(o.settings), FOOD), o);
    expect(matchesPreset(f.shares, o.settings)).toBe(true);
    expect(sharesLocked(f, o.settings)).toBe(false);
    expect(sharesLocked(f, { split: { ...o.settings.split, allowManualEdit: false } })).toBe(true);
  });
  it("a category action needs its preset, person or portal", () => {
    expect(categoriesSchema.safeParse({ actions: [{ categoryId: FOOD, action: "SPLIT" }] }).success).toBe(false);
    expect(categoriesSchema.safeParse({ actions: [{ categoryId: FOOD, action: "SPLIT", presetId: "flat" }] }).success).toBe(true);
  });
  it("older saved settings still read", () => {
    const s = parseSettings({ split: { ...DEFAULT_SETTINGS.split, order: undefined, presets: undefined }, banks: { hiddenIds: [] } });
    expect(s.split.presets).toEqual([]);
    expect(s.split.allowManualEdit).toBe(true);
    expect(s.banks.switchOrder).toEqual([]);
    expect(s.categories.actions).toEqual([]);
  });
});

describe("order and payment methods", () => {
  it("puts listed ids first, then the rest in their own order", () => {
    expect(inOrder([{ id: "a" }, { id: "b" }, { id: "c" }], ["c", "gone", "a"]).map((x) => x.id)).toEqual(["c", "a", "b"]);
  });
  it("orders categories as chosen", () => {
    const o = options(settings({ categories: { order: [SHOP, FOOD], actions: [], memory: false } }));
    expect(categoriesFor(o).map((c) => c.name)).toEqual(["Shopping", "Food", "Office"]);
  });
  it("keeps the dropdown and the Quick Switch apart", () => {
    const banks = ["canara", "hdfc", "idfc", "dbs"].map((n) => ({ id: n, label: `GPay → ${n}`, mainName: "GPay", name: n }));
    const s = settings({ banks: { hiddenIds: ["dbs"], hiddenMainIds: [], order: ["idfc"], switchHiddenIds: ["hdfc"], switchOrder: ["dbs", "canara"] } });
    expect(visibleBanks({ banks, settings: s }).map((b) => b.id)).toEqual(["idfc", "canara", "hdfc"]);
    expect(switchBanks({ banks, settings: s }).map((b) => b.id)).toEqual(["dbs", "canara", "idfc"]);
  });
  it("hides a whole folder separately from its accounts", () => {
    const banks = [
      { id: "canara", label: "Debit → Canara", mainName: "Debit", mainId: "debit", name: "Canara" },
      { id: "sbi", label: "Debit → SBI", mainName: "Debit", mainId: "debit", name: "SBI" },
      { id: "cash", label: "Cash", mainName: "Cash", mainId: "cash", name: "Cash" },
    ];
    const s = settings({ banks: { ...DEFAULT_SETTINGS.banks, hiddenMainIds: ["debit"] } });
    expect(visibleBanks({ banks, settings: s }).map((b) => b.id)).toEqual(["cash"]);
    expect(switchBanks({ banks, settings: s }).map((b) => b.id)).toEqual(["cash"]);
    // An account already on an entry is still shown.
    expect(visibleBanks({ banks, settings: s }, ["sbi"]).map((b) => b.id)).toEqual(["sbi", "cash"]);
  });
});
