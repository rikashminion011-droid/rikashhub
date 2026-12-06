import { describe, expect, it } from "vitest";
import { addMonthsClamped, endOfMonth, shiftMonth, shiftRange } from "@/lib/date-range";

describe("shiftRange", () => {
  it("moves a whole month by one month, with the right last day", () => {
    expect(shiftRange("2026-11-01", "2026-11-30", 1)).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(shiftRange("2026-03-01", "2026-03-31", -1)).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(shiftRange("2028-03-01", "2028-03-31", -1)).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(shiftRange("2026-12-01", "2026-12-31", 1)).toEqual({ from: "2027-01-01", to: "2027-01-31" });
  });

  it("moves several whole months by as many months", () => {
    expect(shiftRange("2026-10-01", "2026-12-31", 1)).toEqual({ from: "2027-01-01", to: "2027-03-31" });
  });

  it("moves the HDFC 15th to 15th cycle by one cycle", () => {
    expect(shiftRange("2026-10-15", "2026-11-15", 1)).toEqual({ from: "2026-11-15", to: "2026-12-15" });
    expect(shiftRange("2026-01-15", "2026-02-15", -1)).toEqual({ from: "2025-12-15", to: "2026-01-15" });
  });

  it("moves a 16th to 15th cycle and keeps its days", () => {
    expect(shiftRange("2026-10-16", "2026-11-15", 1)).toEqual({ from: "2026-11-16", to: "2026-12-15" });
    expect(shiftRange("2026-01-16", "2026-02-15", -1)).toEqual({ from: "2025-12-16", to: "2026-01-15" });
  });

  it("clamps a cycle day that does not exist in a month", () => {
    expect(shiftRange("2025-12-31", "2026-01-31", 1)).toEqual({ from: "2026-01-31", to: "2026-02-28" });
  });

  it("moves any other range by its own length", () => {
    expect(shiftRange("2026-11-03", "2026-11-09", 1)).toEqual({ from: "2026-11-10", to: "2026-11-16" });
    expect(shiftRange("2026-03-01", "2026-03-01", -1)).toEqual({ from: "2026-02-28", to: "2026-02-28" });
  });
});

describe("month helpers", () => {
  it("adds months and clamps the day", () => {
    expect(addMonthsClamped("2026-01-31", 1)).toBe("2026-02-28");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(endOfMonth("2028-02-10")).toBe("2028-02-29");
  });
});
