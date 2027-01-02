import { z } from "zod";

/**
 * AI Reading Lounge. Everything is kept in the hub_items table under its own kinds ("read-…"), so it follows the account to
 * every device. A book's text stays on the server and is handed out page by page: a page that is still locked is never sent
 * to the browser, nor to the companion.
 */

export const WORDS_PER_PAGE = 220;
export const MAX_PAGES = 6000;
/** How many pages are kept together in one row. */
export const PAGES_PER_ROW = 25;

// ───────────────────────── Settings ─────────────────────────

export const UNLOCKS = ["PAGE", "CHAPTER", "PORTION", "OPEN"] as const;
export type Unlock = (typeof UNLOCKS)[number];
export const UNLOCK_INFO: Record<Unlock, { label: string; about: string }> = {
  PAGE: { label: "One page at a time", about: "The next page opens when you have read this one." },
  CHAPTER: { label: "One chapter at a time", about: "This whole chapter is open. The next one opens when you have read it." },
  PORTION: { label: "Only a portion", about: "Only the pages you choose are open." },
  OPEN: { label: "The whole book", about: "Every page is open." },
};
export const STRICTNESS = ["GENTLE", "NORMAL", "STRICT"] as const;
export type Strictness = (typeof STRICTNESS)[number];
export const STRICTNESS_INFO: Record<Strictness, { label: string; about: string; share: number }> = {
  GENTLE: { label: "Gentle", about: "A third of the usual time", share: 0.33 },
  NORMAL: { label: "Normal", about: "Two thirds of the usual time", share: 0.66 },
  STRICT: { label: "Strict", about: "All of the usual time", share: 1 },
};

export const MODES = ["BUDDY", "THINKER", "DEVIL", "MENTOR", "ANALYST"] as const;
export type Mode = (typeof MODES)[number];
export const MODE_INFO: Record<Mode, { label: string; about: string }> = {
  BUDDY: { label: "Reading Buddy", about: "A friend reading along with you" },
  THINKER: { label: "Deep Thinker", about: "Meanings, values and real life" },
  DEVIL: { label: "Devil's Advocate", about: "Politely takes the other side" },
  MENTOR: { label: "English Mentor", about: "Helps your English as you talk" },
  ANALYST: { label: "Story Analyst", about: "Motives, choices and structure" },
};

export const STYLES = ["NATURAL", "CALM", "PROFESSIONAL", "EXPRESSIVE", "DRAMATIC", "STORY"] as const;
export type VoiceStyle = (typeof STYLES)[number];
export const STYLE_LABEL: Record<VoiceStyle, string> = { NATURAL: "Natural", CALM: "Calm", PROFESSIONAL: "Professional", EXPRESSIVE: "Expressive", DRAMATIC: "Dramatic", STORY: "Storytelling" };
export const AMBIENT = ["none", "rain", "waves", "fire", "brown"] as const;
export type Ambient = (typeof AMBIENT)[number];
export const AMBIENT_LABEL: Record<Ambient, string> = { none: "Quiet", rain: "Rain", waves: "Sea waves", fire: "Fireplace", brown: "Soft hum" };
export const LOOKS = ["app", "light", "sepia", "dark"] as const;
export type Look = (typeof LOOKS)[number];
export const LOOK_LABEL: Record<Look, string> = { app: "Same as app", light: "Light", sepia: "Sepia", dark: "Dark" };
export const FONTS = ["serif", "sans", "book", "mono"] as const;
export type Font = (typeof FONTS)[number];
export const FONT_INFO: Record<Font, { label: string; css: string }> = {
  serif: { label: "Georgia", css: "Georgia, 'Noto Serif', serif" },
  sans: { label: "Clean", css: "var(--font-sans), system-ui, 'Noto Sans', sans-serif" },
  book: { label: "Classic book", css: "'Palatino Linotype', Palatino, 'Book Antiqua', 'Noto Serif', serif" },
  mono: { label: "Typewriter", css: "'Courier New', 'Noto Sans Mono', monospace" },
};

