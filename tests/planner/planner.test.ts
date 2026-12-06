import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { isoWeekKey } from "@/features/life/dates";
import { activityInputSchema, clashes, dayProgress, lanes } from "@/features/planner/model";
import { plannerDay } from "@/features/planner/server/day";
import { createActivity, deleteActivity, moveActivity, planTask, setActivityStatus } from "@/features/planner/server/service";
import { istInstant } from "@/features/quick-pay/datetime";
import { sortTasks, tiltOf, type TodoTask } from "@/features/todo/model";
import { createTask, deleteTask, listTasks, moveTasks, setTaskDone } from "@/features/todo/server/service";
import { startTestDatabase, type TestDatabase } from "../db/test-database";

const task = (over: Partial<TodoTask>): TodoTask => ({ id: "t", title: "x", categoryId: null, date: "2026-12-06", description: null, priority: "MEDIUM", done: false, dueTime: null, notes: null, position: 0, plannedId: null, ...over });
const act = (id: string, startTime: string | null, endTime: string | null, status: "PLANNED" | "DONE" | "SKIPPED" = "PLANNED") => ({ id, startTime, endTime, status });

describe("planner and to-do rules", () => {
  it("finds overlapping activities and puts them side by side", () => {
    const list = [act("a", "09:00", "10:00"), act("b", "09:30", "11:00"), act("c", "11:00", "12:00"), act("d", "09:15", "09:45", "SKIPPED"), act("e", null, null)];
    expect([...clashes(list)].sort()).toEqual(["a", "b"]);
    const l = lanes(list.filter((x) => x.id !== "d"));
    expect(l.get("a")).toEqual({ lane: 0, of: 2 });
    expect(l.get("b")).toEqual({ lane: 1, of: 2 });
    expect(l.get("c")).toEqual({ lane: 0, of: 1 });
    expect(dayProgress([act("a", null, null, "DONE"), act("b", null, null), act("c", null, null, "SKIPPED")])).toEqual({ done: 1, total: 2, percent: 50 });
  });
  it("checks activity times", () => {
    const base = { title: "Gym", categoryId: null, date: "2026-12-06", priority: "MEDIUM", description: null, location: null, notes: null, remindBefore: null };
    expect(activityInputSchema.safeParse({ ...base, startTime: "10:00", endTime: "09:00" }).success).toBe(false);
    expect(activityInputSchema.safeParse({ ...base, startTime: "10:00", endTime: null }).success).toBe(false);
    expect(activityInputSchema.safeParse({ ...base, startTime: null, endTime: null, remindBefore: 10 }).success).toBe(false);
    expect(activityInputSchema.safeParse({ ...base, startTime: "09:00", endTime: "10:00", remindBefore: 10 }).success).toBe(true);
  });
  it("sorts notes by priority, time or own order, finished last", () => {
    const list = [task({ id: "1", priority: "LOW", dueTime: "08:00" }), task({ id: "2", priority: "HIGH", dueTime: "18:00" }), task({ id: "3", done: true, priority: "HIGH" }), task({ id: "4", priority: "MEDIUM", dueTime: "07:00", position: -1 })];
    expect(sortTasks(list, "priority").map((t) => t.id)).toEqual(["2", "4", "1", "3"]);
    expect(sortTasks(list, "time").map((t) => t.id)).toEqual(["4", "1", "2", "3"]);
    expect(sortTasks(list, "manual").map((t) => t.id)).toEqual(["4", "1", "2", "3"]);
    expect(Math.abs(tiltOf("abc"))).toBeLessThanOrEqual(2.5);
    expect(tiltOf("abc")).toBe(tiltOf("abc"));
  });
  it("names ISO weeks", () => {
    expect(isoWeekKey("2026-12-06")).toBe("2026-W49");
    expect(isoWeekKey("2027-01-01")).toBe("2026-W53");
    expect(isoWeekKey("2026-01-01")).toBe("2026-W01");
  });
});

const A = { id: "99999999-9999-4999-8999-999999999991", email: "planner-a@example.com", name: "A" };
let database: TestDatabase;
let db: TestDatabase["prisma"];
beforeAll(async () => {
  database = await startTestDatabase();
  db = database.prisma;
  await ensureUserSetup(db, A);
});
afterAll(async () => {
  await database?.close();
});

describe("planner and to-do together", () => {
  it("keeps a planned task and its activity ticked together, and carries unfinished tasks over", async () => {
    const t = await createTask(db, A.id, { title: "Call bank", categoryId: null, date: "2026-12-05", description: null, priority: "HIGH", dueTime: "10:00", notes: null });
    expect((await listTasks(db, A.id, "2026-12-06", "2026-12-06")).map((x) => x.id)).toEqual([t.id]); // open from an earlier day
    expect(await listTasks(db, A.id, "2026-12-06", "2026-12-06", false)).toEqual([]);
    const a = await planTask(db, A.id, t.id);
    await expect(planTask(db, A.id, t.id)).rejects.toThrow(/already/);
    let day = await plannerDay(db, A.id, "2026-12-05");
    expect(day.activities[0]).toMatchObject({ startTime: "10:00", endTime: "10:30", todoTaskId: t.id });
    await setActivityStatus(db, A.id, a.id, "DONE");
    expect((await listTasks(db, A.id, "2026-12-05", "2026-12-05"))[0]!.done).toBe(true);
    await setTaskDone(db, A.id, t.id, false);
    day = await plannerDay(db, A.id, "2026-12-05");
    expect(day.activities[0]!.status).toBe("PLANNED");
    await moveTasks(db, A.id, [t.id], "2026-12-06");
    expect((await plannerDay(db, A.id, "2026-12-06")).activities).toHaveLength(1);
    await deleteTask(db, A.id, t.id);
    expect((await plannerDay(db, A.id, "2026-12-06")).activities[0]!.todoTaskId).toBeNull();
  });
  it("gives an activity a reminder that moves with it and goes with it", async () => {
    const { id } = await createActivity(db, A.id, { title: "Gym", categoryId: null, date: "2026-12-07", startTime: "07:00", endTime: "08:00", priority: "MEDIUM", description: null, location: null, notes: null, remindBefore: 15 });
    let rem = await db.userReminder.findFirst({ where: { sourceId: id, deletedAt: null } });
    expect(rem!.dueAt.toISOString()).toBe(istInstant("2026-12-07", "06:45").toISOString());
    expect((await plannerDay(db, A.id, "2026-12-07")).activities[0]!.remindBefore).toBe(15);
    await moveActivity(db, A.id, id, "2026-12-07", "18:00");
    rem = await db.userReminder.findFirst({ where: { sourceId: id, deletedAt: null } });
    expect(rem!.dueAt.toISOString()).toBe(istInstant("2026-12-07", "17:45").toISOString());
    expect((await plannerDay(db, A.id, "2026-12-07")).activities[0]).toMatchObject({ startTime: "18:00", endTime: "19:00" });
    await deleteActivity(db, A.id, id);
    expect(await db.userReminder.findFirst({ where: { sourceId: id, deletedAt: null } })).toBeNull();
  });
});
