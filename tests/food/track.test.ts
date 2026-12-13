import { describe, expect, it } from "vitest";
import { buildGrid, mealRecords } from "@/features/food/grid";
import { DEFAULT_FOOD_TRACK, arrangeDays, canonicalNotes, defaultNilMeals, isHiddenDay } from "@/features/food/track";
import type { FoodEntryRow } from "@/features/food/types";

const row = (id: string, date: string, meal: FoodEntryRow["meal"], notes: string, amountPaise: number) => ({ id, meal, notes, amountPaise, occurredAt: `${date}T03:30:00.000Z` }) as FoodEntryRow;
// 2026-12-07 is a Monday.
const rows = [row("a", "2026-12-07", "LUNCH", "Meals", 5000), row("b", "2026-12-09", "TIFFIN", "Idli", 4000), row("c", "2026-12-10", "DINNER", "Nil", 0)];

describe("monthly food tracking settings", () => {
  it("saves your word for Nil as Nil", () => {
    expect(canonicalNotes("leave", "Leave")).toBe("Nil");
    expect(canonicalNotes("nil", "Leave")).toBe("Nil");
    expect(canonicalNotes("Dosa", "Leave")).toBe("Dosa");
  });

  it("fills empty meals with Nil on default days, never over a recorded meal", () => {
    const s = { ...DEFAULT_FOOD_TRACK, defaultNil: [{ id: "d1", weekday: 1, meals: ["LUNCH", "DINNER"] as ("LUNCH" | "DINNER")[] }] };
    const days = arrangeDays(buildGrid(rows), "2026-12-07", "2026-12-14", s, "2026-12-14");
    const monday = days.find((d) => d.date === "2026-12-07")!;
    expect(monday.cells.LUNCH.map((e) => e.notes)).toEqual(["Meals"]);
    expect(monday.cells.DINNER[0]).toMatchObject({ nil: true, auto: true });
    // The next Monday is added with its Nil meals; nothing after today.
    expect(days.map((d) => d.date)).toEqual(["2026-12-07", "2026-12-09", "2026-12-10", "2026-12-14"]);
    expect(days.reduce((t, d) => t + d.totalPaise, 0)).toBe(9000);
    expect([...defaultNilMeals("2026-12-14", s.defaultNil)]).toEqual(["LUNCH", "DINNER"]);
  });

  it("hides days, but never a day with a paid meal", () => {
    const s = { ...DEFAULT_FOOD_TRACK, hiddenWeekdays: [1, 4], hiddenDates: ["2026-12-09"] };
    const days = arrangeDays(buildGrid(rows), "2026-12-01", "2026-12-31", s, "2026-12-31");
    expect(days.map((d) => d.date)).toEqual(["2026-12-07", "2026-12-09"]);
    expect(isHiddenDay("2026-12-10", s)).toBe(true);
  });

  it("shows every day when asked, newest first when the grid is", () => {
    const s = { ...DEFAULT_FOOD_TRACK, showAllDays: true };
    const days = arrangeDays(buildGrid(rows, "desc"), "2026-12-07", "2026-12-10", s, "2026-12-31");
    expect(days.map((d) => d.date)).toEqual(["2026-12-10", "2026-12-09", "2026-12-08", "2026-12-07"]);
  });

  it("counts default Nil meals and leaves hidden days out of Meal Records", () => {
    const r = mealRecords("2026-12-07", "2026-12-08", rows, { hidden: (d) => d === "2026-12-08", autoNil: (d) => new Set(d === "2026-12-07" ? (["TIFFIN"] as const) : []), today: "2026-12-31" });
    expect(r).toEqual({ expected: 3, recorded: 1, nil: 1, missing: 1 });
  });
});
