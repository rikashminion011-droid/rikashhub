import {
  AlarmClock,
  BarChart3,
  Bell,
  BookOpen,
  BookHeart,
  NotebookPen,
  CalendarCheck2,
  CalendarDays,
  CalendarRange,
  Flame,
  Gamepad2,
  ListTodo,
  Sprout,
  CalendarClock,
  CreditCard,
  FileLock2,
  Flag,
  HandCoins,
  Settings2,
  LayoutDashboard,
  PiggyBank,
  ShoppingBag,
  ShoppingBasket,
  ShoppingCart,
  History,
  Landmark,
  Languages,
  LibraryBig,
  MessagesSquare,
  NotebookText,
  SlidersHorizontal,
  Moon,
  ReceiptText,
  UserRound,
  UtensilsCrossed,
  Zap,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  title: string;
  href: string;
  icon: LucideIcon;
  description: string;
  /** What the module will do. Shown on the module page until it is built. */
  planned: string[];
}

/** The nine modules, in sidebar order. */
export const NAV_ITEMS: readonly NavItem[] = [
  {
    title: "Dashboard",
    href: "/dashboard",
    icon: LayoutDashboard,
    description: "Your whole financial picture at a glance.",
    planned: [
      "Income, expenses, savings, debt, card dues, EMIs and available balance",
      "Spending trends, category breakdown and repayment progress",
      "Date filters from today to all time, all calculated from your records",
    ],
  },
  {
    title: "Credit Portal",
    href: "/credit-cards",
    icon: CreditCard,
    description: "Unbilled transactions and statements of each credit portal.",
    planned: [],
  },
  {
    title: "Monthly Due",
    href: "/monthly-due",
    icon: CalendarClock,
    description: "Every bill and EMI due this month, in one place.",
    planned: [
      "Rent, utilities, subscriptions, insurance, EMIs and card bills",
      "Recurring dues generated automatically, with partial payments",
      "Calendar and list views with reminders",
    ],
  },
  {
    title: "Shopping Records",
    href: "/shopping",
    icon: ShoppingBag,
    description: "Purchases by shopping platform, with images, recipients and items.",
    planned: [],
  },
  {
    title: "Shopping Cart",
    href: "/shopping-cart",
    icon: ShoppingCart,
    description: "What you plan to buy, by month and category, with product links.",
    planned: [],
  },
  {
    title: "Debt Management",
    href: "/debt",
    icon: HandCoins,
    description: "What each person owes from splits, what they have paid and what remains.",
    planned: [],
  },
  {
    title: "Milestones",
    href: "/milestones",
    icon: Flag,
    description: "Folders of goals: trips, purchases, appointments, bucket lists and challenges, with steps, a finish-by date and when each was completed.",
    planned: [],
  },
  {
    title: "My Savings",
    href: "/savings",
    icon: PiggyBank,
    description: "Savings goals linked to your bank accounts, counted automatically from the money that comes in.",
    planned: [],
  },
];

/** The Quick Pay group, shown under the nine modules. */
export const QUICK_PAY_ITEMS: readonly NavItem[] = [
  {
    title: "Quick Entry",
    href: "/quick-pay",
    icon: Zap,
    description: "Record a credit or debit in seconds.",
    planned: [],
  },
  {
    title: "Transaction History",
    href: "/quick-pay/transactions",
    icon: ReceiptText,
    description: "Every Quick Pay entry, with filters, balances and export.",
    planned: [],
  },
  {
    title: "Credit History",
    href: "/credit-history",
    icon: History,
    description: "How each credited amount is used by debits: used, remaining and the debits behind it.",
    planned: [],
  },
  {
    title: "Bank Statement",
    href: "/bank-statement",
    icon: Landmark,
    description: "Import your bank statements and see every bank's rows together, in date order.",
    planned: [],
  },
  {
    title: "Settings",
    href: "/quick-pay/settings",
    icon: Settings2,
    description: "Users, banks, categories, fields, Split and Credits Added in one place.",
    planned: [],
  },
];

/** Monthly Food Tracking, in its own group under Quick Pay. */
export const FOOD_ITEMS: readonly NavItem[] = [
  {
    title: "Monthly Food Tracking",
    href: "/food",
    icon: UtensilsCrossed,
    description: "Meals saved from Quick Entry, day by day, with prices and Meal Records.",
    planned: [],
  },
  {
    title: "Grocery Notes",
    href: "/grocery",
    icon: ShoppingBasket,
    description: "Each month's grocery list: quantities, rates, where to buy and what is bought.",
    planned: [],
  },
  {
    title: "Calories",
    href: "/calories",
    icon: Flame,
    description: "Calories and nutrition by meal, from your own food library, with daily totals and targets.",
    planned: [],
  },
];

