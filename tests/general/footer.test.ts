import { describe, expect, it } from "vitest";
import { footerGroups, generalSchema } from "@/features/general/model";

describe("the phone footer", () => {
  it("shows five pages at a time unless chosen otherwise, from 3 to 6", () => {
    expect(generalSchema.parse({}).footerPerPage).toBe(5);
    expect(generalSchema.parse({ footerPerPage: 4 }).footerPerPage).toBe(4);
    expect(generalSchema.safeParse({ footerPerPage: 2 }).success).toBe(false);
    expect(generalSchema.safeParse({ footerPerPage: 7 }).success).toBe(false);
  });
  it("groups the pages in order, with only the real ones in the last group", () => {
    expect(footerGroups(["a", "b", "c", "d"], 5)).toEqual([["a", "b", "c", "d"]]);
    expect(footerGroups(["a", "b", "c", "d", "e"], 3)).toEqual([["a", "b", "c"], ["d", "e"]]);
    expect(footerGroups([], 4)).toEqual([]);
  });
});
