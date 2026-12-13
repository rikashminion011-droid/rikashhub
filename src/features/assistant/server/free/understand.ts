import type { ReportFormat } from "../../report";
import { normalize } from "./normalize";

/**
 * Reads a question for the free assistant (no AI service): what it is about, which period, whether a file is wanted and
 * in which format, and any filters. Plain keyword and pattern matching, after normalize() has turned Tamil, Tanglish,
 * voice-typed English in Tamil letters, other ways of saying things and small spelling mistakes into plain English words.
 */

export type Topic = "spending" | "transactions" | "food" | "shopping" | "cards" | "dues" | "sleep" | "savings" | "tasks";
export type Focus = "overview" | "categories" | "banks" | "biggest" | "income" | "average";

export interface Period {
  from: string;
  to: string;
  /** How it is shown, e.g. "this month (1 Dec – 10 Dec 2026)". */
  name: string;
  /** Words that read back as the same period, for follow-up buttons ("last month", "2026-11-01 to 2026-11-15"). */
  phrase: string;
}

export interface Question {
  greeting?: boolean;
  thanks?: boolean;
  help?: boolean;
  howto?: boolean;
  /** Phrased like a how/what/where question, whatever it is about. */
  asksHow?: boolean;
  /** Asks for a figure from the records ("how much", "total", "evlo"), so a sensible default period is fine. */
  asksData?: boolean;
  topic?: Topic;
  focus?: Focus;
  period?: Period;
  customDates?: boolean;
  report?: boolean;
  format?: ReportFormat;
  /** Asked for Word (.docx), which is made as HTML. */
  word?: boolean;
  /** "Just show it here": answer in the chat, no file. */
  inline?: boolean;
  type?: "debit" | "credit";
  minRupees?: number;
  maxRupees?: number;
  /** Words to look for in payments ("on swiggy" → swiggy). */
  text?: string;
  /** The question in plain words (see normalize), for matching. */
  raw: string;
  /** The question as typed, in lower case, for matching the user's own names (banks, categories, people). */
  said?: string;
}

// ───────────── Dates (YYYY-MM-DD strings, India dates) ─────────────

const pad = (n: number) => String(n).padStart(2, "0");
const toDate = (s: string) => new Date(`${s}T00:00:00Z`);
const iso = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (s: string, n: number) => {
  const d = toDate(s);
  d.setUTCDate(d.getUTCDate() + n);
  return iso(d);
};
const addMonths = (s: string, n: number) => {
  const [y, m, d] = s.split("-").map(Number) as [number, number, number];
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return iso(new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))));
};
const monthStart = (y: number, m: number) => `${y}-${pad(m + 1)}-01`;
const monthEnd = (y: number, m: number) => iso(new Date(Date.UTC(y, m + 1, 0)));
const mondayOf = (s: string) => addDays(s, -((toDate(s).getUTCDay() + 6) % 7));
const earlier = (a: string, b: string) => (a < b ? a : b);

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LONG_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export function dayLabel(s: string, withYear = true) {
  const [y, m, d] = s.split("-").map(Number) as [number, number, number];
  return `${d} ${SHORT_MONTHS[m - 1]}${withYear ? ` ${y}` : ""}`;
}
export function rangeLabel(from: string, to: string) {
  if (from === to) return dayLabel(from);
  return `${dayLabel(from, from.slice(0, 4) !== to.slice(0, 4))} – ${dayLabel(to)}`;
}
const period = (from: string, to: string, phrase: string, title?: string): Period => {
  const [f, t] = from <= to ? [from, to] : [to, from];
  // Read mid-sentence ("for this month"), so only month names and years keep a capital.
  const said = title && !/^(\d|January|February|March|April|May|June|July|August|September|October|November|December)/.test(title) ? title.charAt(0).toLowerCase() + title.slice(1) : title;
  return { from: f, to: t, name: said ? `${said} (${rangeLabel(f, t)})` : rangeLabel(f, t), phrase };
};

const MONTH = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const monthIndex = (word: string) => LONG_MONTHS.findIndex((m) => m.toLowerCase().startsWith(word.slice(0, 3)));

