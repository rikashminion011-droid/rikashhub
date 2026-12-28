import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { istInstant } from "@/features/quick-pay/datetime";
import { deleteEvent, getSleepNowState, recordSleepAction, undoSleepAction, updateEvent } from "@/features/sleep/server/tracking";
import { nextActions, roleOf, sleepNow, sleepTrackSchema, type SleepRole } from "@/features/sleep/tracking";
import { startTestDatabase, type TestDatabase } from "../db/test-database";

const U = { id: "55555555-5555-4555-8555-555555555551", email: "press@example.com", name: "P" };
const V = { id: "55555555-5555-4555-8555-555555555552", email: "press2@example.com", name: "Q" };
const defaults = sleepTrackSchema.parse({});
/** The same six actions with the user's own names. */
const NAMES: Record<string, string> = { bed: "Need to Sleep", asleep: "Nah! I can’t sleep", awake: "I Woke Up", back: "Back to Sleep", wake: "Good Morning", up: "Let's go" };
const own = { ...defaults, actions: defaults.actions.map((a) => ({ ...a, name: NAMES[a.id]! })) };

let database: TestDatabase;
let db: TestDatabase["prisma"];
beforeAll(async () => {
  database = await startTestDatabase();
  db = database.prisma;
  await ensureUserSetup(db, U);
  await ensureUserSetup(db, V);
}, 180_000);
afterAll(async () => database?.close());
beforeEach(async () => {
  await db.sleepEvent.deleteMany({});
  await db.sleepSession.deleteMany({});
});

const night = istInstant("2026-12-20", "23:00");
const morning = istInstant("2026-12-21", "06:30");
const press = (actionId: string, at: Date, requestId: string = randomUUID()) => recordSleepAction(db, U.id, defaults, { requestId, actionId }, at);
const sleeps = () => db.sleepSession.findMany({ where: { userId: U.id, deletedAt: null }, orderBy: { startedAt: "asc" } });

describe("what to offer next", () => {
  const ids = (s: typeof defaults, last: SleepRole | null) => nextActions(s, last).map((a) => a.id);
  it("tells the actions apart by their own names", () => {
    expect(own.actions.map(roleOf)).toEqual(["bed", "restless", "awake", "back", "wake", "up"]);
    expect(defaults.actions.map(roleOf)).toEqual(["bed", "asleep", "awake", "back", "wake", "up"]);
  });
  it("follows the night", () => {
    expect(ids(own, null)).toEqual(["bed"]);
    expect(ids(own, "bed")).toEqual(["asleep", "awake", "wake"]);
    expect(ids(own, "restless")).toEqual(["back", "awake", "wake"]);
    expect(ids(own, "awake")).toEqual(["back", "asleep", "wake"]);
    expect(ids(own, "back")).toEqual(["awake", "wake", "asleep"]);
    expect(ids(own, "wake")).toEqual(["up", "back"]);
    expect(ids(defaults, "awake")).toEqual(["back", "wake"]);
  });
  it("offers falling asleep again when Back to Sleep is turned off, and never offers nothing", () => {
    const off = (id: string) => ({ ...defaults, actions: defaults.actions.map((a) => (a.id === id ? { ...a, enabled: false } : a)) });
    expect(ids(off("back"), "awake")).toEqual(["wake", "asleep"]);
    const notes = { ...defaults, actions: [{ id: "n", name: "Medicine", kind: "note" as const, color: "#64748b", enabled: true }] };
    expect(ids(notes, null)).toEqual(["n"]);
  });
  it("counts from the last step, not from a note, and stops after a day", () => {
    const s = { ...defaults, actions: [...defaults.actions, { id: "n", name: "Medicine", kind: "note" as const, color: "#64748b", enabled: true }] };
    const events = [{ id: "1", actionId: "bed", at: night.toISOString(), note: null }, { id: "2", actionId: "n", at: istInstant("2026-12-20", "23:10").toISOString(), note: null }];
    const now = sleepNow(events, s, istInstant("2026-12-20", "23:30"));
    expect(now).toMatchObject({ last: { name: "Medicine" }, role: "bed", since: night.toISOString(), sinceLabel: "In bed for" });
    expect(sleepNow(events, s, istInstant("2026-12-22", "12:00")).since).toBeNull();
    expect(sleepNow([], s, morning)).toMatchObject({ last: null, role: null, since: null });
  });
});

