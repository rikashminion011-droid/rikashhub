import { describe, expect, it } from "vitest";
import { challengeDates, challengeInputSchema, legacyChallenge, scoreBand, streakScore } from "@/features/habits/challenge";

describe("challenges", () => {
  it("counts Day 1 to Day N, leaving out the chosen weekdays", () => {
    // 2026-12-14 is a Monday; Sundays (0) left out.
    const dates = challengeDates({ days: 7, startDate: "2026-12-14", excludedWeekdays: [0] });
    expect(dates).toEqual(["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-21"]);
    expect(challengeDates({ days: 3, startDate: "2026-12-14", excludedWeekdays: [0, 1, 2, 3, 4, 5, 6] })).toEqual([]);
  });

  it("starts the streak score at 70, lifts it with days done and lowers it more for longer gaps", () => {
    const days = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"];
    expect(streakScore(days, () => false, "2026-11-30")).toBe(70);
    const allDone = streakScore(days, () => true, "2026-12-06");
    expect(allDone).toBeGreaterThan(85);
    expect(allDone).toBeLessThanOrEqual(100);
    // One missed day costs less than three missed in a row.
    const oneGap = streakScore(days, (d) => d !== "2026-12-03", "2026-12-06");
    const longGap = streakScore(days, (d) => d < "2026-12-02" || d > "2026-12-04", "2026-12-06");
    expect(oneGap).toBeGreaterThan(longGap);
    // Today does not count against it while it is still open.
    expect(streakScore(["2026-12-06"], () => false, "2026-12-06")).toBe(70);
    expect(streakScore(days, () => false, "2026-12-07")).toBeLessThan(30);
  });

  it("colours the score from red to strong green", () => {
    expect(scoreBand(20).color).toBe("#dc2626");
    expect(scoreBand(70).label).toBe("Pass");
    expect(scoreBand(99).emoji).toBe("🔥");
  });

  it("checks a new challenge and shows older habits as My habits", () => {
    expect(challengeInputSchema.safeParse({ name: "21 days challenge", days: 21, startDate: "2026-12-14", excludedWeekdays: [0], view: "WEEKLY", trackType: "CHECK" }).success).toBe(true);
    expect(challengeInputSchema.safeParse({ name: "x", days: 21, startDate: "2026-12-14", excludedWeekdays: [0, 1, 2, 3, 4, 5, 6], view: "WEEKLY", trackType: "CHECK" }).success).toBe(false);
    expect(legacyChallenge([], "2026-12-14")).toBeNull();
    expect(legacyChallenge([{ startDate: "2026-12-10" }], "2026-12-14")?.days).toBe(5);
  });
});
