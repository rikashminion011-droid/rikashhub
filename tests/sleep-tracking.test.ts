import { describe, expect, it } from "vitest";
import { istInstant } from "@/features/quick-pay/datetime";
import { nightState, nightsFrom, sleepTrackSchema, suggestedKinds, type SleepEventRow } from "@/features/sleep/tracking";

const settings = sleepTrackSchema.parse({});
let n = 0;
const ev = (actionId: string, date: string, time: string): SleepEventRow => ({ id: `e${n++}`, actionId, at: istInstant(date, time).toISOString(), note: null });

describe("sleep nights from actions", () => {
  it("works out asleep time, wake-ups, latency and efficiency", () => {
    const events = [ev("bed", "2026-12-05", "22:30"), ev("asleep", "2026-12-05", "23:00"), ev("awake", "2026-12-06", "02:00"), ev("back", "2026-12-06", "02:30"), ev("wake", "2026-12-06", "06:30"), ev("up", "2026-12-06", "07:00")];
    const [night] = nightsFrom(events, settings, istInstant("2026-12-06", "09:00"));
    expect(night).toMatchObject({ date: "2026-12-06", asleepMinutes: 180 + 240, awakenings: 1, awakeMinutes: 30, latencyMinutes: 30, inBedMinutes: 510, open: false });
    expect(night!.efficiency).toBe(82);
  });
  it("keeps a night open while sleeping, and closes it hours after the final wake-up", () => {
    const sleeping = nightsFrom([ev("asleep", "2026-12-05", "23:00")], settings, istInstant("2026-12-06", "01:00"));
    expect(sleeping[0]).toMatchObject({ open: true, asleepMinutes: 120 });
    expect(nightState(sleeping)).toBe("asleep");
    expect(suggestedKinds("asleep")).toEqual(["awake", "wake"]);
    const woke = [ev("asleep", "2026-12-05", "23:00"), ev("wake", "2026-12-06", "06:00")];
    expect(nightsFrom(woke, settings, istInstant("2026-12-06", "07:00"))[0]!.open).toBe(true);
    expect(nightsFrom(woke, settings, istInstant("2026-12-06", "11:00"))[0]!.open).toBe(false);
  });
  it("starts a new night after the previous one and ignores stray presses", () => {
    const events = [ev("up", "2026-12-04", "07:00"), ev("asleep", "2026-12-04", "23:00"), ev("wake", "2026-12-05", "06:00"), ev("asleep", "2026-12-05", "23:30"), ev("wake", "2026-12-06", "06:30")];
    const nights = nightsFrom(events, settings, istInstant("2026-12-06", "12:00"));
    expect(nights.map((x) => [x.date, x.asleepMinutes])).toEqual([["2026-12-05", 420], ["2026-12-06", 420]]);
  });
  it("counts a night pressed only with Going to Bed and Out of Bed from bedtime, marked estimated", () => {
    const events = [ev("bed", "2026-12-07", "23:15"), ev("up", "2026-12-08", "06:45"), ev("bed", "2026-12-08", "23:00"), ev("asleep", "2026-12-08", "23:30"), ev("wake", "2026-12-09", "06:30")];
    const nights = nightsFrom(events, settings, istInstant("2026-12-09", "12:00"));
    expect(nights.map((x) => [x.date, x.asleepMinutes, x.estimated, x.efficiency])).toEqual([
      ["2026-12-08", 450, true, null],
      ["2026-12-09", 420, false, 93],
    ]);
  });
});
