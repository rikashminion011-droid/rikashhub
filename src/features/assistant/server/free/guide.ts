import { ALL_NAV_ITEMS } from "@/config/navigation";

/**
 * What the free assistant knows about using the app: short how-to answers for common jobs, and every page in the side menu
 * (from the same list the menu uses, so names and addresses stay right). Links are written [Page](/address).
 */

interface HowTo {
  keys: RegExp;
  answer: string;
}

const HOWTOS: HowTo[] = [
  {
    keys: /\balarms?\b|\bwake me\b/,
    answer:
      "**Setting an alarm**\n- Open [Alarm](/alarms), press **Add alarm**, and choose the time, the days and its sound.\n- When you slide **Need to Sleep** in the app, a small box tells you when the next alarm rings, or offers to set one.",
  },
  {
    keys: /\b(read|reading|add|import|upload|open|unlock|listen)\b.*\b(books?|pdfs?|epubs?|novels?)\b|\breading lounge\b|\bread aloud\b|\bbook (pages?|library)\b/,
    answer:
      "**Reading a book**\n- Open [My Library](/reading) and press **Add books** for a PDF, EPUB or TXT file.\n- Open the book and choose which pages are open: one page at a time, chapter by chapter, only some pages, or the whole book. Choose also if Read Aloud and the AI companion are on.\n- Select a word for its meaning and Tamil. Saved words are in [Vocabulary](/reading/vocabulary).\n- When you close the book, you can set a reminder for the next time.\n- Speed, voices and colours are in [Reading Settings](/reading/settings).",
  },
  {
    keys: /\bfinger ?prints?\b|\bbiometrics?\b|\bapp lock\b|\block\b.*\b(app|pages?)\b/,
    answer:
      "**Locking with your fingerprint**\n- In the Android app, open [Settings › App Lock](/quick-pay/settings?page=lock).\n- Tick **Lock the whole app**, or only the pages you want, and choose when it asks again.\n- Press **Save changes** and confirm with your fingerprint. Your phone's PIN or pattern also works.",
  },
  {
    keys: /\bbulk\b|\bmany (payments|transactions|entries) at once\b|\bseveral (payments|transactions)\b/,
    answer:
      "**Adding many payments at once**\n- Open [Transaction History](/quick-pay/transactions) and tap the **Add Bulk Transaction** button in the toolbar, or go straight to [Add Bulk](/quick-pay/transactions/bulk).\n- Fill one row per payment (date, amount, bank, category, reason) and press **Save**. Unsaved rows stay in **Draft**.\n- For meals, use [Add Bulk Meals](/food/bulk).",
  },
  {
    keys: /\b(export|download)\b.*\b(transactions?|payments?|history)\b|\b(transactions?|payments?|history)\b.*\b(export|download)\b/,
    answer:
      "**Exporting transactions**\n- Open [Transaction History](/quick-pay/transactions), set the month or dates and any filters.\n- Tap **Export** in the toolbar for Excel or PDF, or **Export Report** for a fuller report.\n- Or ask me here, e.g. \"Excel report of this month's transactions\", and download it from the chat.",
  },
  {
    keys: /\bgpay|google pay\b/,
    answer: "**Importing Google Pay transactions**\n- Open [Transaction History](/quick-pay/transactions) and tap **Import** in the toolbar, then **Import GPay transactions**.\n- Pick the file you downloaded from Google Pay and check the rows before saving.",
  },
  {
    keys: /\b(import|upload)\b.*\b(bank )?statements?\b|\bbank statements?\b/,
    answer: "**Importing bank statements**\n- Open [Bank Statement](/bank-statement) and tap **Import bank statements**.\n- You can pick several files at once; each bank's rows are shown together in date order and can be linked to your entries.",
  },
  {
    keys: /\b(add|record|enter|log|create|make)\b.*\b(payment|expense|transaction|debit|credit|income|salary|spend)\b|\bquick entry\b/,
    answer:
      "**Recording a payment**\n- Open [Quick Entry](/quick-pay) and use **Payment Entry**.\n- Choose debit (money out) or credit (money in), type the amount, pick the bank and category, add a reason, and the people to split with if any.\n- Save. It is saved for today and shows in [Transaction History](/quick-pay/transactions).\n- For an earlier day, use **Add Transaction** in Transaction History, which asks for the date.",
  },
  {
    keys: /\b(add|record|enter|log)\b.*\b(food|meal|tiffin|breakfast|lunch|dinner)\b|\bfood entry\b/,
    answer:
      "**Recording food**\n- Open [Quick Entry](/quick-pay) and switch to **Food Entry**.\n- Pick the meal and amount, then save. It is saved for today.\n- Each day's meals are in [Monthly Food Tracking](/food), where you can also fill in another day. For a whole month at once use [Add Bulk Meals](/food/bulk).",
  },
  {
    keys: /\b(track|record|log|add|use)\b.*\b(sleep|bed ?time|wake)\b|\bsleep (buttons?|tracker)\b/,
    answer:
      "**Tracking sleep**\n- Open [Sleep Tracker](/sleep), or on a phone the **Sleep** tab of [Quick Entry](/quick-pay).\n- Tap the buttons as it happens: **Going to Bed**, **Fell Asleep**, **Woke Up** (in the night), **Back to Sleep**, **Final Wake Up**, **Out of Bed**.\n- Last night, the week chart and Sleep History are worked out from those taps.",
  },
  {
    keys: /\b(categor(y|ies)|banks?|accounts?|people|persons?|users?)\b.*\b(add|edit|change|rename|delete|remove|manage|settings?)\b|\b(add|edit|change|rename|delete|remove|manage)\b.*\b(categor(y|ies)|banks?|accounts?|people)\b/,
    answer:
      "**Banks, categories and people**\n- Open [Settings](/quick-pay/settings). Banks, categories, people, fields, Split and Credits Added each have their own part.\n- Changes there show up in Quick Entry, Transaction History and the reports.",
  },
  {
    keys: /\bsplit\b|\bowes? me\b|\bdebt\b/,
    answer:
      "**Splitting and debts**\n- When you record a payment in [Quick Entry](/quick-pay), add the people to split it with.\n- [Debt Management](/debt) then shows what each person owes, what they have paid and what remains.\n- Split rules are in [Settings](/quick-pay/settings).",
  },
  {
    keys: /\b(savings? )?goals?\b|\bsavings?\b/,
    answer: "**Savings goals**\n- Open [My Savings](/savings) and add a goal with its target amount and date.\n- Goals are linked to your bank accounts and counted from the money that comes in; each shows progress and the amount needed each month.",
  },
  {
    keys: /\b(schedules?|appointments?)\b/,
    answer: "**My Schedule**\n- Open [My Schedule](/schedule) and press Add: a title, date, time, notes, reminder and how important it is.\n- It can repeat, with weekdays or single dates left out. Switch between Monthly, Weekly and Daily, and press a day to see what is on it.",
  },
  {
    keys: /\breminders?\b/,
    answer: "**Reminders**\n- Open [Reminders](/reminders) to add one with a date and time; it can repeat and be snoozed.\n- Reminders also appear in [My Calendar](/calendar) and the [Daily Planner](/planner).",
  },
  {
    keys: /\b(tasks?|to-?dos?)\b/,
    answer: "**Tasks**\n- Open [To-Do List](/todo) to add tasks as sticky notes with a date, priority and category.\n- They also appear in the [Daily Planner](/planner) and [My Calendar](/calendar).",
  },
  {
    keys: /\b(scroll(ing)?|screen ?time|focus|pomodoro|break games?|wind ?down)\b/,
    answer: "**Scrolling less**\n- Press the timer button on any task in [To-Do List](/todo) or [Daily Planner](/planner) to start a focus round.\n- [Break](/break) has over 100 small games.\n- Limits, check-ins, phone-down time and rewards are in [Settings › Less Scrolling](/quick-pay/settings?page=scroll).",
  },
  {
    keys: /\b(documents?|aadhaa?r|pan card|cards? number)\b/,
    answer: "**Document Saver**\n- Open [Document Saver](/documents), make a category (Cards, Insurance, Aadhaar…) with the details it should hold, then add documents with pictures or PDFs.\n- A detail marked Hidden is locked with your PIN on your own device; nobody can read it without the PIN, and a forgotten PIN cannot be recovered.",
  },
  {
    keys: /\b(milestones?|bucket ?list)\b/,
    answer: "**Milestones**\n- Open [Milestones](/milestones), make a folder (folders can hold folders), then add goals with a type, a finish-by date and steps.\n- A challenge can be added too: completing it completes its goal.",
  },
  {
    keys: /\bhabits?\b/,
    answer: "**Challenges**\n- Open [Challenges](/habits) and press Add Challenge: pick the number of days (7, 21, 30, 100…) and any weekdays to leave out.\n- Add tasks with New Task and tick them (or write a note) day by day; each task and challenge gets a streak score out of 100.",
  },
  {
    keys: /\b(side ?menu|side navigator|sidebar|menu)\b/,
    answer: "**The side menu**\n- Tap the pencil button at the top of the side menu to rearrange, rename or hide pages and sections.\n- **Assistant**, near the bottom, shows or hides the bot button.",
  },
  {
    keys: /\b(assistant|chat ?bot|bot|this chat)\b/,
    answer:
      "**This assistant**\n- Turn it on or off with **Assistant** in the side menu.\n- Drag the round bot button anywhere; it stays there. Double-click it to send it back to the corner.\n- Ask about spending, food, shopping, dues, sleep, savings or tasks, or ask for a report as Excel, PDF, CSV and more.",
  },
  {
    keys: /\bpassword\b|\bsign ?out\b|\blog ?out\b/,
    answer: "**Password and account**\n- Open [User](/user) to change your password and see your account.\n- Sign out from your name at the top right.",
  },
  {
    keys: /\b(suspend|role|roles|admin|vip|users? list)\b/,
    answer: "**Users (admins only)**\n- Open [User](/user). Admins see every account with its ID, can set the role (Admin, VIP or User) and suspend or open an account.\n- Each user sees only their own records; a new user starts empty.",
  },
  {
    keys: /\b(shopping record|purchase)\b/,
    answer: "**Shopping records**\n- Open [Shopping Records](/shopping), pick the platform (shop) and add the purchase with its amount, items and photos.\n- Things you still plan to buy go in the [Shopping Cart](/shopping-cart).",
  },
];

const PAGES = ALL_NAV_ITEMS.map((p) => {
  const words = p.title.toLowerCase().replace(/^my /, "");
  const escaped = words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return { title: p.title, href: p.href, description: p.description, words, re: new RegExp(`\\b${escaped}\\b`) };
});

/** A how-to answer, or the page the question names. */
export function guideAnswer(raw: string): string | null {
  const howto = HOWTOS.find((h) => h.keys.test(raw));
  if (howto) return howto.answer;
  const page = PAGES.filter((p) => p.re.test(raw)).sort((a, b) => b.words.length - a.words.length)[0];
  return page ? `**${page.title}**\n${page.description}\n\nOpen it: [${page.title}](${page.href})` : null;
}

/** The page a question names, if any (for "what is Monthly Due"). */
export function namesPage(raw: string): boolean {
  return PAGES.some((p) => p.re.test(raw));
}

export const PAGE_LIST = PAGES.map((p) => `[${p.title}](${p.href})`).join(" · ");
