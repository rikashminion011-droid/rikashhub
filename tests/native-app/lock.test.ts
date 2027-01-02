import { afterEach, describe, expect, it, vi } from "vitest";
import { guideAnswer } from "@/features/assistant/server/free/guide";
import { lockOptions } from "@/features/native-app/lock";
import { canLockPhone, savePhoneLock } from "@/features/native-app/phone";
import { searchSettings } from "@/features/quick-pay/settings-search";

describe("App Lock", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("keeps the ticked pages in menu order, and leaves out pages that cannot be opened", () => {
    const got = lockOptions({ whole: false, pages: ["/quick-pay", "/diary", "/gone"], after: 60 }, ["/diary", "/quick-pay", "/debt"]);
    expect(got).toMatchObject({ whole: false, pages: ["/diary", "/quick-pay"], after: 60 });
    // Settings and Transaction History have their own ticks, so locking Quick Entry does not lock them.
    expect(got.free).toEqual(expect.arrayContaining(["/quick-pay/settings", "/quick-pay/transactions", "/debt"]));
    expect(got.free).not.toContain("/diary");
  });

  it("is offered only by an app that has it, and says when the phone refused", async () => {
    expect(canLockPhone()).toBe(false);
    const setLock = vi.fn(async () => ({ saved: false }));
    vi.stubGlobal("window", { Capacitor: { isNativePlatform: () => true, Plugins: { Hub: {} } } });
    expect(canLockPhone()).toBe(false);
    vi.stubGlobal("window", { Capacitor: { isNativePlatform: () => true, Plugins: { Hub: { setLock } } } });
    expect(canLockPhone()).toBe(true);
    const options = { whole: true, pages: [], free: [], after: 0 };
    expect(await savePhoneLock(options)).toBe(false);
    expect(setLock).toHaveBeenCalledWith(options);
  });

  it("is found in Settings search and by the Assistant", () => {
    expect(searchSettings("fingerprint").map((h) => h.page)).toEqual(["lock"]);
    expect(guideAnswer("how do I lock a page with my fingerprint?")).toContain("App Lock");
  });
});
