import { describe, expect, it } from "vitest";
import { challengeDates, challengeProgress } from "@/features/habits/challenge";

const task = { startDate: "2026-12-01", endDate: null, frequency: "DAILY" as const, weekdays: [] };

describe("challengeProgress", () => {
  const dates = challengeDates({ days: 30, startDate: "2026-12-01", excludedWeekdays: [] });

  it("counts the days done and the streak up to today", () => {
    const done = new Set(["2026-12-01", "2026-12-02", "2026-12-04", "2026-12-05"]);
    expect(challengeProgress(dates, [task], (_, d) => done.has(d), "2026-12-05")).toEqual({ done: 4, due: 5, streak: 2 });
  });

  it("does not break the streak on today while it is still going", () => {
    const done = new Set(["2026-12-03", "2026-12-04"]);
    expect(challengeProgress(dates, [task], (_, d) => done.has(d), "2026-12-05")).toEqual({ done: 2, due: 4, streak: 2 });
  });

  it("needs every task meant for the day", () => {
    const two = [task, { ...task, startDate: "2026-12-02" }];
    const isDone = (i: number, d: string) => i === 0 || d === "2026-12-03";
    // Day 1 has only the first task; day 2 misses the second; day 3 has both.
    expect(challengeProgress(dates, two, isDone, "2026-12-03")).toEqual({ done: 2, due: 3, streak: 1 });
  });
});
