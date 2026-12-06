import { z } from "zod";
import { label, labelListSchema } from "@/features/life/labels";

/** To-Do List: tasks on dates, shown as sticky notes. A task can also be on the Daily Planner; ticking either ticks both. */

export const PRIORITIES = ["LOW", "MEDIUM", "HIGH"] as const;
export type Priority = (typeof PRIORITIES)[number];
export const PRIORITY_LABEL: Record<Priority, string> = { LOW: "Low", MEDIUM: "Medium", HIGH: "High" };
export const PRIORITY_RANK: Record<Priority, number> = { HIGH: 0, MEDIUM: 1, LOW: 2 };

export const TODO_VIEWS = ["day", "week", "open"] as const;
export type TodoView = (typeof TODO_VIEWS)[number];
export const TODO_VIEW_LABEL: Record<TodoView, string> = { day: "Day", week: "Week", open: "All open" };

export const TODO_SORTS = ["priority", "time", "manual"] as const;
export type TodoSort = (typeof TODO_SORTS)[number];
export const TODO_SORT_LABEL: Record<TodoSort, string> = { priority: "Priority", time: "Time", manual: "My order" };

export const todoSchema = z.object({
  categories: labelListSchema([label("personal", "Personal", "#fde047"), label("work", "Work", "#93c5fd"), label("home", "Home", "#86efac"), label("shopping", "Shopping", "#f9a8d4"), label("health", "Health", "#fdba74")]),
  defaultView: z.enum(TODO_VIEWS).default("day"),
  sort: z.enum(TODO_SORTS).default("priority"),
  /** Each note takes its colour from its category or its priority. */
  colorBy: z.enum(["category", "priority"]).default("category"),
  priorityColors: z.record(z.enum(PRIORITIES), z.string().regex(/^#[0-9a-fA-F]{6}$/)).default({ LOW: "#bbf7d0", MEDIUM: "#fef08a", HIGH: "#fecaca" }),
  showCompleted: z.boolean().default(true),
  /** The slight tilt and lift that make notes look stuck on. */
  tilt: z.boolean().default(true),
  defaultPriority: z.enum(PRIORITIES).default("MEDIUM"),
});
export type TodoSettings = z.infer<typeof todoSchema>;

export interface TodoTask {
  id: string;
  title: string;
  categoryId: string | null;
  date: string;
  description: string | null;
  priority: Priority;
  done: boolean;
  dueTime: string | null;
  notes: string | null;
  position: number;
  /** The planner activity it is on, if any. */
  plannedId: string | null;
}

export const todoInputSchema = z.object({
  title: z.string().trim().min(1, "Write the task.").max(300),
  categoryId: z.string().max(40).nullable(),
  date: z.iso.date(),
  description: z.string().max(4000).nullable(),
  priority: z.enum(PRIORITIES),
  dueTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable(),
  notes: z.string().max(4000).nullable(),
});
export type TodoInput = z.infer<typeof todoInputSchema>;

/** Sorted as Settings says: priority (then time), time (untimed last), or your own order. Done ones go last. */
export function sortTasks(tasks: readonly TodoTask[], sort: TodoSort): TodoTask[] {
  const time = (t: TodoTask) => t.dueTime ?? "99:99";
  return [...tasks].sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1;
    if (sort === "priority") return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || time(a).localeCompare(time(b)) || a.position - b.position;
    if (sort === "time") return time(a).localeCompare(time(b)) || PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || a.position - b.position;
    return a.position - b.position;
  });
}

/** The colour of a task's note. */
export function noteColor(task: Pick<TodoTask, "categoryId" | "priority">, settings: TodoSettings): string {
  if (settings.colorBy === "priority") return settings.priorityColors[task.priority];
  return settings.categories.find((c) => c.id === task.categoryId)?.color ?? "#fef9c3";
}

/** A small, steady tilt for each note (from its id), between −2.5° and 2.5°. */
export function tiltOf(id: string): number {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return ((Math.abs(h) % 51) - 25) / 10;
}