/** A date without a year is the most recent one that isn't in the future. */
function dated(y: number | undefined, m: number, d: number, today: string): string | null {
  if (m < 0 || m > 11 || d < 1 || d > 31) return null;
  const year = y ?? Number(today.slice(0, 4));
  const fullYear = year < 100 ? 2000 + year : year;
  const s = `${fullYear}-${pad(m + 1)}-${pad(Math.min(d, Number(monthEnd(fullYear, m).slice(8))))}`;
  return y === undefined && s > today ? `${fullYear - 1}${s.slice(4)}` : s;
}

/** Every date written in the text, in order: 2026-12-01, 1/12/2026 (day first), 1 Dec, 1st December 2025, Dec 1. */
function datesIn(t: string, today: string): string[] {
  const found: { at: number; end: number; date: string }[] = [];
  const scan = (re: RegExp, read: (m: RegExpExecArray) => string | null) => {
    for (const m of t.matchAll(re)) {
      const date = read(m);
      const at = m.index ?? 0;
      if (date && !found.some((f) => at < f.end && f.at < at + m[0].length)) found.push({ at, end: at + m[0].length, date });
    }
  };
  scan(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/g, (m) => dated(Number(m[1]), Number(m[2]) - 1, Number(m[3]), today));
  scan(/\b(\d{1,2})[/.](\d{1,2})[/.](\d{2,4})\b/g, (m) => dated(Number(m[3]), Number(m[2]) - 1, Number(m[1]), today));
  scan(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}\\b,?(?:\\s+(\\d{4}))?`, "g"), (m) => dated(m[3] ? Number(m[3]) : undefined, monthIndex(m[2]!), Number(m[1]), today));
  scan(new RegExp(`\\b${MONTH}\\s+(\\d{1,2})(?!\\d)(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?\\b`, "g"), (m) => dated(m[3] ? Number(m[3]) : undefined, monthIndex(m[1]!), Number(m[2]), today));
  return found.sort((a, b) => a.at - b.at).map((f) => f.date);
}

/** The period a question is about, if it names one. */
export function readPeriod(t: string, today: string): Period | undefined {
  const dates = datesIn(t, today);
  if (dates.length >= 2) return period(dates[0]!, dates[1]!, `${earlier(dates[0]!, dates[1]!)} to ${dates[0]! < dates[1]! ? dates[1] : dates[0]}`);
  if (dates.length === 1) {
    const d = dates[0]!;
    return /\b(since|from|after)\b/.test(t) ? period(d, today, `${d} to ${today}`) : period(d, d, d);
  }

  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7)) - 1;
  if (/\blast night\b|நேற்று இரவு/.test(t)) return period(today, today, "last night", "Last night");
  if (/\btoday\b|\btoday'?s\b|\binn?iku\b|\bindru\b|இன்று/.test(t)) return period(today, today, "today", "Today");
  if (/\byesterday\b|\bnethu\b|\bnetru\b|நேற்று/.test(t)) return period(addDays(today, -1), addDays(today, -1), "yesterday", "Yesterday");
  if (/\btomorrow\b|\bnaalai\b|நாளை/.test(t)) return period(addDays(today, 1), addDays(today, 1), "tomorrow", "Tomorrow");

  const lastN = /\b(?:last|past|previous)\s+(\d{1,3})\s+(day|night|week|month|year)s?\b/.exec(t);
  if (lastN) {
    const n = Math.max(1, Number(lastN[1]));
    const unit = lastN[2]!;
    const from = unit === "day" || unit === "night" ? addDays(today, -(n - 1)) : unit === "week" ? addDays(today, -(7 * n - 1)) : unit === "month" ? addDays(addMonths(today, -n), 1) : addDays(addMonths(today, -12 * n), 1);
    return period(from, today, `last ${n} ${unit}s`, `Last ${n} ${unit}${n === 1 ? "" : "s"}`);
  }
  const nextN = /\b(?:next|coming)\s+(\d{1,3})\s+days?\b/.exec(t);
  if (nextN) return period(today, addDays(today, Math.max(1, Number(nextN[1])) - 1), `next ${nextN[1]} days`, `Next ${nextN[1]} days`);

  if (/\b(this|current)\s+week\b|\bind?h?a\s+vaaram\b|இந்த வாரம்/.test(t)) return period(mondayOf(today), today, "this week", "This week");
  if (/\b(last|previous|past)\s+week\b|\bpona\s+vaaram\b|போன வாரம்/.test(t)) {
    const mon = addDays(mondayOf(today), -7);
    return period(mon, addDays(mon, 6), "last week", "Last week");
  }
  if (/\bnext\s+week\b/.test(t)) {
    const mon = addDays(mondayOf(today), 7);
    return period(mon, addDays(mon, 6), "next week", "Next week");
  }
  if (/\b(this|current)\s+month\b|\bmonth so far\b|\bind?h?a\s+maa?sam\b|இந்த மாதம்/.test(t)) return period(monthStart(y, m), today, "this month", "This month");
  if (/\b(last|previous|past)\s+month\b|\bpona\s+maa?sam\b|போன மாதம்/.test(t)) {
    const py = m === 0 ? y - 1 : y;
    const pm = (m + 11) % 12;
    return period(monthStart(py, pm), monthEnd(py, pm), "last month", "Last month");
  }
  if (/\b(this|current)\s+year\b|\bytd\b|\bind?h?a\s+varu?dam\b|இந்த வருடம்/.test(t)) return period(`${y}-01-01`, today, "this year", "This year");
  if (/\b(last|previous|past)\s+year\b|\bpona\s+varu?dam\b/.test(t)) return period(`${y - 1}-01-01`, `${y - 1}-12-31`, "last year", "Last year");

  // A month by name, "December" or "dec 2025" ("may" only with a year or after in/for/of/during).
  const named = new RegExp(`(?:\\b(in|for|of|during)\\s+)?\\b${MONTH}\\b(?:\\s+(\\d{4}))?`, "g");
  for (const hit of t.matchAll(named)) {
    if (hit[2] === "may" && !hit[1] && !hit[3]) continue;
    const mi = monthIndex(hit[2]!);
    let year = hit[3] ? Number(hit[3]) : y;
    if (!hit[3] && mi > m) year -= 1;
    const from = monthStart(year, mi);
    if (from > today) continue;
    const to = earlier(monthEnd(year, mi), today);
    return period(from, to, `${LONG_MONTHS[mi]!.toLowerCase()} ${year}`, `${LONG_MONTHS[mi]} ${year}`);
  }
  const year = /\b(?:in|for|during|of|year)\s+(20\d{2})\b/.exec(t);
  if (year) {
    const yy = Number(year[1]);
    if (`${yy}-01-01` <= today) return period(`${yy}-01-01`, earlier(`${yy}-12-31`, today), `year ${yy}`, String(yy));
  }
  if (/\b(all time|overall|ever|till now|till date|so far|from the (start|beginning)|lifetime)\b/.test(t)) return period("2000-01-01", today, "all time", "All time");
  return undefined;
}

// ───────────── What is asked ─────────────

const FORMATS: [RegExp, ReportFormat][] = [
  [/\b(excel|xlsx|xls|spreadsheet|sheet)\b/, "xlsx"],
  [/\bpdf\b/, "pdf"],
  [/\bcsv\b/, "csv"],
  [/\b(word|ms word|docx?|html|web ?page)\b/, "html"],
  [/\b(markdown|md)\b/, "md"],
  [/\bjson\b/, "json"],
  [/\b(txt|text file|plain text|notepad)\b/, "txt"],
];

const TOPICS: [Topic, RegExp][] = [
  ["sleep", /\b(sleep|slept|sleeping|asleep|bed ?time|woke|wake|wake-?up|nap|insomnia|thoo?kk?am)\b|தூக்கம்/],
  ["savings", /\b(savings?|goals?|milestones?)\b/],
  ["tasks", /\b(tasks?|to-?dos?|reminders?|habits?|planner|plans?|schedule|streaks?)\b/],
  ["food", /\b(food|foods|meals?|tiffin|breakfast|lunch|dinner|snacks?|saa?pp?aa?du|hotel|eat|eating)\b|சாப்பாடு/],
  ["shopping", /\b(shopping|shop|purchases?|bought|amazon|flipkart|myntra|meesho|ajio|nykaa|platforms?|online orders?|ordered online)\b/],
  ["cards", /\bcredit card\b|\b(cards?|unbilled|credit (limit|portal)|portals?|slice|utili[sz]ation)\b|(?<!bank )\bstatements?\b/],
  ["dues", /\b(dues?|debts?|owe|owes|owed|owing|lend|lent|borrow(ed)?|balances?|bills?|emis?|remaining|payable)\b/],
  ["transactions", /\b(transactions?|payments?|entries|history|list)\b/],
  ["spending", /\b(spend|spends|spent|spending|expenses?|expenditure|costs?|money|income|earn|earned|earnings|received|salary|credits?|credited|debits?|debited|categor(y|ies)|banks?|left ?over|saved|cash ?flow|budget|paid|net|profit|surplus)\b|செலவு/],
];

const HOWTO_START = /^(how (do|can|should|would) (i|we|you)|how to|how i |where (is|are|do|can|to)|what (is|are|does) (the |a |an )?(?!my\b)|what's (the |a )|explain|tell me about|which page|help me (with|to)|steps to|can i |is there a way|how does|how it works)/;
const APP_ACTION = /\b(add|create|record|enter|import|export|edit|delete|remove|change|set ?up|use|track|split|rearrange|hide|rename|log|upload|move|customi[sz]e|make|open|find the|switch|suspend|reset)\b/;
const STOP = new Set(["this", "that", "last", "the", "my", "me", "it", "today", "yesterday", "month", "week", "year", "all", "each", "a", "an", "us", "him", "her", "them", "everything", "anything", "what", "which", "excel", "pdf", "csv", "report", "file", "food", "shopping", "sleep", "average", "category", "categories", "bank", "banks", "time", "day", "days", "date", "dates"]);
const CUT = new Set(["this", "last", "past", "previous", "today", "yesterday", "in", "during", "since", "between", "from", "and", "as", "by", "with", "for", "on", "at", "of", "excel", "pdf", "csv", "report", "please", "pls"]);

function amount(t: string, words: string): number | undefined {
  const m = new RegExp(`\\b(?:${words})\\s*(?:₹|rs\\.?|inr|rupees)?\\s*([\\d,]+(?:\\.\\d+)?)\\s*(k|thousand|lakh|l)?\\b`).exec(t);
  if (!m) return undefined;
  const n = Number(m[1]!.replace(/,/g, ""));
  const scale = m[2] === "k" || m[2] === "thousand" ? 1000 : m[2] === "lakh" || m[2] === "l" ? 100_000 : 1;
  return Number.isFinite(n) ? n * scale : undefined;
}

/** "spent on swiggy this month" → "swiggy". */
function searchWords(t: string): string | undefined {
  for (const m of t.matchAll(/\b(?:on|at|to|from|with|containing|named|called|matching|about|for)\s+([a-z0-9&'.-]+(?:\s+[a-z0-9&'.-]+){0,2})/g)) {
    const words: string[] = [];
    for (const w of m[1]!.split(/\s+/)) {
      if (CUT.has(w) || new RegExp(`^${MONTH}$`).test(w) || /^\d/.test(w)) break;
      words.push(w);
    }
    const phrase = words
      .join(" ")
      .replace(/^(the|a|an|my)\s+/, "")
      .replace(/['.-]+$/, "");
    if (phrase.length >= 2 && !STOP.has(phrase) && !words.every((w) => STOP.has(w))) return phrase;
  }
  return undefined;
}

export function readQuestion(text: string, today: string): Question {
  const said = text
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
  const t = normalize(text);
  const q: Question = { raw: t, said };
  const bare = t.replace(/[!.?,\s]+$/g, "");

  if (/^(hi|hello|hey|hii+|helo|vanakkam|good (morning|afternoon|evening)|yo|hola|namaste|வணக்கம்)\b/.test(bare) && bare.split(" ").length <= 4) q.greeting = true;
  if (/^(thanks?|thank you|thx|ty|nandri|super|great|ok(ay)?|cool|nice|நன்றி)\b/.test(bare) && bare.split(" ").length <= 4) q.thanks = true;
  if (/^(help|what can you do|what do you do|who are you|menu|options|start)$/.test(bare) || /\bwhat can you (do|answer)\b/.test(t)) q.help = true;

  for (const [re, format] of FORMATS) {
    if (re.test(t)) {
      q.format = format;
      if (format === "html" && /\b(word|ms word|docx?)\b/.test(t)) q.word = true;
      break;
    }
  }
  if (q.format || /\b(report|export|download|file)\b/.test(t)) q.report = true;
  if (/\b(show (it )?here|in (the )?chat|no file|without (a )?file|as text|just show|just tell)\b/.test(t)) {
    q.inline = true;
    q.report = true;
  }
  if (/\bcustom (dates?|range|period)\b|\bpick (the )?dates\b|\bother dates\b/.test(t)) q.customDates = true;

  for (const [topic, re] of TOPICS) {
    if (re.test(t)) {
      q.topic = topic;
      break;
    }
  }
  // "how much did I save" is about money left over, not savings goals.
  if (q.topic === "savings" && /\b(how much|did i) (did i )?save\b/.test(t) && !/\bgoals?\b/.test(t)) q.topic = "spending";

  if (/\bcategor(y|ies|y-?wise)\b|\bwhere (did|does|is|has) (all )?my money (go|gone|went)|\bwhere did i spend\b|\b(spent|spend|spending) (the )?most on\b|\bon what\b|\bbreak ?(down|up)\b|\bsplit ?up\b|\bhead ?wise\b/.test(t)) q.focus = "categories";
  else if (/\bbank(s|-?wise)?\b|\baccounts?\b/.test(t)) q.focus = "banks";
  else if (/\b(biggest|largest|top|highest|most expensive|major|costliest|big|huge|costly)\b/.test(t)) q.focus = "biggest";
  else if (/\b(income|earn|earned|earnings|received|salary|credited|money in)\b/.test(t)) q.focus = "income";
  else if (/\b(average|avg|per day|daily|a day|each day|every day|usually)\b/.test(t)) q.focus = "average";

  if (/\b(income|earn|earned|earnings|received|salary|credit|credits|credited|money in)\b/.test(t)) q.type = "credit";
  else if (/\b(spend|spent|spending|expenses?|debit|debits|debited|paid|money out)\b/.test(t)) q.type = "debit";

  q.minRupees = amount(t, "above|over|more than|greater than|at least|minimum|min|>");
  q.maxRupees = amount(t, "below|under|less than|at most|maximum|max|<");
  if (q.topic === "spending" || q.topic === "transactions") q.text = searchWords(t);

  q.period = readPeriod(t, today);

  const dataish = /\b(how (much|many|long|often)|how did i|how was|how is my|did i|have i|am i)\b/.test(t);
  q.asksData = dataish || /\b(total|amount|summary|overview|status|figures?|so far|remaining|left)\b|^(what|what's|whats) (is |was |are )?my\b/.test(t);
  q.asksHow = !dataish && HOWTO_START.test(t);
  // "what's the debt this month", "what is the total food" ask for figures, not for how a page works.
  if (q.asksHow && q.topic && (q.period || /\b(total|amount|how much)\b/.test(t)) && !APP_ACTION.test(t)) q.asksHow = false;
  if (q.asksHow && (!q.topic || APP_ACTION.test(t) || /\bpage\b/.test(t))) q.howto = true;
  return q;
}

/** A follow-up answer ("This month", "Excel") fills in what the earlier question left open. */
export function combine(earlierQ: Question, later: Question): Question {
  const pick = <K extends keyof Question>(k: K) => (later[k] !== undefined ? later[k] : earlierQ[k]);
  const answeringOnly = !later.topic && !later.howto;
  return {
    raw: `${earlierQ.raw} ${later.raw}`,
    said: `${earlierQ.said ?? ""} ${later.said ?? ""}`.trim(),
    asksData: earlierQ.asksData || later.asksData,
    greeting: later.greeting,
    thanks: later.thanks,
    help: later.help,
    howto: answeringOnly ? earlierQ.howto : later.howto,
    asksHow: answeringOnly ? earlierQ.asksHow : later.asksHow,
    topic: pick("topic"),
    focus: pick("focus"),
    period: pick("period"),
    customDates: later.period ? undefined : later.customDates,
    report: Boolean(earlierQ.report || later.report),
    format: pick("format"),
    word: later.format ? later.word : earlierQ.word,
    inline: pick("inline"),
    type: pick("type"),
    minRupees: pick("minRupees"),
    maxRupees: pick("maxRupees"),
    text: pick("text"),
  };
}
