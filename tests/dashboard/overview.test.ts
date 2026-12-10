import { describe, expect, it } from "vitest";
import { MAX_SHARES, buildOverview, type OverviewRow } from "@/features/dashboard/overview";

let n = 0;
const row = (day: string, type: "EXPENSE" | "INCOME", rupees: number, category: string | null = null, bank: string | null = "GPay · Canara"): OverviewRow => ({
  id: `r${++n}`,
  type,
  paise: rupees * 100,
  day,
  categoryId: category ? `c-${category}` : null,
  category,
  bank,
  title: category ?? "Payment",
});

describe("buildOverview", () => {
  const rows = [
    // November (the period before December 1–9 is November 22–30)
    row("2026-11-25", "EXPENSE", 400, "Food"),
    row("2026-11-26", "INCOME", 1000),
    // December 1–9
    row("2026-12-01", "INCOME", 5000),
    row("2026-12-02", "EXPENSE", 600, "Food"),
    row("2026-12-07", "EXPENSE", 1400, "Shopping", "HDFC"),
    row("2026-12-07", "EXPENSE", 1000, null),
  ];
  const o = buildOverview(rows, { from: "2026-12-01", to: "2026-12-09" }, "2026-12-09");

  it("adds up the period and compares it with the same length just before", () => {
    expect(o).toMatchObject({ inPaise: 500_000, outPaise: 300_000, netPaise: 200_000, savedRate: 40, count: 4, days: 9 });
    expect(o.averageOutPerDayPaise).toBe(Math.round(300_000 / 9));
    expect(o.previous).toEqual({ from: "2026-11-22", to: "2026-11-30", inPaise: 100_000, outPaise: 40_000 });
    expect(o.biggestDay).toEqual({ day: "2026-12-07", paise: 240_000 });
  });
  it("ranks categories and banks with their share and the amount before", () => {
    expect(o.categories.map((c) => [c.label, c.paise, c.share, c.previousPaise])).toEqual([
      ["Shopping", 140_000, 46.7, 0],
      ["No category", 100_000, 33.3, 0],
      ["Food", 60_000, 20, 40_000],
    ]);
    expect(o.categories[0]!.href).toContain("cats=c-Shopping");
    expect(o.categories[1]!.href).toBeUndefined();
    expect(o.banks.map((b) => b.label)).toEqual(["GPay · Canara", "HDFC"]);
  });
  it("gives six months, the weekdays and the biggest expenses", () => {
    expect(o.months.map((m) => m.month)).toEqual(["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
    expect(o.months.at(-1)).toEqual({ month: "2026-12", inPaise: 500_000, outPaise: 300_000 });
    expect(o.weekdays.find((w) => w.label === "Mon")!.paise).toBe(240_000); // 7 Dec 2026 is a Monday
    expect(o.top.map((t) => t.paise)).toEqual([140_000, 100_000, 60_000]);
  });
  it("folds many categories into Everything else", () => {
    const many = Array.from({ length: 12 }, (_, i) => row("2026-12-03", "EXPENSE", 100 + i, `Cat${i}`));
    const out = buildOverview(many, { from: "2026-12-01", to: "2026-12-31" }, "2026-12-09");
    expect(out.categories).toHaveLength(MAX_SHARES);
    expect(out.categories.at(-1)!.label).toBe("Everything else (5)");
    expect(out.categories.reduce((s, c) => s + c.paise, 0)).toBe(many.reduce((s, r) => s + r.paise, 0));
    expect(out.days).toBe(9); // a month not over yet counts the days so far
  });
  it("has nothing to compare with for All time", () => {
    const all = buildOverview(rows, { from: "", to: "" }, "2026-12-09");
    expect(all.previous).toBeNull();
    expect(all.from).toBe("2026-11-25");
    expect(all.categories.every((c) => c.previousPaise === null)).toBe(true);
  });
});
