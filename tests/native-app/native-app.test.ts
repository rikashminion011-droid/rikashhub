import { afterEach, describe, expect, it, vi } from "vitest";
import { istInstant } from "@/features/quick-pay/datetime";
import { DAYS_AHEAD, MAX_ALERTS, phoneChanges, upcomingAlerts } from "@/features/native-app/model";
import { isPhoneApp, setPhoneAlerts } from "@/features/native-app/phone";
import type { ScheduleEvent } from "@/features/schedule/model";

type Reminder = Parameters<typeof upcomingAlerts>[0][number];
const now = istInstant("2026-12-25", "12:00");
const at = (date: string, time: string) => istInstant(date, time);
const reminder = (over: Partial<Reminder> = {}): Reminder => ({ id: "r", title: "Pay rent", description: null, dueAt: at("2026-12-26", "09:00").toISOString(), snoozedUntil: null, remindMe: true, repeat: "NONE", status: "ACTIVE", sourceType: null, ...over });
const event = (over: Partial<ScheduleEvent> = {}): ScheduleEvent => ({ id: "e", title: "Dentist", kind: "APPOINTMENT", importance: "STANDARD", date: "2026-12-26", startTime: "10:00", endTime: null, notes: null, repeat: "NONE", repeatWeekdays: [], repeatUntil: null, exceptWeekdays: [], exceptDates: [], remindMinutes: 30, ...over });
const times = (r: Reminder[], e: ScheduleEvent[] = []) => upcomingAlerts(r, e, now).map((a) => a.at);

describe("reminders for the phone app", () => {
  it("gives a coming reminder once, and leaves out past, done, silent and far ones", () => {
    expect(times([reminder()])).toEqual([at("2026-12-26", "09:00").getTime()]);
    expect(times([reminder({ dueAt: at("2026-12-25", "09:00").toISOString() }), reminder({ status: "COMPLETED" }), reminder({ remindMe: false }), reminder({ dueAt: at("2027-03-01", "09:00").toISOString() })])).toEqual([]);
  });

  it("repeats a daily one for every coming day, also when today's time has passed", () => {
    const got = times([reminder({ repeat: "DAILY", dueAt: at("2026-12-25", "09:00").toISOString() })]);
    expect(got[0]).toBe(at("2026-12-26", "09:00").getTime());
    expect(got).toHaveLength(DAYS_AHEAD);
    expect(new Set(got).size).toBe(got.length);
  });

  it("rings a snoozed one at the snooze time, not at its old time", () => {
    const until = at("2026-12-25", "12:10");
    expect(times([reminder({ dueAt: at("2026-12-25", "11:59").toISOString(), snoozedUntil: until.toISOString() })])).toEqual([until.getTime()]);
  });

  it("takes schedule entries from the schedule, without their exception days or a second copy", () => {
    const e = event({ repeat: "DAILY", repeatUntil: "2026-12-29", exceptDates: ["2026-12-27"] });
    const copy = reminder({ sourceType: "schedule", dueAt: at("2026-12-26", "09:30").toISOString() });
    expect(times([copy], [e])).toEqual(["2026-12-26", "2026-12-28", "2026-12-29"].map((d) => at(d, "09:30").getTime()));
  });

  it("keeps the soonest when there are too many", () => {
    const many = Array.from({ length: 12 }, (_, i) => reminder({ id: `r${i}`, repeat: "DAILY" }));
    const got = times(many);
    expect(got).toHaveLength(MAX_ALERTS);
    expect(got).toEqual([...got].sort((a, b) => a - b));
  });

  it("changes only what differs, and never takes away one that is ringing or showing", () => {
    const [same] = upcomingAlerts([reminder()], [], now);
    const [renamed] = upcomingAlerts([reminder({ title: "Pay the rent" })], [], now);
    const t = now.getTime();
    expect(phoneChanges([same!], [{ id: same!.id, extra: { at: same!.at } }], t)).toEqual({ set: [], cancel: [] });
    expect(phoneChanges([renamed!], [{ id: same!.id, extra: { at: same!.at } }], t)).toEqual({ set: [renamed], cancel: [same!.id] });
    expect(phoneChanges([], [{ id: 1, extra: { at: t - 60_000 } }, { id: 2, extra: { at: t + 5_000 } }], t).cancel).toEqual([]);
  });
});

describe("talking to the phone", () => {
  afterEach(() => vi.unstubAllGlobals());
  const alert = { id: 7, title: "Pay rent", body: "", at: Date.now() + 3_600_000 };
  const phone = (display: string) => ({ checkPermissions: vi.fn(async () => ({ display })), requestPermissions: vi.fn(async () => ({ display: "granted" })), createChannel: vi.fn(async () => {}), getPending: vi.fn(async () => ({ notifications: [] as { id: number; extra: { at: number } }[] })), schedule: vi.fn(async () => {}), cancel: vi.fn(async () => {}) });
  const inApp = (p: ReturnType<typeof phone>) => vi.stubGlobal("window", { Capacitor: { isNativePlatform: () => true, Plugins: { LocalNotifications: p } } });

  it("does nothing in a browser", async () => {
    expect(isPhoneApp()).toBe(false);
    await expect(setPhoneAlerts([alert])).resolves.toBeUndefined();
  });

  it("hands reminders to an app that shows them with buttons, and everything else to the plain notifications", async () => {
    const p = phone("granted");
    const setReminderAlerts = vi.fn(async () => {});
    vi.stubGlobal("window", { Capacitor: { isNativePlatform: () => true, Plugins: { LocalNotifications: p, Hub: { setReminderAlerts } } } });
    const own = { ...alert, id: 8, reminderId: "r" };
    // The same reminder, set by the version before as a plain notification, goes.
    p.getPending.mockResolvedValue({ notifications: [{ id: 8, extra: { at: own.at } }] });
    await setPhoneAlerts([alert, own], [5, 10]);
    expect(setReminderAlerts).toHaveBeenCalledWith({ alerts: [own], snoozeMinutes: [5, 10] });
    expect(p.cancel).toHaveBeenCalledWith({ notifications: [{ id: 8 }] });
    expect(p.schedule).toHaveBeenCalledWith({ notifications: [expect.objectContaining({ id: 7 })] });
  });

  it("asks once, then sets the alarm; respects a refusal; clears on sign-out", async () => {
    const asks = phone("prompt");
    inApp(asks);
    await setPhoneAlerts([alert]);
    expect(asks.requestPermissions).toHaveBeenCalledOnce();
    expect(asks.schedule).toHaveBeenCalledOnce();

    const refused = phone("denied");
    inApp(refused);
    await setPhoneAlerts([alert]);
    expect(refused.requestPermissions).not.toHaveBeenCalled();
    expect(refused.schedule).not.toHaveBeenCalled();

    const signedOut = phone("granted");
    signedOut.getPending.mockResolvedValue({ notifications: [{ id: 7, extra: { at: alert.at } }] });
    inApp(signedOut);
    await setPhoneAlerts([]);
    expect(signedOut.cancel).toHaveBeenCalledWith({ notifications: [{ id: 7 }] });
  });
});
