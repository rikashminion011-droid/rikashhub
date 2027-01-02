"use client";

import { CaloriesSettingsSection } from "@/features/calories/components/calories-settings";
import { SleepSettingsSection } from "@/features/sleep/components/sleep-settings";
import { CalendarSettingsSection } from "@/features/calendar/components/calendar-settings";
import { HabitsSettingsSection } from "@/features/habits/components/habits-settings";
import { ScrollSettingsSection } from "@/features/less-scroll/components/scroll-settings";
import { PlannerSettingsSection } from "@/features/planner/components/planner-settings";
import { TodoSettingsSection } from "@/features/todo/components/todo-settings";
import { RemindersSettingsSection } from "@/features/reminders/components/reminders-settings";
import { SavingsSettingsSection } from "@/features/savings/components/savings-settings";
import { NotifySettingsSection } from "@/features/notify/components/notify-settings";
import type { SettingsFormActions } from "@/features/quick-pay/components/settings-sections";
import type { QuickPaySettingsData } from "@/features/quick-pay/settings-model";

/** Pages whose Settings come from the personal pages, and the section each shows. */
export const LIFE_SETTINGS_PAGES = ["savings", "reminders", "todo", "planner", "habits", "calories", "sleep", "calendar", "scroll", "notifications"] as const;
export type LifeSettingsPage = (typeof LIFE_SETTINGS_PAGES)[number];
export const isLifeSettingsPage = (p: string): p is LifeSettingsPage => (LIFE_SETTINGS_PAGES as readonly string[]).includes(p);

export function LifeSettings({ page, settings, actions, onSaved }: { page: LifeSettingsPage; settings: QuickPaySettingsData; actions: SettingsFormActions; onSaved: (s: QuickPaySettingsData) => void }) {
  switch (page) {
    case "savings":
      return <SavingsSettingsSection settings={settings.savings} actions={actions} onSaved={onSaved} />;
    case "reminders":
      return <RemindersSettingsSection settings={settings.reminders} actions={actions} onSaved={onSaved} />;
    case "todo":
      return <TodoSettingsSection settings={settings.todo} actions={actions} onSaved={onSaved} />;
    case "planner":
      return <PlannerSettingsSection settings={settings.planner} actions={actions} onSaved={onSaved} />;
    case "habits":
      return <HabitsSettingsSection settings={settings.habits} actions={actions} onSaved={onSaved} />;
    case "calories":
      return <CaloriesSettingsSection settings={settings.calories} actions={actions} onSaved={onSaved} />;
    case "sleep":
      return <SleepSettingsSection settings={settings.sleepTrack} actions={actions} onSaved={onSaved} />;
    case "calendar":
      return <CalendarSettingsSection settings={settings.calendar} actions={actions} onSaved={onSaved} />;
    case "notifications":
      return <NotifySettingsSection settings={settings.notify} actions={actions} onSaved={onSaved} />;
    case "scroll":
      return <ScrollSettingsSection settings={settings.scroll} actions={actions} onSaved={onSaved} />;
  }
}
