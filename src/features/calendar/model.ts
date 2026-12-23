import { z } from "zod";
import { plusDays, weekdayOf } from "@/features/life/dates";

/** My Calendar: one calendar for everything with a date, from every page. Each page is a "source" you can show or hide. */

export const CALENDAR_SOURCES = ["schedule", "reminders", "todo", "planner", "habits", "bills", "savings", "transactions", "food", "calories", "sleep"] as const;
export type CalendarSource = (typeof CALENDAR_SOURCES)[number];
export const SOURCE_LABEL: Record<CalendarSource, string> = { schedule: "My Schedule", reminders: "Reminders", todo: "To-Do", planner: "Planner", habits: "Challenges", bills: "Monthly Due", savings: "Savings goals", transactions: "Transactions", food: "Food entries", calories: "Calories", sleep: "Sleep" };
export const SOURCE_HREF: Record<CalendarSource, string> = { schedule: "/schedule", reminders: "/reminders", todo: "/todo", planner: "/planner", habits: "/habits", bills: "/monthly-due", savings: "/savings", transactions: "/quick-pay/transactions", food: "/food", calories: "/calories", sleep: "/sleep" };
const DEFAULT_COLORS: Record<CalendarSource, string> = { schedule: "#be123c", reminders: "#7c3aed", todo: "#ca8a04", planner: "#2563eb", habits: "#16a34a", bills: "#dc2626", savings: "#0d9488", transactions: "#0891b2", food: "#ea580c", calories: "#db2777", sleep: "#4f46e5" };

export const CALENDAR_VIEWS = ["month", "week", "agenda"] as const;
export type CalendarView = (typeof CALENDAR_VIEWS)[number];
export const CALENDAR_VIEW_LABEL: Record<CalendarView, string> = { month: "Month", week: "Week", agenda: "Agenda" };

export const calendarSchema = z.object({
  defaultView: z.enum(CALENDAR_VIEWS).default("month"),
  /** Sources shown, in this order. */
  sources: z.array(z.enum(CALENDAR_SOURCES)).max(CALENDAR_SOURCES.length).default([...CALENDAR_SOURCES]),
  // Partial, so colours saved before a source existed still read (the new source takes its built-in colour).
  colors: z
    .partialRecord(z.enum(CALENDAR_SOURCES), z.string().regex(/^#[0-9a-fA-F]{6}$/))
    .default({ ...DEFAULT_COLORS })
    .transform((c) => ({ ...DEFAULT_COLORS, ...c }) as Record<CalendarSource, string>),
  weekStartsMonday: z.boolean().default(true),
  showCompleted: z.boolean().default(true),
  /**
   * What the calendar shows, chosen with the dropdown at its top and kept until changed (on every device, after signing out and
   * in again). Null is "All".
   */
  visible: z.array(z.enum(CALENDAR_SOURCES)).max(CALENDAR_SOURCES.length).nullable().default(null),
});
export type CalendarSettings = z.infer<typeof calendarSchema>;

/** Every source, in the order chosen in Settings (any not listed there follow). */
export const allSources = (s: Pick<CalendarSettings, "sources">): CalendarSource[] => [...s.sources, ...CALENDAR_SOURCES.filter((x) => !s.sources.includes(x))];

/** The sources ticked in the dropdown (all of them when it is on All). */
export const visibleSources = (s: Pick<CalendarSettings, "sources" | "visible">): CalendarSource[] => (s.visible === null ? allSources(s) : allSources(s).filter((x) => s.visible!.includes(x)));

export interface CalendarItem {
  id: string;
  source: CalendarSource;
  date: string;
  /** "HH:mm", when it has a time. */
  time: string | null;
  title: string;
  detail: string | null;
  done: boolean;
  /** Where to open it. */
  href: string;
}

/** Items by date, timed ones first in time order, then the rest in source order. */
export function byDate(items: readonly CalendarItem[], sources: readonly CalendarSource[]): Map<string, CalendarItem[]> {
  const rank = new Map(sources.map((s, i) => [s, i]));
  const out = new Map<string, CalendarItem[]>();
  for (const i of items) out.set(i.date, [...(out.get(i.date) ?? []), i]);
  for (const list of out.values())
    list.sort((a, b) => (a.time && b.time ? a.time.localeCompare(b.time) : a.time ? -1 : b.time ? 1 : (rank.get(a.source) ?? 99) - (rank.get(b.source) ?? 99)));
  return out;
}

/** The weeks of a month grid: whole weeks covering the month, each a list of 7 dates. */
export function monthGrid(month: string, weekStartsMonday: boolean): string[][] {
  const first = new Date(`${month}-01T00:00:00Z`);
  const offset = (first.getUTCDay() - (weekStartsMonday ? 1 : 0) + 7) % 7;
  const start = new Date(first.getTime() - offset * 86_400_000);
  const weeks: string[][] = [];
  for (let w = 0; w < 6; w++) {
    const week = Array.from({ length: 7 }, (_, d) => new Date(start.getTime() + (w * 7 + d) * 86_400_000).toISOString().slice(0, 10));
    if (w > 3 && !week.some((d) => d.startsWith(month))) break;
    weeks.push(week);
  }
  return weeks;
}

const weekFrom = (date: string, monday: boolean) => plusDays(date, -((weekdayOf(date) - (monday ? 1 : 0) + 7) % 7));

export function rangeOf(view: CalendarView, anchor: string, monday: boolean): { from: string; to: string } {
  if (view === "month") {
    const grid = monthGrid(anchor.slice(0, 7), monday);
    return { from: grid[0]![0]!, to: grid[grid.length - 1]![6]! };
  }
  if (view === "week") return { from: weekFrom(anchor, monday), to: plusDays(weekFrom(anchor, monday), 6) };
  return { from: anchor, to: plusDays(anchor, 30) };
}
