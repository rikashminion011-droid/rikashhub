import { describe, expect, it, vi, afterEach } from "vitest";
import type { ChallengeRow } from "@/features/habits/challenge";
import { habitsSchema, type HabitRow } from "@/features/habits/model";
import { LEGACY_ID, MAX_CHALLENGE_ALERTS, challengeAlerts } from "@/features/native-app/challenges";
import { clearPhone, setPhoneChallenges } from "@/features/native-app/phone";
import { parseSettings } from "@/features/quick-pay/settings-model";
import { istInstant } from "@/features/quick-pay/datetime";

// 2026-12-26 is a Saturday.
const now = istInstant("2026-12-26", "12:00");
const notify = { ...habitsSchema.parse({ categories: undefined }).notify, times: ["09:00", "20:00"] };
const challenge = (over: Partial<ChallengeRow> = {}): ChallengeRow => ({ id: "c", name: "21 days", days: 5, startDate: "2026-12-25", excludedWeekdays: [], view: "WEEKLY", trackType: "CHECK", status: "ACTIVE", ...over });
const task = (over: Partial<HabitRow> = {}): HabitRow => ({ id: "walk", name: "Walk", categoryId: null, description: null, startDate: "2026-12-01", endDate: null, frequency: "DAILY", weekdays: [], target: 1, reminderTime: null, status: "ACTIVE", challengeId: "c", ...over });
const when = (list: { at: number }[]) => list.map((a) => a.at);
const at = (date: string, time: string) => istInstant(date, time).getTime();

describe("challenge notifications", () => {
  it("rings at the chosen times on the challenge's own days, with the day and what is left", () => {
    const got = challengeAlerts({ challenges: [challenge()], habits: [task(), task({ id: "read", name: "Read" })], checks: {} }, notify, now);
    expect(when(got)).toEqual([at("2026-12-26", "20:00"), at("2026-12-27", "09:00"), at("2026-12-27", "20:00"), at("2026-12-28", "09:00"), at("2026-12-28", "20:00"), at("2026-12-29", "09:00"), at("2026-12-29", "20:00")]);
    expect(got[0]).toMatchObject({ title: "21 days: Day 2 of 5", body: "Left today: Walk, Read", done: "All done", date: "2026-12-26", challengeId: "c" });
  });

  it("stays quiet about a day that is done, a day off, a finished challenge, and when turned off", () => {
    const data = { challenges: [challenge({ excludedWeekdays: [0] })], habits: [task()], checks: { walk: { "2026-12-26": 1 } } };
    expect(when(challengeAlerts(data, notify, now))[0]).toBe(at("2026-12-28", "09:00"));
    expect(challengeAlerts(data, { ...notify, weekdays: [6] }, now)).toEqual([]);
    expect(challengeAlerts({ ...data, challenges: [challenge({ status: "COMPLETED" })] }, notify, now)).toEqual([]);
    expect(challengeAlerts(data, { ...notify, enabled: false }, now)).toEqual([]);
  });

  it("has no Done button when notes are written, and keeps older tasks together", () => {
    const got = challengeAlerts({ challenges: [challenge({ trackType: "NOTE" })], habits: [task(), task({ id: "old", name: "Stretch", challengeId: null })], checks: {} }, { ...notify, times: ["20:00"] }, now);
    expect(got.filter((a) => a.date === "2026-12-26").map((a) => [a.challengeId, a.title, a.done])).toEqual([["c", "21 days: Day 2 of 5", null], [LEGACY_ID, "My habits", "Done"]]);
  });

  it("does not repeat a weekly task once it is done that week", () => {
    const weekly = task({ frequency: "WEEKLY", challengeId: null });
    const got = challengeAlerts({ challenges: [], habits: [weekly], checks: { walk: { "2026-W52": 1 } } }, { ...notify, times: ["20:00"] }, now);
    expect(when(got)[0]).toBe(at("2026-12-28", "20:00"));
  });

  it("never sets more alarms than its share", () => {
    const many = Array.from({ length: 20 }, (_, i) => challenge({ id: `c${i}`, days: 60 }));
    expect(challengeAlerts({ challenges: many, habits: many.map((c) => task({ id: `t${c.id}`, challengeId: c.id })), checks: {} }, notify, now)).toHaveLength(MAX_CHALLENGE_ALERTS);
  });

  it("is on at 8 in the evening for settings saved before it existed, and refuses the same time twice", () => {
    const { notify: _new, ...older } = parseSettings({}).habits;
    expect(parseSettings({ habits: { ...older, gridDays: 30 } }).habits).toMatchObject({ gridDays: 30, notify: { enabled: true, times: ["20:00"] } });
    expect(habitsSchema.shape.notify.safeParse({ ..._new, times: ["20:00", "20:00"] }).success).toBe(false);
  });
});

describe("handing challenges to the phone", () => {
  afterEach(() => vi.unstubAllGlobals());
  const reminders = () => ({ checkPermissions: vi.fn(async () => ({ display: "granted" })), requestPermissions: vi.fn(), createChannel: vi.fn(), getPending: vi.fn(async () => ({ notifications: [] })), schedule: vi.fn(), cancel: vi.fn() });
  const inApp = (Hub: object) => vi.stubGlobal("window", { Capacitor: { isNativePlatform: () => true, Plugins: { LocalNotifications: reminders(), Hub } } });

  it("gives them to version 1.1, clears them on sign-out, and leaves version 1.0 alone", async () => {
    const app = { setChallengeAlerts: vi.fn(async () => {}), signedOut: vi.fn(async () => {}) };
    inApp(app);
    await setPhoneChallenges({ alerts: [], sound: "SILENT" });
    expect(app.setChallengeAlerts).toHaveBeenCalledWith({ alerts: [], sound: "SILENT" });
    await clearPhone();
    expect(app.signedOut).toHaveBeenCalledOnce();
    inApp({});
    await expect(setPhoneChallenges({ alerts: [], sound: "DEFAULT" })).resolves.toBeUndefined();
    await expect(clearPhone()).resolves.toBeUndefined();
  });
});
