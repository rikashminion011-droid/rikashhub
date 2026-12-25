import { describe, expect, it } from "vitest";
import { DEFAULT_PRIMARY, DEFAULT_SURFACE, contrast, hasDarkSurface, luminance, nightPrimary, themeColors, themeCss } from "@/features/general/model";

// Every mix of 0, 64, 128, 192 and 255 for red, green and blue: 125 colours, so 15,625 pairs.
const steps = ["00", "40", "80", "c0", "ff"];
const all = steps.flatMap((r) => steps.flatMap((g) => steps.map((b) => `#${r}${g}${b}`)));

describe("theme colours", () => {
  it("keeps words readable for any two colours", () => {
    const bad: string[] = [];
    for (const primary of all)
      for (const surface of all) {
        const c = themeColors({ primary, surface });
        const need = (name: string, value: number, least: number) => value < least && bad.push(`${primary} on ${surface}: ${name} ${value.toFixed(2)}`);
        for (const fill of [surface, c.muted, c.accent, c.header]) {
          need("words", contrast(c.ink, fill), 4);
          need("small words", contrast(c.mutedInk, fill), 4);
          need("main colour words", contrast(c.primaryInk, fill), 4);
        }
        need("button words", contrast(c.onPrimary, c.primary), 4.3);
        need("button", contrast(c.primary, surface), 1.5);
        need("border", contrast(c.border, surface), 1.3);
        for (const [name, color] of Object.entries(c.fixed)) if (surface !== DEFAULT_SURFACE) need(name, contrast(color, surface), 4.4);
      }
    expect(bad.slice(0, 10)).toEqual([]);
  });

  it("keeps a clear main colour as chosen", () => {
    expect(themeColors({ primary: "#2563eb", surface: "#ffffff" }).primary).toBe("#2563eb");
    expect(themeCss({ primary: DEFAULT_PRIMARY, surface: DEFAULT_SURFACE, mode: "light" })).toBe("");
  });

  it("uses light words on a dark background only", () => {
    expect(hasDarkSurface({ primary: "#facc15", surface: "#1e293b" })).toBe(true);
    expect(hasDarkSurface({ primary: "#7c3aed", surface: "#fef9c3" })).toBe(false);
  });

  it("lightens any colour enough for night mode", () => {
    for (const color of all) expect(luminance(nightPrimary(color))).toBeGreaterThanOrEqual(0.32);
  });
});