const num = (min: number, max: number, value: number) => z.number().min(min).max(max).default(value);
export const settingsSchema = z.object({
  unlock: z.enum(UNLOCKS).default("PAGE"),
  strictness: z.enum(STRICTNESS).default("NORMAL"),
  /** Words a minute. */
  wpm: num(60, 600, 180),
  /** Ask how to read each time a book is opened, not only the first time. */
  askAlways: z.boolean().default(false),
  /** Ask when to read next on closing a book. */
  askNext: z.boolean().default(true),
  aloud: z.boolean().default(true),
  companion: z.boolean().default(true),
  mode: z.enum(MODES).default("BUDDY"),
  fixEnglish: z.boolean().default(true),
  speakReplies: z.boolean().default(false),
  voice: z.string().max(200).default(""),
  rate: num(0.5, 2.5, 1),
  pitch: num(0.5, 2, 1),
  volume: num(0, 1, 1),
  style: z.enum(STYLES).default("NATURAL"),
  autoTurn: z.boolean().default(true),
  look: z.enum(LOOKS).default("app"),
  font: z.enum(FONTS).default("serif"),
  size: num(14, 34, 19),
  spacing: num(1.3, 2.4, 1.7),
  /** Of the text, in characters. */
  width: num(40, 90, 66),
  ambient: z.enum(AMBIENT).default("none"),
  ambientVolume: num(0, 1, 0.3),
});
export type ReadingSettings = z.infer<typeof settingsSchema>;
export const DEFAULT_SETTINGS = settingsSchema.parse({});

// ───────────────────────── What is kept ─────────────────────────

/** How one book is read: chosen when it is opened. */
export const ruleSchema = z.object({
  unlock: z.enum(UNLOCKS),
  /** For a portion: the first and last page, counted from 0. */
  from: z.number().int().min(0).max(MAX_PAGES).default(0),
  to: z.number().int().min(0).max(MAX_PAGES).default(0),
  aloud: z.boolean(),
  companion: z.boolean(),
});
export type Rule = z.infer<typeof ruleSchema>;

const bookSchema = z.object({
  title: z.string().trim().min(1, "Give the book a title.").max(200),
  author: z.string().trim().max(200).default(""),
  format: z.enum(["PDF", "EPUB", "TXT"]),
  pages: z.number().int().min(1).max(MAX_PAGES),
  words: z.number().int().min(0),
  /** Each chapter's first page. */
  chapters: z.array(z.object({ title: z.string().max(200), page: z.number().int().min(0) })).max(2000).default([]),
  coverId: z.uuid().nullable().default(null),
  /** False while its pages are still arriving. */
  ready: z.boolean().default(false),
});
const pageSchema = z.object({ t: z.string().max(20_000), c: z.number().int().min(0) });
const word = z.string().trim().max(600);

