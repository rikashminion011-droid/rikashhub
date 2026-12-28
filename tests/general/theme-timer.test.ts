import { describe, expect, it } from "vitest";
import { choiceFromCookies, formatClock, generalSchema, modeNow, timerCookieValue, type ThemeChoice } from "@/features/general/model";

/** An instant from the clock in India on 27 Dec 2026 (or another day of that month). */
const ist = (time: string, day = 27) => new Date(`2026-12-${day}T${time}+05:30`);
const timed = (nightFrom: string, dayFrom: string, pick?: { mode: "light" | "dark"; at: Date }): ThemeChoice => ({ mode: pick?.mode ?? "light", modeAt: pick?.at.getTime() ?? 0, timer: { on: true, nightFrom, dayFrom } });

describe("night and day mode timer", () => {
  it("switches at the chosen times, across midnight", () => {
    const t = timed("19:00", "06:00");
    expect(modeNow(t, ist("18:59:59"))).toBe("light");
    expect(modeNow(t, ist("19:00:00"))).toBe("dark");
    expect(modeNow(t, ist("00:00:00"))).toBe("dark");
    expect(modeNow(t, ist("05:59:59"))).toBe("dark");
    expect(modeNow(t, ist("06:00:00"))).toBe("light");
  });

  it("also works for a night inside one day", () => {
    const t = timed("01:00", "05:30");
    expect(modeNow(t, ist("00:59:00"))).toBe("light");
    expect(modeNow(t, ist("03:00:00"))).toBe("dark");
    expect(modeNow(t, ist("05:30:00"))).toBe("light");
  });

  it("keeps a moon button pick until the next switch only", () => {
    const evening = timed("19:00", "06:00", { mode: "light", at: ist("21:00:00") });
    expect(modeNow(evening, ist("23:00:00"))).toBe("light");
    expect(modeNow(evening, ist("05:59:00", 28))).toBe("light");
    expect(modeNow(evening, ist("06:00:00", 28))).toBe("light");
    expect(modeNow(evening, ist("19:00:00", 28))).toBe("dark");
    const noon = timed("19:00", "06:00", { mode: "dark", at: ist("12:00:00") });
    expect(modeNow(noon, ist("13:00:00"))).toBe("dark");
    expect(modeNow(noon, ist("06:00:00", 28))).toBe("light");
  });

  it("follows the chosen mode when the timer is off", () => {
    const off = { ...timed("19:00", "06:00", { mode: "light", at: ist("12:00:00") }), timer: { on: false, nightFrom: "19:00", dayFrom: "06:00" } };
    expect(modeNow(off, ist("23:00:00"))).toBe("light");
    expect(timerCookieValue(off)).toBe("");
  });

  it("reads back what it kept in the cookies, and ignores anything else", () => {
    const t = timed("20:15", "07:45", { mode: "dark", at: ist("12:00:00") });
    expect(choiceFromCookies("dark", timerCookieValue(t))).toEqual(t);
    expect(choiceFromCookies("dark", undefined)).toMatchObject({ mode: "dark", timer: { on: false } });
    expect(choiceFromCookies("dark", "25:00_06:00_0").timer.on).toBe(false);
  });

  it("reads settings saved before the timer existed", () => {
    const old = generalSchema.parse({ theme: { primary: "#2563eb", surface: "#ffffff", mode: "dark" } });
    expect(old.theme).toMatchObject({ primary: "#2563eb", mode: "dark", modeAt: 0, timer: { on: false } });
    expect(generalSchema.safeParse({ theme: { timer: { on: true, nightFrom: "06:00", dayFrom: "06:00" } } }).success).toBe(false);
  });

  it("writes a time the chosen way", () => {
    expect(formatClock("19:00", "12")).toBe("07:00 PM");
    expect(formatClock("06:05", "24")).toBe("06:05");
  });
});
