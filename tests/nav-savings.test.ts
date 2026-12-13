import { describe, expect, it } from "vitest";
import { DEFAULT_LAYOUT, normalizeLayout, setHidden, visibleSections } from "@/features/navigation/model";

const shows = (layout: ReturnType<typeof normalizeLayout>) => visibleSections(layout).some((s) => s.items.some((i) => i.id === "/savings"));

describe("My Savings in the side navigator", () => {
  it("shows again in a layout saved before it, even if it was hidden", () => {
    const old = { ...structuredClone(DEFAULT_LAYOUT), hidden: ["/savings"], version: 2 };
    expect(shows(normalizeLayout(old))).toBe(true);
  });

  it("comes back with its heading when an old layout has no Savings heading", () => {
    const old = { ...structuredClone(DEFAULT_LAYOUT), sections: DEFAULT_LAYOUT.sections.filter((s) => s.id !== "savings").map((s) => ({ ...s, itemIds: [...s.itemIds] })), version: 2 };
    const layout = normalizeLayout(old);
    expect(layout.sections.find((s) => s.id === "savings")?.itemIds).toContain("/savings");
    expect(shows(layout)).toBe(true);
  });

  it("stays hidden once it is hidden again in the new layout", () => {
    expect(shows(normalizeLayout(setHidden(normalizeLayout(DEFAULT_LAYOUT), "/savings", true)))).toBe(false);
  });
});
