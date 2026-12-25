import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import manifest from "@/app/manifest";
import { deviceOf } from "@/features/install-app/install";
import { config } from "@/proxy";

describe("installing My Hub as an app", () => {
  it("has every icon the manifest names", () => {
    const icons = manifest().icons ?? [];
    expect(icons.map((i) => i.purpose)).toContain("maskable");
    for (const icon of icons) expect(existsSync(`public${icon.src}`), icon.src).toBe(true);
  });

  it("lets signed-out visitors load the app files, but still guards pages", () => {
    const guarded = new RegExp(`^${config.matcher[0]}$`);
    for (const path of ["/manifest.webmanifest", "/sw.js", "/offline.html", "/app-icons/icon-192.png"]) expect(guarded.test(path), path).toBe(false);
    for (const path of ["/", "/quick-pay", "/dashboard", "/sw.js/x", "/schedule"]) expect(guarded.test(path), path).toBe(true);
  });

  it("tells an iPad from a Mac", () => {
    expect(deviceOf("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5)).toBe("ios");
    expect(deviceOf("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 0)).toBe("computer");
    expect(deviceOf("Mozilla/5.0 (Linux; Android 15; Pixel 9)", 5)).toBe("android");
    expect(deviceOf("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", 5)).toBe("ios");
  });
});