export const READ_KINDS = {
  "read-book": bookSchema,
  "read-text": z.object({ from: z.number().int().min(0), pages: z.array(pageSchema).min(1).max(PAGES_PER_ROW) }),
  /** One for each book: where you are. */
  "read-state": z.object({
    page: z.number().int().min(0).default(0),
    done: z.array(z.number().int().min(0)).max(MAX_PAGES).default([]),
    /** Seconds read so far on pages not finished yet, by page. */
    spent: z.record(z.string(), z.number()).default({}),
    /** Seconds on the whole book. */
    seconds: z.number().default(0),
    rule: ruleSchema.nullable().default(null),
    startedAt: z.iso.datetime(),
    lastAt: z.iso.datetime(),
    /** When reading time was last counted: no more time can be counted than has passed since. */
    tickAt: z.iso.datetime().nullable().default(null),
    finishedAt: z.iso.datetime().nullable().default(null),
  }),
  /** One for each day. */
  "read-day": z.object({ date: z.iso.date(), seconds: z.number().default(0), pages: z.number().int().default(0), words: z.number().int().default(0), books: z.record(z.string(), z.object({ title: z.string(), seconds: z.number(), pages: z.number().int() })).default({}) }),
  "read-mark": z.object({ type: z.enum(["bookmark", "highlight", "note"]), page: z.number().int().min(0).max(MAX_PAGES), start: z.number().int().min(0).default(0), end: z.number().int().min(0).default(0), quote: z.string().max(2000).default(""), note: z.string().max(4000).default(""), color: z.enum(["yellow", "green", "blue", "pink"]).default("yellow") }),
  "read-talk": z.object({ role: z.enum(["user", "assistant"]), text: z.string().min(1).max(8000), page: z.number().int().min(0), mode: z.enum(MODES), fixes: z.array(z.object({ said: z.string().max(400), better: z.string().max(400), why: z.string().max(400) })).max(6).default([]) }),
  "read-word": z.object({ word: word.min(1), meaning: z.string().max(1000).default(""), simple: z.string().max(1000).default(""), tamil: z.string().max(1000).default(""), phonetic: z.string().max(100).default(""), synonyms: z.array(z.string().max(60)).max(12).default([]), antonyms: z.array(z.string().max(60)).max(12).default([]), examples: z.array(z.string().max(500)).max(5).default([]), bookTitle: z.string().max(200).default(""), page: z.number().int().min(0).nullable().default(null), known: z.boolean().default(false) }),
  "read-journal": z.object({ type: z.enum(["quote", "thought", "reflection", "talk"]), text: z.string().trim().min(1, "Write something first.").max(8000), date: z.iso.date(), bookId: z.uuid().nullable().default(null), bookTitle: z.string().max(200).default(""), page: z.number().int().min(0).nullable().default(null), chapter: z.string().max(200).default("") }),
  "read-settings": settingsSchema,
} as const;
export type ReadKind = keyof typeof READ_KINDS;
export type ReadData<K extends ReadKind> = z.infer<(typeof READ_KINDS)[K]>;
export interface ReadRow<K extends ReadKind> {
  id: string;
  parentId: string | null;
  createdAt: string;
  data: ReadData<K>;
}
export type Book = ReadRow<"read-book">;
export type State = ReadData<"read-state">;
export type Mark = ReadRow<"read-mark">;
export type Talk = ReadRow<"read-talk">;
export type Word = ReadRow<"read-word">;
export type JournalEntry = ReadRow<"read-journal">;
export type ReadDay = ReadData<"read-day">;
export const JOURNAL_LABEL: Record<ReadData<"read-journal">["type"], string> = { quote: "Quote", thought: "Thought", reflection: "Chapter reflection", talk: "AI discussion" };

/** A book on the shelf, with where you are in it. */
export interface ShelfBook extends Book {
  state: State | null;
}

// ───────────────────────── Unlocking ─────────────────────────

export const countWords = (text: string) => text.match(/\S+/g)?.length ?? 0;
/** How long a page must be read before the next opens. */
export const secondsNeeded = (words: number, s: Pick<ReadingSettings, "wpm" | "strictness">) => Math.max(3, Math.round((words / s.wpm) * 60 * STRICTNESS_INFO[s.strictness].share));

type Shape = Pick<Book["data"], "pages" | "chapters">;
/** The chapter a page is in (its place in the list), or -1 before the first. */
export const chapterAt = (book: Pick<Shape, "chapters">, page: number) => book.chapters.findLastIndex((c) => c.page <= page);
export const chapterTitle = (book: Pick<Shape, "chapters">, page: number) => book.chapters[chapterAt(book, page)]?.title ?? "";
/** The last page of the chapter `page` is in. */
export const chapterEnd = (book: Shape, page: number) => (book.chapters[chapterAt(book, page) + 1]?.page ?? book.pages) - 1;

