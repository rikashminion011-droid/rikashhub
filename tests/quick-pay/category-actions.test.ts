import { describe, expect, it } from "vitest";
import { categoriesFor, inOrder, switchBanks, visibleBanks } from "@/features/quick-pay/availability";
import { emptyState, matchesPreset, sharesLocked, withCategory, withCategoryAction, withKind, withReason, withShareValue } from "@/features/quick-pay/entry-state";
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
    const o = options(settings({ categories: { order: [], actions: [] } }));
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
    const o = options(settings({ categories: { order: [SHOP, FOOD], actions: [] } }));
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
