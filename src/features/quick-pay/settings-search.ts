import type { SettingsPage, SettingsTab } from "./settings-tabs";

/** What can be found with the Settings search: each page's settings, and the words people use for them. */
export interface SettingsHit {
  page: SettingsPage;
  tab?: SettingsTab;
  label: string;
  words: string;
}

export const SETTINGS_INDEX: readonly SettingsHit[] = [
  { page: "general", label: "General", words: "general start landing page login name birth dob phone profile theme colour color dark night day light mode timer schedule automatic date time format clock seconds assistant footer mobile logo" },
  { page: "notifications", label: "Notifications", words: "notification notifications pop-up popup sound sounds upload ring ringtone vibrate vibration time phone computer planner todo schedule credit emi debt savings milestones reminders" },
  { page: "widgets", label: "Widgets", words: "widget widgets phone home screen size balance balances bank banks order savings saved left monthly due sleep preview animation" },
  { page: "lock", label: "App Lock", words: "lock unlock fingerprint finger print face biometric security secure privacy private pin pattern hide page pages app phone" },
  { page: "dropdowns", label: "Dropdowns", words: "dropdown dropdowns list lists choices options category categories order drag rearrange rename add edit unit units status statuses names reminders todo planner habits savings calories personal work bills" },
  { page: "quick-entry", tab: "categories", label: "Quick Entry › Categories", words: "category categories keyword auto detect action split debit portal order reorder others" },
  { page: "quick-entry", tab: "banks", label: "Quick Entry › Payment methods", words: "bank banks payment method account folder hide show select all quick switch order" },
  { page: "quick-entry", tab: "switch", label: "Quick Entry › Quick Switch", words: "quick switch sequential order toggle cycle" },
  { page: "quick-entry", tab: "split", label: "Quick Entry › Split", words: "split members people percent preset default manual" },
  { page: "quick-entry", tab: "debt", label: "Quick Entry › Debt", words: "debt columns settled percent" },
  { page: "quick-entry", tab: "food", label: "Quick Entry › Food", words: "food meal price tiffin lunch dinner" },
  { page: "quick-entry", tab: "general", label: "Quick Entry › General", words: "labels fields defaults credits recent list size" },
  { page: "gpay", label: "Transaction History", words: "transaction history gpay edit bulk" },
  { page: "food", label: "Food Tracking", words: "food tracking meal monthly dates" },
  { page: "grocery", label: "Grocery Notes", words: "grocery unit units status purchased pending place shop" },
  { page: "calories", label: "Calories", words: "calories nutrition meal session target protein carbs fat fibre unit library" },
  { page: "sleep", label: "Sleep Tracker", words: "sleep alarm alarms nap quick four buttons bed asleep wake actions double tap hold target check-in mood phone widget home screen" },
  { page: "savings", label: "My Savings", words: "savings goal goals category categories account bank linked credits debits transfers target amount date valid until colour order reorder keyword metrics save to" },
  { page: "calendar", label: "My Calendar", words: "calendar month week agenda sources colours colors" },
  { page: "reminders", label: "Reminders", words: "reminder reminders notification snooze chime sound browser category" },
  { page: "todo", label: "To-Do List", words: "todo to-do task tasks sticky note notes priority colour tilt 3d" },
  { page: "planner", label: "Daily Planner", words: "planner timeline day start end hours activity category reminder" },
  { page: "habits", label: "Challenges", words: "challenge challenges habit habits task streak score days colour category" },
  { page: "scroll", label: "Less Scrolling", words: "scroll scrolling screen time phone limit check-in checkin alternatives instead wind-down night focus timer pomodoro break games reward rewards" },
  { page: "shopping", label: "Shopping Records", words: "shopping cart platform records dates" },
  { page: "credit-portal", label: "Credit Portal", words: "credit portal statement unbilled card cards names add new rename delete limit" },
  { page: "debt", label: "Debt Management", words: "debt hdfc period dates" },
  { page: "monthly-due", label: "Monthly Due", words: "monthly due bills ticks hdfc dates every month always phone widget home screen" },
  { page: "dashboard", label: "Dashboard", words: "dashboard dates filters" },
];

/** Hits for a search: every word typed must appear in the label or the words. */
export function searchSettings(query: string): SettingsHit[] {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return [];
  return SETTINGS_INDEX.filter((h) => {
    const hay = `${h.label} ${h.words}`.toLowerCase();
    return terms.every((t) => hay.includes(t));
  });
}
