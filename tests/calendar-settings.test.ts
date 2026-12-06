import { describe, expect, it } from "vitest";
import { byDate, monthGrid, rangeOf, type CalendarItem } from "@/features/calendar/model";
import { DEFAULT_SETTINGS, parseSettings } from "@/features/quick-pay/settings-model";
import { SETTINGS_INDEX, searchSettings } from "@/features/quick-pay/settings-search";
import { SETTINGS_PAGES } from "@/features/quick-pay/settings-tabs";

describe("calendar", () => {
  it("lays a month out in whole weeks", () => {
    const grid = monthGrid("2026-12", true);
    expect(grid[0]![0]).toBe("2026-11-30");
    expect(grid.at(-1)![6]).toBe("2027-01-03");
    expect(monthGrid("2026-12", false)[0]![0]).toBe("2026-11-29");
    expect(rangeOf("week", "2026-12-06", true)).toEqual({ from: "2026-11-30", to: "2026-12-06" });
  });
  it("orders a day's items: timed first, then by source", () => {
    const item = (id: string, source: CalendarItem["source"], time: string | null): CalendarItem => ({ id, source, date: "2026-12-06", time, title: id, detail: null, done: false, href: "/" });
    const list = byDate([item("a", "bills", null), item("b", "todo", "18:00"), item("c", "reminders", "09:00"), item("d", "reminders", null)], ["reminders", "todo", "bills"]).get("2026-12-06")!;
    expect(list.map((i) => i.id)).toEqual(["c", "b", "d", "a"]);
  });
});

describe("settings", () => {
  it("finds settings by any word, and every hit is a real page", () => {
    expect(searchSettings("snooze").map((h) => h.page)).toEqual(["reminders"]);
    expect(searchSettings("sticky")[0]!.page).toBe("todo");
    expect(searchSettings("")).toEqual([]);
    for (const h of SETTINGS_INDEX) expect(SETTINGS_PAGES.some((p) => p.id === h.page)).toBe(true);
  });
  it("gives every new section its defaults, and keeps the rest when one is broken", () => {
    const s = parseSettings({ todo: { sort: "nonsense" }, habits: { gridDays: 30 } });
    expect(s.todo).toEqual(DEFAULT_SETTINGS.todo);
    expect(s.habits.gridDays).toBe(30);
    expect(s.reminders.snoozeMinutes).toEqual([5, 10, 30, 60]);
    expect(s.calendar.sources).toContain("sleep");
  });
});
