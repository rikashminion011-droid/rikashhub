/** The modules Settings is organised by; each page belongs to one. */
export const SETTINGS_MODULES = [
  { id: "app", label: "App" },
  { id: "money", label: "Money" },
  { id: "food", label: "Food" },
  { id: "planner", label: "Planner" },
  { id: "health", label: "Health" },
] as const;
export type SettingsModule = (typeof SETTINGS_MODULES)[number]["id"];

/** The pages Settings can configure, and the sections of Quick Entry's settings. Kept out of the client component so server code (the page) can read them. */
export const SETTINGS_PAGES = [
  { id: "general", label: "General", module: "app" },
  { id: "notifications", label: "Notifications", module: "app" },
  { id: "widgets", label: "Widgets", module: "app" },
  { id: "lock", label: "App Lock", module: "app" },
  { id: "dropdowns", label: "Dropdowns", module: "app" },
  { id: "quick-entry", label: "Quick Entry", module: "money" },
  { id: "gpay", label: "Transaction History", module: "money" },
  { id: "dashboard", label: "Dashboard", module: "money" },
  { id: "monthly-due", label: "Monthly Due", module: "money" },
  { id: "debt", label: "Debt Management", module: "money" },
  { id: "credit-portal", label: "Credit Portal", module: "money" },
  { id: "shopping", label: "Shopping Records", module: "money" },
  { id: "savings", label: "My Savings", module: "money" },
  { id: "food", label: "Food Tracking", module: "food" },
  { id: "grocery", label: "Grocery Notes", module: "food" },
  { id: "calories", label: "Calories", module: "food" },
  { id: "calendar", label: "My Calendar", module: "planner" },
  { id: "planner", label: "Daily Planner", module: "planner" },
  { id: "todo", label: "To-Do List", module: "planner" },
  { id: "reminders", label: "Reminders", module: "planner" },
  { id: "habits", label: "Challenges", module: "health" },
  { id: "sleep", label: "Sleep Tracker", module: "health" },
  { id: "scroll", label: "Less Scrolling", module: "health" },
] as const satisfies readonly { id: string; label: string; module: SettingsModule }[];
export type SettingsPage = (typeof SETTINGS_PAGES)[number]["id"];

export const SETTINGS_TABS = ["categories", "banks", "switch", "split", "debt", "food", "general"] as const;
export type SettingsTab = (typeof SETTINGS_TABS)[number];

export const isSettingsTab = (value: unknown): value is SettingsTab => typeof value === "string" && (SETTINGS_TABS as readonly string[]).includes(value);
export const isSettingsPage = (value: unknown): value is SettingsPage => typeof value === "string" && SETTINGS_PAGES.some((p) => p.id === value);

/** Links from other places still use the earlier section names; they land on the section that now holds them. */
const LEGACY: Record<string, SettingsTab> = { users: "split", fields: "general", credits: "general" };

/** The section a `?tab=` value means, or the first section when it is missing or unknown. */
export function readSettingsTab(value: unknown): SettingsTab {
  if (isSettingsTab(value)) return value;
  return (typeof value === "string" ? LEGACY[value] : undefined) ?? "categories";
}
