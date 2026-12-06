import { describe, expect, it } from "vitest";
import { validateFoodBulkRow } from "@/features/food/bulk";
import { billKey, tickedFigures } from "@/features/monthly-due/model";
import { datesSchema, dueTicksSchema, parseSettings } from "@/features/quick-pay/settings-model";
import { carryPeriod, hdfcFromParams, periodFromParams } from "@/lib/period-params";

const today = "2026-12-06";

describe("periodFromParams with a saved default", () => {
  it("opens on the current month by default", () => {
    expect(periodFromParams({}, today)).toMatchObject({ from: "2026-12-01", to: "2026-12-31", all: false, custom: false });
  });
  it("opens on All time when that is the page's default", () => {
    expect(periodFromParams({}, today, true)).toMatchObject({ from: "2000-01-01", to: "2026-12-31", all: true });
  });
  it("lets a chosen month or dates win over an All time default", () => {
    expect(periodFromParams({ month: "2026-11" }, today, true)).toMatchObject({ from: "2026-11-01", all: false });
    expect(periodFromParams({ from: "2026-10-05", to: "2026-10-09" }, today, true)).toMatchObject({ custom: true, all: false });
  });
  it("reads ?all=1 on any page", () => {
    expect(periodFromParams({ all: "1" }, today).all).toBe(true);
  });
  it("carries All time to another page", () => {
    expect(carryPeriod(periodFromParams({}, today, true)).toString()).toBe("all=1");
  });
});

describe("hdfcFromParams with a saved default", () => {
  it("opens on the billing cycle, or All time when that is the default", () => {
    expect(hdfcFromParams({}, today)).toMatchObject({ from: "2026-11-15", to: "2026-12-15", all: false });
    expect(hdfcFromParams({}, today, true).all).toBe(true);
  });
  it("lets the billing cycle be chosen over an All time default", () => {
    expect(hdfcFromParams({ hcycle: "1" }, today, true)).toMatchObject({ from: "2026-11-15", all: false });
  });
});

describe("saved settings", () => {
  it("Debt Management opens on All time, its HDFC date too; the other pages on the current period", () => {
    const dates = datesSchema.parse({});
    expect(dates.debt).toMatchObject({ general: "all", hdfc: "all" });
    expect(dates.monthlyDue).toMatchObject({ general: "month", hdfc: "cycle" });
  });
  it("older saved settings without dates or ticks still read", () => {
    const s = parseSettings({});
    expect(s.dates.debt.general).toBe("all");
    expect(s.dueTicks.myDue.food).toBe(true);
  });
});

describe("tickedFigures", () => {
  const o = {
    food: { totalPaise: 1000 },
    hdfc: { totalPaise: 2000 },
    shopping: { totalPaise: 3000 },
    expenses: { totalPaise: 4000 },
    bills: { rows: [{ month: "2026-12", name: "Rent", amountPaise: 50000 }, { month: "2026-12", name: "Wifi", amountPaise: 700 }] },
    debt: { people: [{ partyId: "11111111-1111-4111-8111-111111111111", remainingPaise: 80000 }, { partyId: "22222222-2222-4222-8222-222222222222", remainingPaise: 20000 }] },
    debtAmountPaise: 100000,
    updateBalance: { totalPaise: 5000 },
  };
  it("counts everything when all is ticked", () => {
    const f = tickedFigures(o, dueTicksSchema.parse({}));
    expect(f).toEqual({ myDuePaise: 10000, billsPaise: 50700, debtPaise: 100000, myBalancePaise: 100000 - 50700 - 10000, newBalancePaise: 5000 + 100000 - 50700 - 10000 });
  });
  it("leaves out unticked bills, recipients and balance terms", () => {
    const t = dueTicksSchema.parse({ billsOff: [billKey({ month: "2026-12", name: " wifi " })], debtOff: ["22222222-2222-4222-8222-222222222222"], balance: { bills: false } });
    const f = tickedFigures(o, t);
    expect(f.billsPaise).toBe(50000);
    expect(f.debtPaise).toBe(80000);
    expect(f.myBalancePaise).toBe(80000 - 10000);
  });
});

describe("Add Bulk amounts", () => {
  const row = { key: "k", date: "2026-12-01", time: "13:00", meal: "LUNCH", notes: "Rice" };
  const now = new Date("2026-12-06T10:00:00Z");
  it("uses a typed amount", () => {
    const r = validateFoodBulkRow({ ...row, amount: "75.50" }, now);
    expect(r.ok && r.value.amountPaise).toBe(7550);
  });
  it("works the price out when the amount is empty", () => {
    const r = validateFoodBulkRow({ ...row, amount: "" }, now);
    expect(r.ok && r.value.amountPaise).toBeUndefined();
  });
  it("refuses an amount that is not a plain amount", () => {
    const r = validateFoodBulkRow({ ...row, amount: "abc" }, now);
    expect(r.ok).toBe(false);
  });
});

describe("custom default dates", () => {
  const range = { from: "2026-10-16", to: "2026-11-15" };
  it("opens on the saved From and To when nothing is chosen", () => {
    expect(periodFromParams({}, today, false, range)).toMatchObject({ ...range, custom: true });
    expect(hdfcFromParams({}, today, false, range)).toMatchObject({ ...range, custom: true });
  });
  it("lets a chosen month, All time or the billing cycle win", () => {
    expect(periodFromParams({ month: "2026-12" }, today, false, range)).toMatchObject({ from: "2026-12-01", custom: false });
    expect(periodFromParams({ all: "1" }, today, false, range).all).toBe(true);
    expect(hdfcFromParams({ hcycle: "1" }, today, false, range)).toMatchObject({ from: "2026-11-15", custom: false });
  });
  it("refuses Custom dates without both dates", () => {
    expect(datesSchema.safeParse({ debt: { general: "custom", from: "2026-10-01", to: "" } }).success).toBe(false);
    expect(datesSchema.safeParse({ debt: { general: "custom", from: "2026-10-01", to: "2026-10-31" } }).success).toBe(true);
  });
});