/** The first and last page that may be opened. */
export function openRange(book: Shape, rule: Pick<Rule, "unlock" | "from" | "to">, done: readonly number[]): { from: number; to: number } {
  const last = book.pages - 1;
  if (rule.unlock === "OPEN") return { from: 0, to: last };
  if (rule.unlock === "PORTION") {
    const from = Math.min(rule.from, last);
    return { from, to: Math.min(last, Math.max(from, rule.to)) };
  }
  const read = new Set(done);
  let next = 0;
  while (next < last && read.has(next)) next++;
  return { from: 0, to: rule.unlock === "PAGE" ? next : Math.min(last, chapterEnd(book, next)) };
}
export const mayOpen = (book: Shape, rule: Pick<Rule, "unlock" | "from" | "to">, done: readonly number[], page: number) => {
  const r = openRange(book, rule, done);
  return Number.isInteger(page) && page >= r.from && page <= r.to;
};
/** The furthest page the companion may know: the one being read, or the last one finished. */
export const knownTo = (state: Pick<State, "page" | "done">) => state.done.reduce((a, b) => Math.max(a, b), state.page);

/** Time counted for a report from the page: never more than has really passed since the last one. */
export const TICK_SECONDS = 10;
export function countable(seconds: number, tickAt: string | null, now: Date): number {
  if (!Number.isFinite(seconds) || seconds <= 0) return 0;
  const passed = tickAt ? (now.getTime() - new Date(tickAt).getTime()) / 1000 + 2 : TICK_SECONDS * 2;
  return Math.max(0, Math.min(seconds, passed, 120));
}

// ───────────────────────── Numbers ─────────────────────────

/** The plan a book starts with. */
export const ruleFrom = (s: ReadingSettings, pages: number): Rule => ({ unlock: s.unlock, from: 0, to: Math.min(pages - 1, 9), aloud: s.aloud, companion: s.companion });
export const percentRead = (b: ShelfBook) => (b.state ? Math.min(100, Math.round((new Set(b.state.done).size / b.data.pages) * 100)) : 0);
export const minutesLeft = (b: ShelfBook, wpm: number) => Math.round((b.data.words * (1 - percentRead(b) / 100)) / wpm);

const nextDay = (date: string, by: number) => new Date(Date.parse(`${date}T00:00:00Z`) + by * 86_400_000).toISOString().slice(0, 10);
/** A day counts from one minute of reading. */
export const counts = (d: Pick<ReadDay, "seconds">) => d.seconds >= 60;
/** Days in a row up to today (or yesterday, while today is not read yet), and the longest ever. */
export function streaks(days: readonly Pick<ReadDay, "date" | "seconds">[], today: string): { now: number; best: number } {
  const read = new Set(days.filter(counts).map((d) => d.date));
  let now = 0;
  for (let d = read.has(today) ? today : nextDay(today, -1); read.has(d); d = nextDay(d, -1)) now++;
  let best = 0;
  for (const date of read) {
    if (read.has(nextDay(date, -1))) continue;
    let run = 0;
    for (let d = date; read.has(d); d = nextDay(d, 1)) run++;
    best = Math.max(best, run);
  }
  return { now, best };
}
/** Words a minute over the pages finished, or null while there is too little to tell. */
export function readingSpeed(days: readonly Pick<ReadDay, "words" | "seconds">[]): number | null {
  const words = days.reduce((s, d) => s + d.words, 0);
  const seconds = days.reduce((s, d) => s + d.seconds, 0);
  return words >= 200 && seconds >= 60 ? Math.round(words / (seconds / 60)) : null;
}
/** The last `count` months, oldest first ("2027-01"). */
export function lastMonths(today: string, count: number): string[] {
  const y = +today.slice(0, 4);
  const m = +today.slice(5, 7) - 1;
  return Array.from({ length: count }, (_, i) => new Date(Date.UTC(y, m - (count - 1 - i), 1)).toISOString().slice(0, 7));
}
