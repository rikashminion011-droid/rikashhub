import { z } from "zod";
import { label, labelListSchema } from "@/features/life/labels";
import { minutesOf } from "@/features/life/dates";
import { PRIORITIES, type Priority } from "@/features/todo/model";

/** Daily Planner: activities on a day's timeline (or unscheduled), with that day's tasks and reminders beside them. */

export const ACTIVITY_STATUSES = ["PLANNED", "DONE", "SKIPPED"] as const;
export type ActivityStatus = (typeof ACTIVITY_STATUSES)[number];
export const ACTIVITY_STATUS_LABEL: Record<ActivityStatus, string> = { PLANNED: "Planned", DONE: "Done", SKIPPED: "Skipped" };

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const plannerSchema = z
  .object({
    categories: labelListSchema([label("work", "Work", "#2563eb"), label("personal", "Personal", "#7c3aed"), label("health", "Health", "#059669"), label("family", "Family", "#d97706"), label("learning", "Learning", "#db2777")]),
    dayStart: time.default("06:00"),
    dayEnd: time.default("23:00"),
    /** Height of the timeline: one row per 30 or 60 minutes. */
    slotMinutes: z.union([z.literal(30), z.literal(60)]).default(60),
    showTodos: z.boolean().default(true),
    showReminders: z.boolean().default(true),
    /** Minutes before an activity its reminder goes off, for new activities; null for no reminder. */
    defaultRemind: z.number().int().min(0).max(1440).nullable().default(null),
  })
  .refine((s) => minutesOf(s.dayEnd) > minutesOf(s.dayStart), { message: "The day must end after it starts.", path: ["dayEnd"] });
export type PlannerSettings = z.infer<typeof plannerSchema>;

export interface Activity {
  id: string;
  title: string;
  categoryId: string | null;
  date: string;
  startTime: string | null;
  endTime: string | null;
  priority: Priority;
  description: string | null;
  location: string | null;
  status: ActivityStatus;
  notes: string | null;
  todoTaskId: string | null;
  /** Minutes before the start its reminder goes off, when it has one. */
  remindBefore: number | null;
}

export const activityInputSchema = z
  .object({
    title: z.string().trim().min(1, "Name the activity.").max(300),
    categoryId: z.string().max(40).nullable(),
    date: z.iso.date(),
    startTime: time.nullable(),
    endTime: time.nullable(),
    priority: z.enum(PRIORITIES),
    description: z.string().max(4000).nullable(),
    location: z.string().max(300).nullable(),
    notes: z.string().max(4000).nullable(),
    remindBefore: z.number().int().min(0).max(1440).nullable(),
  })
  .refine((a) => (a.startTime === null) === (a.endTime === null), { message: "Give both a start and an end time, or neither.", path: ["endTime"] })
  .refine((a) => !a.startTime || !a.endTime || minutesOf(a.endTime) > minutesOf(a.startTime), { message: "The end time must be after the start time.", path: ["endTime"] })
  .refine((a) => a.remindBefore === null || a.startTime !== null, { message: "A reminder needs a start time.", path: ["remindBefore"] });
export type ActivityInput = z.infer<typeof activityInputSchema>;

/** Ids of scheduled activities that overlap another one (skipped ones do not count). */
export function clashes(list: readonly Pick<Activity, "id" | "startTime" | "endTime" | "status">[]): Set<string> {
  const timed = list.filter((a) => a.startTime && a.endTime && a.status !== "SKIPPED");
  const out = new Set<string>();
  for (let i = 0; i < timed.length; i++)
    for (let j = i + 1; j < timed.length; j++) {
      const a = timed[i]!;
      const b = timed[j]!;
      if (minutesOf(a.startTime!) < minutesOf(b.endTime!) && minutesOf(b.startTime!) < minutesOf(a.endTime!)) {
        out.add(a.id);
        out.add(b.id);
      }
    }
  return out;
}

/** Side-by-side lanes for the timeline, so overlapping activities do not cover each other. */
export function lanes<T extends Pick<Activity, "id" | "startTime" | "endTime">>(list: readonly T[]): Map<string, { lane: number; of: number }> {
  const timed = [...list].filter((a) => a.startTime && a.endTime).sort((a, b) => minutesOf(a.startTime!) - minutesOf(b.startTime!));
  const out = new Map<string, { lane: number; of: number }>();
  let group: { id: string; lane: number }[] = [];
  let groupEnd = -1;
  let laneEnds: number[] = [];
  const close = () => {
    const of = Math.max(1, laneEnds.length);
    for (const g of group) out.set(g.id, { lane: g.lane, of });
    group = [];
    laneEnds = [];
  };
  for (const a of timed) {
    const s = minutesOf(a.startTime!);
    const e = minutesOf(a.endTime!);
    if (s >= groupEnd) close();
    let lane = laneEnds.findIndex((end) => end <= s);
    if (lane < 0) lane = laneEnds.length;
    laneEnds[lane] = e;
    group.push({ id: a.id, lane });
    groupEnd = Math.max(groupEnd, e);
  }
  close();
  return out;
}

/** Done, planned and the share done, for the day's summary. */
export function dayProgress(list: readonly Pick<Activity, "status">[]) {
  const counted = list.filter((a) => a.status !== "SKIPPED");
  const done = counted.filter((a) => a.status === "DONE").length;
  return { done, total: counted.length, percent: counted.length ? Math.round((done / counted.length) * 100) : 0 };
}
