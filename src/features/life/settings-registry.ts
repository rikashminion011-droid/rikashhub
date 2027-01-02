import { calendarSchema } from "@/features/calendar/model";
import { caloriesSchema } from "@/features/calories/model";
import { habitsSchema } from "@/features/habits/model";
import { scrollSchema } from "@/features/less-scroll/model";
import { plannerSchema } from "@/features/planner/model";
import { cartViewSchema } from "@/features/shopping-cart/model";
import { sleepTrackSchema } from "@/features/sleep/tracking";
import { todoSchema } from "@/features/todo/model";
import { notifySchema } from "@/features/notify/model";
import { remindersSchema } from "@/features/reminders/model";
import { savingsSchema } from "@/features/savings/model";

/**
 * The Settings sections of the personal pages, kept in the same per-user settings document as everything else. Each one is
 * read on its own with its defaults, so adding a section never breaks saved settings.
 */
export const LIFE_SCHEMAS = {
  savings: savingsSchema,
  reminders: remindersSchema,
  todo: todoSchema,
  planner: plannerSchema,
  habits: habitsSchema,
  calories: caloriesSchema,
  sleepTrack: sleepTrackSchema,
  calendar: calendarSchema,
  scroll: scrollSchema,
  cartView: cartViewSchema,
  notify: notifySchema,
} as const;
