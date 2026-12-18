import { describe, expect, it } from "vitest";
import { statementLabel, statementMonthOf, statementMonthOfCycle, statementMonthOfFile } from "@/features/credit-portal/model";

describe("which statement a file is", () => {
  it("uses the billing period, then the statement date, then the lines", () => {
    expect(statementMonthOfFile({ period: { from: "2026-11-16", to: "2026-12-15" }, statementDate: "2026-12-15" }, [])).toBe("2026-11");
    expect(statementMonthOfFile({ period: null, statementDate: "2027-01-15" }, [])).toBe("2026-12");
    expect(statementMonthOfFile(null, ["2026-12-15", "2026-12-20", "2027-01-15", "2027-01-16"])).toBe("2026-12");
    expect(statementMonthOfFile(null, [])).toBeNull();
  });
  it("ends a cycle on the 15th", () => {
    expect(["2026-12-15", "2026-12-16", "2027-01-01"].map(statementMonthOf)).toEqual(["2026-11", "2026-12", "2026-12"]);
  });
  it("names it and recognises a cycle", () => {
    expect(statementLabel("2026-11", "2026")).toBe("Nov Transactions (15 Nov to 15 Dec)");
    expect(statementLabel("2025-12", "2026")).toBe("Dec 2025 Transactions (15 Dec to 15 Jan)");
    expect(statementMonthOfCycle({ from: "2026-12-15", to: "2027-01-15" })).toBe("2026-12");
    expect(statementMonthOfCycle({ from: "2026-11-15", to: "2027-01-15" })).toBeNull();
    expect(statementMonthOfCycle({ from: null, to: null })).toBeNull();
  });
});
