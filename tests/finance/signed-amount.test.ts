import { describe, expect, it } from "vitest";
import { parseSignedAmountInput } from "@/lib/finance";

describe("parseSignedAmountInput", () => {
  it("reads plus and minus amounts", () => {
    expect(["500", "-500", "₹ -1,250.50", "-₹99", "−40.5", "0", "-0"].map(parseSignedAmountInput)).toEqual([50000, -50000, -125050, -9900, -4050, 0, 0]);
  });
  it("refuses what is not an amount", () => {
    expect(["", "-", "--5", "5-", "1-2", "-1.234"].map(parseSignedAmountInput)).toEqual([null, null, null, null, null, null]);
  });
});