/** Sleep Tracker, Alarm and Break, in their own group beside Monthly Food Tracking. */
export const SLEEP_ITEMS: readonly NavItem[] = [
  {
    title: "Sleep Tracker",
    href: "/sleep",
    icon: Moon,
    description: "When you slept and woke, how long you slept, and the week at a glance.",
    planned: [],
  },
  {
    title: "Alarm",
    href: "/alarms",
    icon: AlarmClock,
    description: "Every alarm with its own days and sound, Quick Naps, and whether you woke up on time.",
    planned: [],
  },
  {
    title: "Break",
    href: "/break",
    icon: Gamepad2,
    description: "Small games for a short break instead of scrolling, with a daily time limit.",
    planned: [],
  },
];

/** Planning pages, in their own group. */
export const PLANNER_ITEMS: readonly NavItem[] = [
  { title: "My Calendar", href: "/calendar", icon: CalendarRange, description: "Everything with a date in one calendar: reminders, tasks, plans, habits, meals, sleep, savings and bills.", planned: [] },
  { title: "My Schedule", href: "/schedule", icon: CalendarCheck2, description: "Your appointments and plans in a monthly, weekly or daily calendar, with repeats, exception days and reminders.", planned: [] },
  { title: "Daily Planner", href: "/planner", icon: CalendarDays, description: "Plan each day on a timeline, with your tasks and reminders beside it.", planned: [] },
  { title: "To-Do List", href: "/todo", icon: ListTodo, description: "Tasks as sticky notes, by date, priority and category.", planned: [] },
  { title: "Reminders", href: "/reminders", icon: Bell, description: "Reminders that pop up on time, with snooze and repeats.", planned: [] },
  { title: "My Personal Diary", href: "/diary", icon: BookHeart, description: "Your diaries on a shelf: ruled pages that turn, each diary with its own password if you like.", planned: [] },
  { title: "Document Saver", href: "/documents", icon: FileLock2, description: "Your cards, IDs and papers in categories of your own, with pictures, files and details hidden behind a PIN.", planned: [] },
  { title: "Quick Notes", href: "/notes", icon: NotebookPen, description: "Notes with fonts, colours, lists and tick boxes; notes with the same title are kept together.", planned: [] },
  { title: "Challenges", href: "/habits", icon: Sprout, description: "Challenges (21 days, 30 days…) with their tasks day by day, and a streak score out of 100.", planned: [] },
];

/** AI Reading Lounge, under its own heading. */
export const READING_ITEMS: readonly NavItem[] = [
  { title: "My Library", href: "/reading", icon: LibraryBig, description: "Your PDF, EPUB and TXT books on a shelf, with how far you have read each.", planned: [] },
  { title: "Continue Reading", href: "/reading/continue", icon: BookOpen, description: "The book you are in, your bookmarks and highlights, and what you read each day.", planned: [] },
  { title: "AI Companion", href: "/reading/companion", icon: MessagesSquare, description: "Talk about your book by voice or text. It knows only the pages you have reached.", planned: [] },
  { title: "Vocabulary", href: "/reading/vocabulary", icon: Languages, description: "The words you saved, with meaning, Tamil, synonyms and examples.", planned: [] },
  { title: "Reading Journal", href: "/reading/journal", icon: NotebookText, description: "Favourite quotes, thoughts and chapter reflections.", planned: [] },
  { title: "Reading Analytics", href: "/reading/analytics", icon: BarChart3, description: "Reading time, streaks, pages, books and words, month by month.", planned: [] },
  { title: "Reading Settings", href: "/reading/settings", icon: SlidersHorizontal, description: "How pages unlock, the reading voice, the companion and how the page looks.", planned: [] },
];

/** Shown below the modules, under "Account". */
export const ACCOUNT_ITEM: NavItem = {
  title: "User",
  href: "/user",
  icon: UserRound,
  description: "Your account, your password and the people you add expenses for.",
  planned: [],
};

/** Every page that can appear in the side navigator, in its built-in order. The page address is its identity. */
export const ALL_NAV_ITEMS: readonly NavItem[] = [...NAV_ITEMS, ...QUICK_PAY_ITEMS, ...FOOD_ITEMS, ...SLEEP_ITEMS, ...PLANNER_ITEMS, ...READING_ITEMS, ACCOUNT_ITEM];
const ALL_ITEMS = ALL_NAV_ITEMS;

/** The item for a path. When several match (/quick-pay and /quick-pay/transactions) the most specific one wins. */
export function findNavItem(pathname: string): NavItem | undefined {
  return ALL_ITEMS.filter((item) => pathname === item.href || pathname.startsWith(`${item.href}/`)).sort(
    (a, b) => b.href.length - a.href.length,
  )[0];
}
