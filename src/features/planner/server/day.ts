import type { PrismaClient } from "@/generated/prisma/client";
import { istDateOf } from "@/features/quick-pay/datetime";
import type { ReminderRow } from "@/features/reminders/model";
import { listReminders } from "@/features/reminders/server/service";
import type { TodoTask } from "@/features/todo/model";
import { listTasks } from "@/features/todo/server/service";
import type { Activity } from "../model";
import { listActivities } from "./service";

export interface PlannerDay {
  activities: Activity[];
  tasks: TodoTask[];
  reminders: ReminderRow[];
}

/** One day of the planner: its activities, that day's To-Do tasks, and the reminders that go off that day (not the activities' own). */
export async function plannerDay(db: PrismaClient, userId: string, d: string): Promise<PlannerDay> {
  const [activities, tasks, reminders] = await Promise.all([listActivities(db, userId, d, d), listTasks(db, userId, d, d, false), listReminders(db, userId)]);
  return { activities, tasks, reminders: reminders.filter((r) => istDateOf(new Date(r.snoozedUntil ?? r.dueAt)) === d && r.sourceType !== "planner") };
}
