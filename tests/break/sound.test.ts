import { describe, expect, it } from "vitest";
import { drowned } from "@/features/break/sound";

describe("game sounds at the same moment", () => {
  it("lets the one that says more be heard", () => {
    const won = { rank: 3, at: 1000 };
    expect(drowned(1, won, 1100)).toBe(true);
    expect(drowned(1, won, 1200)).toBe(false);
    expect(drowned(3, { rank: 1, at: 1000 }, 1000)).toBe(false);
  });
  it("plays one kind once when it is asked for twice", () => {
    expect(drowned(1, { rank: 1, at: 1000 }, 1010)).toBe(true);
    expect(drowned(1, { rank: 1, at: 1000 }, 1060)).toBe(false);
  });
});
