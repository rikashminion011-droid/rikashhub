import { describe, expect, it } from "vitest";
import { searchSections } from "@/features/navigation/model";

const sections = [
  { id: "overview", title: "Overview", items: [{ id: "/dashboard", title: "Dashboard" }, { id: "/calendar", title: "My Calendar" }] },
  { id: "money", title: "Money", items: [{ id: "/quick-pay", title: "Quick Entry" }, { id: "/bank-statement", title: "Bank Statement" }] },
  { id: "shopping", title: "Shopping", items: [{ id: "/shopping", title: "Shopping Records" }, { id: "/grocery", title: "Grocery Notes" }] },
];

describe("searchSections", () => {
  it("returns everything for an empty search", () => {
    expect(searchSections(sections, "  ")).toBe(sections);
  });

  it("matches page names case-insensitively and drops empty sections", () => {
    const result = searchSections(sections, "GROC");
    expect(result.map((s) => s.id)).toEqual(["shopping"]);
    expect(result[0].items.map((i) => i.title)).toEqual(["Grocery Notes"]);
  });

  it("needs every word to match", () => {
    expect(searchSections(sections, "bank state").flatMap((s) => s.items.map((i) => i.id))).toEqual(["/bank-statement"]);
    expect(searchSections(sections, "bank calendar")).toEqual([]);
  });

  it("keeps all pages under a heading whose name matches", () => {
    expect(searchSections(sections, "money")[0].items).toHaveLength(2);
  });

  it("returns nothing when nothing matches", () => {
    expect(searchSections(sections, "zzz")).toEqual([]);
  });
});
