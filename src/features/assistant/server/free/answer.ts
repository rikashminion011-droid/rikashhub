import { buildReport, type ReportContent, type ReportFile, type ReportFormat } from "../../report";
import type { Lookups } from "../lookups";
import { PAGE_LIST, guideAnswer, namesPage } from "./guide";
import { addDays, combine, rangeLabel, readQuestion, type Period, type Question, type Topic } from "./understand";

/**
 * The free assistant: answers from the user's own records with no AI service. It reads the question, asks one short
 * question back when something it needs is missing (which period, which report, which file type), then looks the figures
 * up and writes the answer, or makes the report file.
 */

export interface FreeReply {
  reply: string;
  files: ReportFile[];
  /** Tap-to-answer buttons shown under the reply. */
  choices: string[];
}

export interface NameLists {
  categories: string[];
  banks: string[];
}

export interface FreeInput {
  messages: { role: "user" | "assistant"; content: string }[];
  today: string;
  lookups: Lookups;
  /** The user's category and bank names, to spot "petrol" or "Canara" in a question. */
  names: () => Promise<NameLists>;
}

interface Asked extends Question {
  category?: string;
  bank?: string;
}

interface Built {
  text: string;
  content: ReportContent;
  follow: string[];
}

// ───────────── Formatting ─────────────

const INR0 = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const INR2 = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const inr = (rupees: number) => (Number.isInteger(rupees) ? INR0 : INR2).format(rupees);
const hm = (minutes: number | null | undefined) => (minutes === null || minutes === undefined ? "–" : `${Math.floor(minutes / 60)}h ${String(Math.round(minutes % 60)).padStart(2, "0")}m`);
const cell = (v: string | number | null | undefined) => (v === null || v === undefined || v === "" ? "–" : String(v).replace(/\|/g, "/").replace(/\s+/g, " ").slice(0, 60));
const table = (head: string[], rows: (string | number | null | undefined)[][]) => [`| ${head.join(" | ")} |`, `| ${head.map(() => "---").join(" | ")} |`, ...rows.map((r) => `| ${r.map(cell).join(" | ")} |`)].join("\n");
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const FORMAT_NAMES: Record<ReportFormat, string> = { xlsx: "Excel", pdf: "PDF", csv: "CSV", html: "HTML", md: "Markdown", json: "JSON", txt: "text" };

// ───────────── Choices ─────────────

const STARTERS = ["How much did I spend this month?", "Food last month", "How did I sleep this week?", "Excel report of this month's transactions", "How do I add a bulk transaction?"];
const PERIODS = ["This month", "Last month", "Last 7 days", "This year", "Custom dates"];
const SLEEP_PERIODS = ["Last night", "Last 7 nights", "This month", "Last month", "Custom dates"];
const FILE_TYPES = ["Excel", "PDF", "CSV", "Just show it here"];
const REPORT_KINDS = ["Spending report", "All transactions report", "Food report", "Shopping report", "Credit cards report", "Sleep report", "Dues and debts report"];
const TOPIC_NAMES: Record<Topic, string> = { spending: "spending", transactions: "payments", food: "food", shopping: "shopping", cards: "credit cards", dues: "dues and debts", sleep: "sleep", savings: "savings goals", tasks: "tasks" };
/** Other periods to offer after an answer that used a default one. */
const OTHER_PERIODS = (topic: Topic) => (topic === "sleep" ? ["Last 7 nights", "This month"] : ["Last month", "This year"]);

const reply = (text: string, choices: string[] = []): FreeReply => ({ reply: text, files: [], choices });

// ───────────── Reading the conversation ─────────────

/** The first line ends with "?" when the assistant asked something back. */
const askedBack = (content: string) => content.split("\n")[0]!.trim().endsWith("?");

/** The latest question, with the earlier messages it answers ("This month" after "Which period?"). */
function gather(messages: FreeInput["messages"], today: string): Question {
  let i = messages.length - 1;
  let q = readQuestion(messages[i]!.content, today);
  for (let hops = 0; hops < 3 && i >= 2; hops++) {
    if (messages[i - 1]!.role !== "assistant" || !askedBack(messages[i - 1]!.content) || messages[i - 2]!.role !== "user") break;
    const before = readQuestion(messages[i - 2]!.content, today);
    // A new question about something else starts afresh.
    if (q.topic && before.topic && q.topic !== before.topic) break;
    q = combine(before, q);
    i -= 2;
  }
  return followUp(messages, i, q, today);
}

/**
 * A short follow-up to an answer keeps what it doesn't change: "and last month?" after a spending answer is spending
 * last month; "what about food?" after "spending this month" is food this month.
 */