describe("recording once", () => {
  it("finds the first press when the same one is sent again, even at the same moment", async () => {
    const id = randomUUID();
    // "I Woke Up" touches only the entries, so this is about the entry alone (the sleep has its own one-at-a-time rule).
    const both = await Promise.all([press("awake", night, id), press("awake", night, id)]);
    const again = await press("awake", istInstant("2026-12-20", "23:20"), id);
    expect(both.filter((r) => r.created)).toHaveLength(1);
    expect(again).toEqual({ eventId: id, at: night.toISOString(), created: false });
    expect(await db.sleepEvent.count()).toBe(1);
    const bed = randomUUID();
    await press("bed", night, bed);
    await press("bed", night, bed);
    expect(await sleeps()).toHaveLength(1);
  });
  it("takes two presses of one action within seconds as one, but not later ones or other actions", async () => {
    const first = await press("bed", night);
    expect((await press("bed", new Date(night.getTime() + 20_000))).eventId).toBe(first.eventId);
    expect((await press("asleep", new Date(night.getTime() + 25_000))).created).toBe(true);
    expect((await press("bed", new Date(night.getTime() + 120_000))).created).toBe(true);
  });
  it("does not record an undone press again, or show another person's", async () => {
    const id = randomUUID();
    await press("bed", night, id);
    await undoSleepAction(db, U.id, defaults, id, night);
    expect((await press("bed", night, id)).created).toBe(false);
    expect(await sleeps()).toHaveLength(0);
    await expect(recordSleepAction(db, V.id, defaults, { requestId: id, actionId: "bed" }, night)).rejects.toThrow();
    expect(await undoSleepAction(db, V.id, defaults, id)).toBe(false);
  });
  it("answers the widget from the database", async () => {
    await press("bed", night);
    expect(await getSleepNowState(db, U.id, defaults, istInstant("2026-12-20", "23:30"))).toMatchObject({ last: { actionId: "bed" }, role: "bed", next: [{ id: "asleep" }, { id: "awake" }, { id: "wake" }] });
  });
});

describe("undo, delete and change", () => {
  it("lets the night go on when the wake-up is undone", async () => {
    await press("bed", night);
    const wake = await press("wake", morning);
    expect((await sleeps())[0]).toMatchObject({ endedAt: morning, durationMinutes: 450 });
    expect(await undoSleepAction(db, U.id, defaults, wake.eventId, new Date(morning.getTime() + 60_000))).toBe(true);
    expect((await sleeps())[0]).toMatchObject({ endedAt: null, durationMinutes: null });
    expect(await undoSleepAction(db, U.id, defaults, wake.eventId)).toBe(false);
  });
  it("ends the sleep at getting up when the wake-up before it is deleted", async () => {
    await press("bed", night);
    const wake = await press("wake", morning);
    const up = istInstant("2026-12-21", "07:00");
    await press("up", up);
    await deleteEvent(db, U.id, defaults, wake.eventId, up);
    expect((await sleeps())[0]).toMatchObject({ endedAt: up, durationMinutes: 480 });
  });
  it("starts the sleep at falling asleep when going to bed is undone, and removes it when nothing is left", async () => {
    const bed = await press("bed", night);
    const asleepAt = istInstant("2026-12-20", "23:40");
    const asleep = await press("asleep", asleepAt);
    await undoSleepAction(db, U.id, defaults, bed.eventId, asleepAt);
    expect((await sleeps())[0]).toMatchObject({ startedAt: asleepAt, endedAt: null });
    await undoSleepAction(db, U.id, defaults, asleep.eventId, asleepAt);
    expect(await sleeps()).toHaveLength(0);
  });
  it("moves the sleep with a changed time, and leaves an old night closed", async () => {
    const bed = await press("bed", night);
    const wake = await press("wake", morning);
    await updateEvent(db, U.id, defaults, bed.eventId, istInstant("2026-12-20", "22:30"), null, morning);
    await updateEvent(db, U.id, defaults, wake.eventId, istInstant("2026-12-21", "06:00"), null, morning);
    expect((await sleeps())[0]).toMatchObject({ startedAt: istInstant("2026-12-20", "22:30"), endedAt: istInstant("2026-12-21", "06:00"), durationMinutes: 450 });
    await deleteEvent(db, U.id, defaults, wake.eventId, istInstant("2026-12-24", "09:00"));
    expect((await sleeps())[0]!.endedAt).not.toBeNull();
  });
  it("adds a missed night without leaving a sleep running", async () => {
    const add = (actionId: string, at: Date) => recordSleepAction(db, U.id, defaults, { requestId: randomUUID(), actionId, at }, istInstant("2026-12-21", "12:00"));
    await add("wake", morning);
    await add("bed", night);
    expect(await sleeps()).toMatchObject([{ startedAt: night, endedAt: morning, durationMinutes: 450 }]);
    await expect(add("bed", istInstant("2026-12-21", "20:00"))).rejects.toThrow("not come yet");
  });
});
