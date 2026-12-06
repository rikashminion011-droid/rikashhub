import { describe, expect, it } from "vitest";
import { defaultLabelId, label, labelListSchema, switchLabelIds } from "@/features/life/labels";
import { SETTINGS_MODULES, SETTINGS_PAGES } from "@/features/quick-pay/settings-tabs";
import { parseSettings } from "@/features/quick-pay/settings-model";

const list = labelListSchema([label("a", "Alpha"), label("b", "Beta"), label("c", "Gamma")]);

describe("lists kept in Settings", () => {
  it("lists saved before defaults and Quick Switch existed still read, with none as default and all in the switch", () => {
    const old = [{ id: "a", name: "Alpha", color: "#7c3aed", enabled: true }, { id: "b", name: "Beta", color: "#7c3aed", enabled: false }];
    const read = list.parse(old);
    expect(read.every((l) => !l.isDefault && l.quickSwitch)).toBe(true);
    expect(defaultLabelId(read)).toBe("");
    expect(switchLabelIds(read)).toEqual(["a"]); // a turned-off one is never switched to
  });

  it("starts new records on the default, unless it is turned off", () => {
    const items = list.parse([label("a", "Alpha"), { ...label("b", "Beta"), isDefault: true }]);
    expect(defaultLabelId(items)).toBe("b");
    expect(defaultLabelId(items.map((l) => ({ ...l, enabled: l.id !== "b" })))).toBe("");
  });

  it("allows one default at most", () => {
    expect(list.safeParse([{ ...label("a", "Alpha"), isDefault: true }, { ...label("b", "Beta"), isDefault: true }]).success).toBe(false);
  });

  it("switches only through the ticked ones, in list order", () => {
    expect(switchLabelIds([label("c", "Gamma"), { ...label("a", "Alpha"), quickSwitch: false }, label("b", "Beta")])).toEqual(["c", "b"]);
  });

  it("keeps every page's saved lists when settings are read again", () => {
    const s = parseSettings({ todo: { categories: [{ id: "x", name: "Errands", color: "#123456", enabled: true, isDefault: true, quickSwitch: false }] } });
    expect(s.todo.categories[0]).toMatchObject({ id: "x", isDefault: true, quickSwitch: false });
  });
});

describe("Settings by module", () => {
  it("puts every page under a module", () => {
    const modules = new Set(SETTINGS_MODULES.map((m) => m.id));
    expect(SETTINGS_PAGES.every((p) => modules.has(p.module))).toBe(true);
    expect(SETTINGS_MODULES.every((m) => SETTINGS_PAGES.some((p) => p.module === m.id))).toBe(true);
  });
});