function followUp(messages: FreeInput["messages"], i: number, q: Question, today: string): Question {
  if (i < 2 || messages[i - 1]!.role !== "assistant" || askedBack(messages[i - 1]!.content) || messages[i - 2]!.role !== "user") return q;
  if (q.greeting || q.thanks || q.help || q.howto) return q;
  const short = q.raw.split(" ").length <= 6 || /^(and|what about|how about|same for|also|then|ok and|now)\b/.test(q.raw);
  if (!short) return q;
  const before = readQuestion(messages[i - 2]!.content, today);
  if (!before.topic) return q;
  if (!q.topic && (q.period || q.focus || q.report || q.format || q.type)) {
    return { ...combine(before, q), report: Boolean(q.report || q.format), format: q.format, inline: q.inline };
  }
  if (q.topic && !q.period && before.period) return { ...q, period: before.period };
  return q;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const GENERIC = new Set(["other", "others", "misc", "general", "none", "default", "main"]);
function findName(list: string[], raw: string): string | undefined {
  return list
    .filter((n) => n.trim().length >= 3 && !GENERIC.has(n.trim().toLowerCase()))
    .sort((a, b) => b.length - a.length)
    .find((n) => new RegExp(`(^|[^a-z0-9])${escape(n.trim().toLowerCase())}($|[^a-z0-9])`).test(raw));
}

// ───────────── The answer ─────────────

export async function answerFree(input: FreeInput): Promise<FreeReply> {
  const { today, lookups: L } = input;
  const q: Asked = gather(input.messages, today);

  if (q.thanks && !q.topic && !q.period && !q.report) return reply("You're welcome! Ask me anything else about your records.", STARTERS.slice(0, 3));
  if ((q.greeting || q.help) && !q.topic && !q.report && !q.howto) {
    return reply(
      "Hi! I can answer from your own records and help with the app's pages.\n- **Money:** spending, income, categories, banks, biggest expenses, any payment\n- **Food, shopping, credit cards, dues and debts, sleep, savings goals, tasks**\n- **Reports** as Excel, PDF, CSV, HTML (opens in Word), Markdown, JSON or text\n- **How-to:** ask how to do something, like adding a bulk transaction\nAdd a period like \"this month\" or \"last week\"; if something is missing I'll ask.",
      STARTERS,
    );
  }

  if (q.howto || (q.asksHow && namesPage(q.raw))) {
    const guide = guideAnswer(q.raw);
    if (guide) return reply(guide);
    if (!q.topic) return reply(`I don't have steps for that yet. These are the app's pages:\n${PAGE_LIST}`);
  }

  // Category and bank names the user has set up ("petrol", "Canara").
  if (!q.topic || q.topic === "spending" || q.topic === "transactions") {
    const names = await input.names();
    q.category = findName(names.categories, q.raw) ?? findName(names.categories, q.said ?? "");
    q.bank = q.category ? undefined : (findName(names.banks, q.raw) ?? findName(names.banks, q.said ?? ""));
    const named = (q.category ?? q.bank)?.toLowerCase();
    if (named && q.text && (named.includes(q.text) || q.text.includes(named))) q.text = undefined;
    if ((q.category || q.bank) && !q.topic) q.topic = "spending";
  }

  if (!q.topic) {
    if (q.customDates) return reply("Which dates?\nType them like 1 Nov to 15 Nov, or 2026-11-01 to 2026-11-15.");
    if (q.report) return reply("Which report would you like?\nPick one below, or type it (for example \"sleep report\").", REPORT_KINDS);
    if (q.period) return reply(`What would you like to see for ${q.period.name}?`, ["Spending", "Payments", "Food", "Shopping", "Sleep", "Dues and debts"]);
    const guide = guideAnswer(q.raw);
    if (guide) return reply(guide);
    return reply(
      "I'm not sure what you're asking.\nAsk about spending, payments, food, shopping, credit cards, dues and debts, sleep, savings goals or tasks, in English or Tamil, with a period like \"this month\", or ask how to do something in the app.",
      STARTERS,
    );
  }

  // Which period. Dues and cards default to this month, tasks to the coming week; savings goals need none. A question
  // for a figure ("how much did I spend", "evlo selavu") means this month (last night for sleep), and says so.
  let p = q.period;
  let defaulted = false;
  const thisMonth = { from: `${today.slice(0, 8)}01`, to: today, name: `this month (${rangeLabel(`${today.slice(0, 8)}01`, today)})`, phrase: "this month" };
  if (!p && q.asksData && !q.report && !q.customDates && q.topic !== "savings" && q.topic !== "tasks" && q.topic !== "dues" && q.topic !== "cards") {
    p = q.topic === "sleep" ? { from: today, to: today, name: `last night (${rangeLabel(today, today)})`, phrase: "last night" } : thisMonth;
    defaulted = true;
  }
  if (!p) {
    if (q.topic === "dues" || q.topic === "cards") p = thisMonth;
    else if (q.topic === "tasks") p = { from: today, to: addDays(today, 6), name: `today and the next 6 days (${rangeLabel(today, addDays(today, 6))})`, phrase: "next 7 days" };
    else if (q.topic !== "savings") {
      if (q.customDates) return reply("Which dates?\nType them like 1 Nov to 15 Nov, or 2026-11-01 to 2026-11-15.");
      return reply(`Which period should I use for your ${TOPIC_NAMES[q.topic]}?`, q.topic === "sleep" ? SLEEP_PERIODS : PERIODS);
    }
  }
  if (q.report && !q.inline && !q.format) {
    return reply("Which file type would you like?\nExcel, PDF and CSV are the usual ones; HTML (opens in Word), Markdown, JSON and text work too.", FILE_TYPES);
  }

  const period = p ?? { from: today, to: today, name: "", phrase: "" };
  const built = await build(q, L, period, Boolean(q.report && !q.inline));
  if (defaulted) built.follow = [...new Set([...built.follow, ...OTHER_PERIODS(q.topic).map((x) => `${capital(TOPIC_NAMES[q.topic!])}, ${x.toLowerCase()}`)])].slice(0, 5);
  if (!q.report || q.inline || !q.format) return reply(built.text, built.follow);

  const file = await buildReport(built.content, q.format, today);
  const rows = built.content.rows.length;
  const word = q.word ? "\nWord files can't be made here, so this is an HTML file: it opens in Word, and you can save it as .docx from there." : "";
  return {
    reply: `Here's your **${FORMAT_NAMES[q.format]}** file: **${built.content.title}** (${plural(rows, "row")}).${word}\nTap **Download** below to save it.`,
    files: [file],
    choices: [],
  };
}

async function build(q: Asked, L: Lookups, p: Period, forFile: boolean): Promise<Built> {
  switch (q.topic) {
    case "food":
      return food(L, p);
    case "shopping":
      return shopping(L, p);
    case "cards":
      return cards(L, p);
    case "dues":
      return dues(q, L, p);
    case "sleep":
      return sleep(L, p);
    case "savings":
      return savings(L);
    case "tasks":
      return tasks(q, L, p);
    default:
      return q.topic === "transactions" || q.category || q.bank || q.text || q.minRupees !== undefined || q.maxRupees !== undefined || (forFile && q.focus !== "categories" && q.focus !== "banks")
        ? payments(q, L, p, forFile)
        : spending(q, L, p);
  }
}

// ───────────── Money ─────────────

async function spending(q: Asked, L: Lookups, p: Period): Promise<Built> {
  const o = await L.moneyOverview({ from: p.from, to: p.to });
  const ph = p.phrase;
  const follow = [`By category, ${ph}`, `Biggest expenses, ${ph}`, `Excel report of spending, ${ph}`];
  const categoryRows = o.byCategory.map((c) => [c.name, c.rupees, c.percent, c.payments, c.previousPeriodRupees]);
  const content: ReportContent = {
    title: `Spending by ${q.focus === "banks" ? "bank" : "category"}, ${rangeLabel(p.from, p.to)}`,
    summary: [
      { label: "Period", value: rangeLabel(p.from, p.to) },
      { label: "Money out", value: inr(o.moneyOut) },
      { label: "Money in", value: inr(o.moneyIn) },
      { label: "Left over", value: inr(o.leftOver) },
    ],
    columns: [q.focus === "banks" ? "Bank" : "Category", "Spent (₹)", "Share %", "Payments", "Period before (₹)"],
    rows: q.focus === "banks" ? o.byBank.map((c) => [c.name, c.rupees, c.percent, c.payments, c.previousPeriodRupees]) : categoryRows,
  };
  if (o.transactions === 0) return { text: `No payments were recorded for ${p.name}.`, content, follow: ["Spending last month", "Spending this year"] };

  const head = `**Spending, ${p.name}**`;
  const before = o.previousPeriod;
  const change = before && before.moneyOut > 0 ? Math.round(((o.moneyOut - before.moneyOut) / before.moneyOut) * 100) : null;
  const compare = before && change !== null ? `\n- Period before (${rangeLabel(before.from, before.to)}): spent ${inr(before.moneyOut)}, so this is ${change === 0 ? "the same" : `${Math.abs(change)}% ${change > 0 ? "more" : "less"}`}` : "";

  if (q.focus === "categories") {
    return { text: `${head}\nSpent ${inr(o.moneyOut)} in all.\n\n${table(["Category", "Spent", "Share"], o.byCategory.slice(0, 15).map((c) => [c.name, inr(c.rupees), `${c.percent}%`]))}`, content, follow: [`By bank, ${ph}`, `Excel report of spending by category, ${ph}`] };
  }
  if (q.focus === "banks") {
    return { text: `${head}\nSpent ${inr(o.moneyOut)} in all.\n\n${table(["Bank", "Spent", "Share"], o.byBank.slice(0, 15).map((c) => [c.name, inr(c.rupees), `${c.percent}%`]))}`, content, follow: [`By category, ${ph}`, `Excel report of spending by bank, ${ph}`] };
  }
  if (q.focus === "biggest") {
    const list = o.biggestExpenses.map((t, i) => `${i + 1}. **${inr(t.rupees)}** on ${rangeLabel(t.date, t.date)}: ${t.what || "no reason typed"}${t.category ? ` (${t.category})` : ""}`).join("\n");
    return { text: `**Biggest expenses, ${p.name}**\n${list || "None."}`, content, follow: [`By category, ${ph}`, `Excel report of spending, ${ph}`] };
  }
  if (q.focus === "income" || q.type === "credit") {
    const credits = await L.findTransactions({ from: p.from, to: p.to, type: "credit", limit: 5 });
    const list = credits.rows.map((t) => [t.date ? rangeLabel(t.date, t.date).replace(/ \d{4}$/, "") : "–", inr(t.rupees), t.reason || t.category || t.bank]);
    return { text: `**Money in, ${p.name}**\nReceived **${inr(o.moneyIn)}** in ${plural(credits.matches, "credit")}. Spent ${inr(o.moneyOut)}, so ${o.leftOver < 0 ? `${inr(-o.leftOver)} more went out than came in` : `${inr(o.leftOver)} is left over`}.${list.length ? `\n\nLatest credits:\n${table(["Date", "Amount", "What"], list)}` : ""}`, content, follow: [`Spending, ${ph}`, `Excel report of credits, ${ph}`] };
  }
  if (q.focus === "average") {
    return {
      text: `${head}\n- Average spend a day: **${inr(o.averageSpendPerDay)}** over ${plural(o.period.days, "day")}\n${o.biggestDay ? `- Costliest day: ${rangeLabel(o.biggestDay.date, o.biggestDay.date)}, ${inr(o.biggestDay.rupees)}\n` : ""}\n${table(["Weekday", "Spent"], o.byWeekday.map((w) => [w.day, inr(w.rupees)]))}`,
      content,
      follow,
    };
  }
  const top = o.byCategory.slice(0, 5).map((c) => [c.name, inr(c.rupees), `${c.percent}%`]);
  const biggest = o.biggestExpenses[0];
  const leftOver =
    o.leftOver < 0
      ? `Spent ${inr(-o.leftOver)} more than came in`
      : `Left over: ${inr(o.leftOver)}${o.keptPercentOfMoneyIn !== null && o.keptPercentOfMoneyIn !== undefined && o.moneyIn > 0 ? ` (${o.keptPercentOfMoneyIn}% of money in kept)` : ""}`;
  return {
    text: `${head}\n- Spent: **${inr(o.moneyOut)}** (${inr(o.averageSpendPerDay)} a day)\n- Received: ${inr(o.moneyIn)}\n- ${leftOver}${compare}${top.length ? `\n\nTop categories:\n${table(["Category", "Spent", "Share"], top)}` : ""}${biggest ? `\n\nBiggest expense: ${inr(biggest.rupees)} on ${rangeLabel(biggest.date, biggest.date)}, ${biggest.what || "no reason typed"}.` : ""}`,
    content,
    follow,
  };
}

async function payments(q: Asked, L: Lookups, p: Period, forFile: boolean): Promise<Built> {
  const type = q.topic === "transactions" && !q.category && !q.bank && !q.text ? "any" : (q.type ?? "any");
  const r = await L.findTransactions({ from: p.from, to: p.to, type, category: q.category, bank: q.bank, text: q.text, minRupees: q.minRupees, maxRupees: q.maxRupees, limit: forFile ? 500 : 10 });
  const filters = [q.category && `in ${q.category}`, q.bank && `from ${q.bank}`, q.text && `matching "${q.text}"`, q.minRupees !== undefined && `above ${inr(q.minRupees)}`, q.maxRupees !== undefined && `below ${inr(q.maxRupees)}`].filter(Boolean).join(", ");
  const kind = type === "debit" ? "Payments out" : type === "credit" ? "Money in" : "Payments";
  const what = `${kind}${filters ? ` ${filters}` : ""}`;
  const ph = p.phrase;
  const again = [q.category && `in ${q.category}`, q.bank && `from ${q.bank}`, q.text && `matching ${q.text}`].filter(Boolean).join(" ");
  const content: ReportContent = {
    title: `${what}, ${rangeLabel(p.from, p.to)}`,
    summary: [
      { label: "Period", value: rangeLabel(p.from, p.to) },
      { label: "Payments", value: String(r.matches) },
      { label: "Money out", value: inr(r.totalDebits) },
      { label: "Money in", value: inr(r.totalCredits) },
    ],
    columns: ["Date", "Time", "Type", "Amount (₹)", "Category", "Bank", "Reason", "Details"],
    rows: r.rows.map((t) => [t.date, t.time, t.type, t.rupees, t.category, t.bank, t.reason, t.details]),
    notes: r.matches > r.shown ? `The newest ${r.shown} of ${r.matches} payments are listed; ask for a shorter period for the rest.` : undefined,
  };
  if (r.matches === 0) return { text: `No ${what.toLowerCase()} for ${p.name}.${q.text ? " Try another word or a longer period." : ""}`, content, follow: q.text || q.category || q.bank ? [] : ["Spending last month"] };
  if (forFile) {
    const o = await L.moneyOverview({ from: p.from, to: p.to });
    if (!q.category && !q.bank && !q.text) content.summary!.push(...o.byCategory.slice(0, 10).map((c) => ({ label: `Category: ${c.name}`, value: `${inr(c.rupees)} (${c.percent}%)` })));
  }
  const rows = r.rows.slice(0, 10).map((t) => [t.date ? rangeLabel(t.date, t.date).replace(/ \d{4}$/, "") : "–", `${t.type === "credit" ? "+" : "−"}${inr(t.rupees)}`, t.reason || t.category || t.details]);
  const totals = [r.totalDebits > 0 && `out ${inr(r.totalDebits)}`, r.totalCredits > 0 && `in ${inr(r.totalCredits)}`].filter(Boolean).join(", ");
  const more = r.matches > rows.length ? `\nShowing the latest ${rows.length}. Ask for an Excel report to get all ${r.matches}.` : "";
  return {
    text: `**${what}, ${p.name}**\n${plural(r.matches, "payment")}: ${totals}.\n\n${table(["Date", "Amount", "What"], rows)}${more}`,
    content,
    follow: [`Excel report of payments ${again}, ${ph}`.replace(/\s+,/, ","), `PDF report of payments ${again}, ${ph}`.replace(/\s+,/, ",")],
  };
}

// ───────────── Other records ─────────────

async function food(L: Lookups, p: Period): Promise<Built> {
  const f = await L.foodSpending({ from: p.from, to: p.to });
  const days = Object.keys(f.byDay).length;
  const content: ReportContent = {
    title: `Food, ${rangeLabel(p.from, p.to)}`,
    summary: [{ label: "Period", value: rangeLabel(p.from, p.to) }, { label: "Total", value: inr(f.total) }, { label: "Entries", value: String(f.entries) }, ...Object.entries(f.byMeal).map(([meal, r]) => ({ label: capital(meal), value: inr(r) }))],
    columns: ["Date", "Meal", "Amount (₹)", "Notes"],
    rows: f.rows.map((e) => [e.date, capital(e.meal), e.rupees, e.notes]),
  };
  const follow = [`Excel report of food, ${p.phrase}`, `PDF report of food, ${p.phrase}`];
  if (f.entries === 0) return { text: `No food was recorded for ${p.name}.`, content, follow: ["Food last month"] };
  const costliest = Object.entries(f.byDay).sort((a, b) => b[1] - a[1])[0];
  return {
    text: `**Food, ${p.name}**\nSpent **${inr(f.total)}** in ${plural(f.entries, "entry", "entries")} over ${plural(days, "day")} (${inr(Math.round((f.total / Math.max(1, days)) * 100) / 100)} a day).\n\n${table(["Meal", "Spent"], Object.entries(f.byMeal).sort((a, b) => b[1] - a[1]).map(([meal, r]) => [capital(meal), inr(r)]))}${costliest ? `\n\nCostliest day: ${rangeLabel(costliest[0], costliest[0])}, ${inr(costliest[1])}.` : ""}`,
    content,
    follow,
  };
}

async function shopping(L: Lookups, p: Period): Promise<Built> {
  const s = await L.shoppingRecords({ from: p.from, to: p.to });
  const content: ReportContent = {
    title: `Shopping, ${rangeLabel(p.from, p.to)}`,
    summary: [{ label: "Period", value: rangeLabel(p.from, p.to) }, { label: "Total", value: inr(s.total) }, { label: "Purchases", value: String(s.purchases) }, ...Object.entries(s.byPlatform).map(([name, r]) => ({ label: name, value: inr(r) }))],
    columns: ["Date", "Platform", "Amount (₹)", "Reason"],
    rows: s.rows.map((r) => [r.date, r.platform, r.rupees, r.reason]),
  };
  if (s.purchases === 0) return { text: `No shopping was recorded for ${p.name}.`, content, follow: ["Shopping last month"] };
  const latest = s.rows.slice(0, 5).map((r) => [rangeLabel(r.date, r.date).replace(/ \d{4}$/, ""), r.platform, inr(r.rupees), r.reason]);
  return {
    text: `**Shopping, ${p.name}**\nSpent **${inr(s.total)}** in ${plural(s.purchases, "purchase")}.\n\n${table(["Platform", "Spent"], Object.entries(s.byPlatform).sort((a, b) => b[1] - a[1]).map(([n, r]) => [n, inr(r)]))}\n\nLatest:\n${table(["Date", "Platform", "Amount", "Reason"], latest)}`,
    content,
    follow: [`Excel report of shopping, ${p.phrase}`, `PDF report of shopping, ${p.phrase}`],
  };
}

async function dues(q: Asked, L: Lookups, p: Period): Promise<Built> {
  const d = await L.duesAndDebt({ from: p.from, to: p.to });
  const content: ReportContent = {
    title: `Dues and debts, ${rangeLabel(p.from, p.to)}`,
    summary: [
      { label: "Period", value: rangeLabel(p.from, p.to) },
      { label: "My Due", value: inr(d.myDue) },
      { label: "Food", value: inr(d.parts.food) },
      { label: "HDFC statement", value: inr(d.parts.hdfcStatement) },
      { label: "Shopping", value: inr(d.parts.shopping) },
      { label: "Other expenses", value: inr(d.parts.otherExpenses) },
      { label: "Monthly bills", value: inr(d.monthlyBills) },
      { label: "Bank balances", value: inr(d.bankBalancesTotal) },
      { label: "My Balance", value: inr(d.myBalance) },
      { label: "New Balance", value: inr(d.newBalance) },
      { label: "Debt still owed", value: `${inr(d.debt.remaining)} of ${inr(d.debt.total)}` },
    ],
    columns: ["Person", "Owes (₹)", "Paid (₹)", "Remaining (₹)"],
    rows: d.debt.people.map((x) => [x.name, x.owes, x.paid, x.remaining]),
  };
  const follow = [`Who owes me, ${p.phrase}`, `Bank balances, ${p.phrase}`, `Excel report of dues, ${p.phrase}`];
  // One person by name: "how much does Ravi owe", "Ravi evlo tharanum".
  const person = d.debt.people
    .filter((x) => x.name.trim().length >= 3)
    .sort((a, b) => b.name.length - a.name.length)
    .find((x) => {
      const re = new RegExp(`(^|[^a-z0-9])${escape(x.name.trim().toLowerCase())}($|[^a-z0-9])`);
      return re.test(q.raw) || re.test(q.said ?? "");
    });
  if (person) {
    return {
      text: `**${person.name}, ${p.name}**\n- Owes: **${inr(person.remaining)}** still to pay\n- Total debt ${inr(person.owes)}, paid back ${inr(person.paid)}\n\nSee every entry on [Debt Management](/debt).`,
      content,
      follow: [`Who owes me, ${p.phrase}`, `Excel report of dues, ${p.phrase}`],
    };
  }
  if (/\b(owe|owes|owed|owing|debts?|lend|lent|borrow|who)/.test(q.raw) || (/\bremaining\b/.test(q.raw) && !/\b(due|bills?|pay)\b/.test(q.raw))) {
    const people = d.debt.people.filter((x) => x.remaining !== 0);
    return {
      text: `**Debts, ${p.name}**\nStill owed: **${inr(d.debt.remaining)}** of ${inr(d.debt.total)} (${inr(d.debt.paid)} paid back).${people.length ? `\n\n${table(["Person", "Owes", "Paid", "Remaining"], people.map((x) => [x.name, inr(x.owes), inr(x.paid), inr(x.remaining)]))}` : "\nNobody owes anything right now."}`,
      content,
      follow: follow.slice(1),
    };
  }
  if (/\bbalances?\b|\bbank\b/.test(q.raw)) {
    return {
      text: `**Bank balances**\nTotal **${inr(d.bankBalancesTotal)}** · My Balance ${inr(d.myBalance)} · New Balance ${inr(d.newBalance)}${d.bankBalances.length ? `\n\n${table(["Bank", "Balance"], d.bankBalances.map((b) => [b.bank, inr(b.rupees)]))}` : "\nNo balances typed in Update Balance yet."}`,
      content,
      follow: [follow[0]!, follow[2]!],
    };
  }
  return {
    text: `**Monthly Due, ${p.name}**\n- My Due: **${inr(d.myDue)}** (food ${inr(d.parts.food)}, HDFC statement ${inr(d.parts.hdfcStatement)}, shopping ${inr(d.parts.shopping)}, other ${inr(d.parts.otherExpenses)})\n- Monthly bills: ${inr(d.monthlyBills)}\n- Debt still owed: ${inr(d.debt.remaining)} of ${inr(d.debt.total)}\n- Bank balances: ${inr(d.bankBalancesTotal)} · My Balance ${inr(d.myBalance)} · New Balance ${inr(d.newBalance)}`,
    content,
    follow,
  };
}

async function cards(L: Lookups, p: Period): Promise<Built> {
  const c = await L.creditCards({ from: p.from, to: p.to });
  const content: ReportContent = {
    title: `Credit cards, ${rangeLabel(p.from, p.to)}`,
    summary: [
      { label: "Statement period", value: rangeLabel(p.from, p.to) },
      { label: "Unbilled now", value: inr(c.totals.unbilled) },
      { label: "Statement debits", value: inr(c.totals.statementDebits) },
      { label: "Statement credits", value: inr(c.totals.statementCredits) },
    ],
    columns: ["Card", "Limit (₹)", "Used (₹)", "Available (₹)", "Used %", "Unbilled (₹)", "Statement debits (₹)", "Statement credits (₹)"],
    rows: c.cards.map((x) => [x.card, x.limit, x.used, x.available, x.usedPercent, x.unbilled, x.statementDebits, x.statementCredits]),
  };
  const follow = [`Excel report of credit cards, ${p.phrase}`, "Credit cards last month", "My due this month"];
  if (c.cards.length === 0) return { text: "No credit cards or pay-later portals are set up yet. Add them on [Credit Portal](/credit-cards).", content, follow: [] };
  const rows = c.cards.map((x) => [x.card, x.limit === null ? "not set" : `${inr(x.used ?? 0)} of ${inr(x.limit)}${x.usedPercent !== null ? ` (${x.usedPercent}%)` : ""}`, inr(x.unbilled), inr(x.statementDebits)]);
  return {
    text: `**Credit cards, ${p.name}**\n- Unbilled now: **${inr(c.totals.unbilled)}**\n- Statement lines in this period: spent ${inr(c.totals.statementDebits)}, paid or refunded ${inr(c.totals.statementCredits)}\n\n${table(["Card", "Used of limit", "Unbilled", "Statement"], rows)}\n\nDetails are on [Credit Portal](/credit-cards).`,
    content,
    follow,
  };
}

async function sleep(L: Lookups, p: Period): Promise<Built> {
  const s = await L.sleepNights({ from: p.from, to: p.to });
  const content: ReportContent = {
    title: `Sleep, ${rangeLabel(p.from, p.to)}`,
    summary: [
      { label: "Period", value: rangeLabel(p.from, p.to) },
      { label: "Nights", value: String(s.summary.nights) },
      { label: "Average asleep", value: hm(s.summary.averageMinutes) },
      { label: "Longest", value: hm(s.summary.longestMinutes) },
      { label: "Shortest", value: hm(s.summary.shortestMinutes) },
      { label: "Usual bedtime", value: s.summary.usualBedtime ?? "–" },
      { label: "Usual wake-up", value: s.summary.usualWake ?? "–" },
    ],
    columns: ["Morning", "Bed", "Fell asleep", "Woke", "Out of bed", "Asleep", "Wake-ups", "Quality"],
    rows: s.nights.map((n) => [n.morning, n.bed, n.asleep, n.woke, n.up, hm(n.asleepMinutes), n.wakeUps, n.quality]),
  };
  const follow = ["Sleep last 7 nights", "Sleep this month", `Excel report of sleep, ${p.phrase}`];
  if (s.nights.length === 0) return { text: `No sleep was recorded for ${p.name}. Use the buttons on [Sleep Tracker](/sleep) to record it.`, content, follow: follow.slice(0, 2) };
  if (p.from === p.to) {
    const n = s.nights[0]!;
    const steps = [n.bed && `in bed ${n.bed}`, n.asleep && `fell asleep ${n.asleep}`, n.woke && `woke ${n.woke}`, n.up && `out of bed ${n.up}`].filter(Boolean).join(" · ");
    return { text: `**Sleep, ${p.name}**\nAsleep **${hm(n.asleepMinutes)}**${n.wakeUps ? `, woke ${plural(n.wakeUps, "time")} in the night` : ""}.\n${steps}${n.countedFromBedtime ? "\n(Counted from bedtime, as Fell Asleep wasn't tapped.)" : ""}`, content, follow };
  }
  const recent = s.nights.slice(0, 7).map((n) => [rangeLabel(n.morning, n.morning).replace(/ \d{4}$/, ""), n.bed ?? n.asleep, n.up ?? n.woke, hm(n.asleepMinutes)]);
  return {
    text: `**Sleep, ${p.name}**\n- ${plural(s.summary.nights, "night")}, average **${hm(s.summary.averageMinutes)}** asleep\n- Longest ${hm(s.summary.longestMinutes)}, shortest ${hm(s.summary.shortestMinutes)}\n- Usually to bed at ${s.summary.usualBedtime ?? "–"} and up at ${s.summary.usualWake ?? "–"}\n- ${plural(s.summary.nightsOf7to8Hours, "night")} of 7 to 8 hours\n\n${table(["Morning", "Bed", "Up", "Asleep"], recent)}`,
    content,
    follow,
  };
}

async function savings(L: Lookups): Promise<Built> {
  const goals = await L.savingsGoals();
  const content: ReportContent = {
    title: "Savings goals",
    columns: ["Goal", "Status", "Target (₹)", "Saved (₹)", "Remaining (₹)", "Progress %", "Target date", "Needed a month (₹)"],
    rows: goals.map((g) => [g.goal, g.status, g.target, g.saved, g.remaining, g.percent, g.targetDate, g.neededPerMonth]),
  };
  if (goals.length === 0) return { text: "You have no savings goals yet. Add one on [My Savings](/savings).", content, follow: [] };
  const lines = goals.map((g) => `- **${g.goal}**: ${inr(g.saved)} of ${inr(g.target)} (${g.percent}%)${g.neededPerMonth ? `, ${inr(g.neededPerMonth)} a month to reach it${g.targetDate ? ` by ${rangeLabel(g.targetDate, g.targetDate)}` : ""}` : ""}`);
  return { text: `**Savings goals**\n${lines.join("\n")}`, content, follow: ["Excel report of savings goals"] };
}

async function tasks(q: Asked, L: Lookups, p: Period): Promise<Built> {
  const t = await L.tasksRemindersHabits({ from: p.from, to: p.to });
  const ph = p.phrase;
  if (/\breminders?\b/.test(q.raw)) {
    const open = t.reminders.filter((r) => !/done|dismissed|completed/i.test(String(r.status)));
    return {
      text: `**Reminders**\n${open.length ? table(["When", "Reminder", "Repeats"], open.slice(0, 10).map((r) => [r.due, r.title, r.repeat])) : "No open reminders."}`,
      content: { title: "Reminders", columns: ["Reminder", "Due", "Repeats", "Status"], rows: t.reminders.map((r) => [r.title, r.due, r.repeat, r.status]) },
      follow: ["Tasks", "Excel report of reminders"],
    };
  }
  if (/\bhabits?\b/.test(q.raw)) {
    return {
      text: `**Challenges**\n${t.habits.length ? table(["Task", "How often", "Status"], t.habits.map((h) => [h.name, h.frequency, h.status])) : "No challenge tasks yet. Add one on [Challenges](/habits)."}`,
      content: { title: "Challenges", columns: ["Task", "How often", "Target", "Status"], rows: t.habits.map((h) => [h.name, h.frequency, h.target, h.status]) },
      follow: ["Tasks", "Reminders"],
    };
  }
  const open = t.tasks.filter((x) => !x.done);
  return {
    text: `**Tasks, ${p.name}**\n${plural(t.tasks.length, "task")}, ${t.tasks.length - open.length} done.${open.length ? `\n\nStill to do:\n${table(["Date", "Task", "Priority"], open.slice(0, 10).map((x) => [x.date ? rangeLabel(x.date, x.date).replace(/ \d{4}$/, "") : "–", x.title, x.priority]))}` : ""}`,
    content: { title: `Tasks, ${rangeLabel(p.from, p.to)}`, columns: ["Date", "Task", "Priority", "Done", "Due time"], rows: t.tasks.map((x) => [x.date, x.title, x.priority, x.done ? "Yes" : "No", x.dueTime]) },
    follow: ["Reminders", "Challenges", `Excel report of tasks, ${ph}`],
  };
}
