import { createHash } from "node:crypto";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { ExpenseError } from "@/features/expenses/server/service";
import { istDateOf } from "@/features/quick-pay/datetime";
import { DEFAULT_SETTINGS, PAGES_PER_ROW, READ_KINDS, countWords, countable, mayOpen, openRange, ruleFrom, secondsNeeded, settingsSchema, type Book, type Mark, type ReadData, type ReadDay, type ReadKind, type ReadRow, type ReadingSettings, type Rule, type ShelfBook, type State } from "../model";

/** AI Reading Lounge's records (see model.ts), kept in hub_items. */

type Db = PrismaClient | Prisma.TransactionClient;
const GONE = "That book is no longer in your library.";

/** One row for one thing (a day, a book's place), whichever device writes it: its id is worked out from what it is for. */
export function keyedId(userId: string, kind: ReadKind, key: string): string {
  const h = createHash("sha256").update(`${userId}|${kind}|${key}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export async function listRead<K extends ReadKind>(db: Db, userId: string, kind: K, where: { parentId?: string; take?: number } = {}): Promise<ReadRow<K>[]> {
  const rows = await db.hubItem.findMany({ where: { userId, kind, deletedAt: null, ...(where.parentId ? { parentId: where.parentId } : {}) }, orderBy: [{ createdAt: "desc" }, { id: "asc" }], take: where.take ?? 5000 });
  return rows.reverse().flatMap((r) => {
    const data = READ_KINDS[kind].safeParse(r.data);
    return data.success ? [{ id: r.id, parentId: r.parentId, createdAt: r.createdAt.toISOString(), data: data.data as ReadData<K> }] : [];
  });
}
async function one<K extends ReadKind>(db: Db, userId: string, kind: K, id: string): Promise<ReadRow<K> | null> {
  const r = await db.hubItem.findFirst({ where: { id, userId, kind, deletedAt: null } });
  const data = r ? READ_KINDS[kind].safeParse(r.data) : null;
  return r && data?.success ? { id: r.id, parentId: r.parentId, createdAt: r.createdAt.toISOString(), data: data.data as ReadData<K> } : null;
}
const json = (v: unknown) => v as Prisma.InputJsonValue;
function checked<K extends ReadKind>(kind: K, data: unknown): ReadData<K> {
  const r = READ_KINDS[kind].safeParse(data);
  if (r.success) return r.data as ReadData<K>;
  const message = r.error.issues[0]?.message;
  throw new ExpenseError(message && !/^(Invalid|Too)/.test(message) ? message : "Check what you entered.");
}
export async function addRead<K extends ReadKind>(db: Db, userId: string, kind: K, data: unknown, parentId: string | null = null, position = 0): Promise<ReadRow<K>> {
  const value = checked(kind, data);
  const r = await db.hubItem.create({ data: { userId, kind, parentId, data: json(value), position } });
  return { id: r.id, parentId, createdAt: r.createdAt.toISOString(), data: value };
}
export async function changeRead<K extends ReadKind>(db: Db, userId: string, kind: K, id: string, patch: Partial<ReadData<K>>): Promise<void> {
  const old = await one(db, userId, kind, id);
  if (!old) throw new ExpenseError("That no longer exists.");
  await db.hubItem.update({ where: { id }, data: { data: json(checked(kind, { ...old.data, ...patch })) } });
}
export async function removeRead(db: Db, userId: string, kind: ReadKind, id: string): Promise<void> {
  await db.hubItem.updateMany({ where: { id, userId, kind }, data: { deletedAt: new Date() } });
}
/** Writes the one row of a day, a book's place or the settings. */
async function put<K extends ReadKind>(db: Db, userId: string, kind: K, key: string, data: unknown, parentId: string | null = null) {
  const id = keyedId(userId, kind, key);
  const value = json(checked(kind, data));
  await db.hubItem.upsert({ where: { id }, create: { id, userId, kind, parentId, data: value }, update: { data: value, deletedAt: null } });
}
/** One change at a time for each account, so two devices never lose each other's reading time. */
const locked = <T>(db: PrismaClient, userId: string, run: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> =>
  db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`reading:${userId}`}))`;
      return run(tx);
    },
    { timeout: 15_000, maxWait: 10_000 },
  );

// ───────────────────────── Settings ─────────────────────────

export async function getReadingSettings(db: Db, userId: string): Promise<ReadingSettings> {
  return (await one(db, userId, "read-settings", keyedId(userId, "read-settings", "")))?.data ?? DEFAULT_SETTINGS;
}
export async function saveReadingSettings(db: PrismaClient, userId: string, patch: unknown): Promise<ReadingSettings> {
  const part = settingsSchema.partial().safeParse(patch);
  if (!part.success) throw new ExpenseError("Check the settings.");
  // Only what was sent: a missing choice must not go back to its default.
  const sent = Object.fromEntries(Object.entries(part.data).filter(([k]) => k in (patch as object)));
  return locked(db, userId, async (tx) => {
    const next = { ...(await getReadingSettings(tx, userId)), ...sent };
    await put(tx, userId, "read-settings", "", next);
    return next;
  });
}

// ───────────────────────── Books ─────────────────────────

export async function getBook(db: Db, userId: string, bookId: string): Promise<Book> {
  const b = await one(db, userId, "read-book", bookId);
  if (!b) throw new ExpenseError(GONE);
  return b;
}
const readState = async (db: Db, userId: string, bookId: string) => (await one(db, userId, "read-state", keyedId(userId, "read-state", bookId)))?.data ?? null;

/** The shelf: the book read last comes first. */
export async function listBooks(db: Db, userId: string): Promise<ShelfBook[]> {
  const [books, states] = await Promise.all([listRead(db, userId, "read-book"), listRead(db, userId, "read-state")]);
  const of = new Map(states.map((s) => [s.parentId, s.data]));
  return books
    .filter((b) => b.data.ready)
    .map((b) => ({ ...b, state: of.get(b.id) ?? null }))
    .sort((a, b) => (b.state?.lastAt ?? b.createdAt).localeCompare(a.state?.lastAt ?? a.createdAt));
}

/** Starts an import. Ones broken off an hour ago or more are cleared away. */
export async function startBook(db: PrismaClient, userId: string, meta: unknown): Promise<string> {
  const unfinished = (await listRead(db, userId, "read-book")).filter((b) => !b.data.ready && Date.now() - new Date(b.createdAt).getTime() > 3_600_000);
  for (const b of unfinished) await deleteBook(db, userId, b.id);
  if ((await listRead(db, userId, "read-book")).length >= 200) throw new ExpenseError("Your library holds 200 books. Delete one first.");
  return (await addRead(db, userId, "read-book", { ...(meta as object), ready: false })).id;
}
export async function addPages(db: PrismaClient, userId: string, bookId: string, from: number, pages: readonly { t: string; c: number }[]): Promise<void> {
  const book = await getBook(db, userId, bookId);
  if (book.data.ready) throw new ExpenseError("This book is already in your library.");
  if (from % PAGES_PER_ROW || from + pages.length > book.data.pages) throw new ExpenseError("The book's pages did not arrive in order. Try again.");
  const rows = [];
  for (let i = 0; i < pages.length; i += PAGES_PER_ROW) rows.push({ userId, kind: "read-text", parentId: bookId, position: (from + i) / PAGES_PER_ROW, data: json(checked("read-text", { from: from + i, pages: pages.slice(i, i + PAGES_PER_ROW) })) });
  await db.hubItem.createMany({ data: rows });
}
export async function finishBook(db: PrismaClient, userId: string, bookId: string): Promise<void> {
  const book = await getBook(db, userId, bookId);
  const rows = await db.hubItem.count({ where: { userId, kind: "read-text", parentId: bookId, deletedAt: null } });
  if (rows !== Math.ceil(book.data.pages / PAGES_PER_ROW)) throw new ExpenseError("Some pages did not arrive. Import the book again.");
  await changeRead(db, userId, "read-book", bookId, { ready: true });
}
/** The book's text, cover, place, marks and conversation go for good. Saved words, the journal and the reading days stay. */
export async function deleteBook(db: PrismaClient, userId: string, bookId: string): Promise<void> {
  const book = await one(db, userId, "read-book", bookId);
  if (!book) return;
  await db.$transaction([
    db.hubItem.deleteMany({ where: { userId, parentId: bookId, kind: { startsWith: "read-" } } }),
    db.hubItem.deleteMany({ where: { userId, id: bookId, kind: "read-book" } }),
    ...(book.data.coverId ? [db.hubFile.deleteMany({ where: { userId, id: book.data.coverId } })] : []),
    db.userReminder.updateMany({ where: { userId, sourceType: "reading", sourceId: bookId, deletedAt: null }, data: { deletedAt: new Date() } }),
  ]);
}

/** Pages as they were stored. Callers check first that they may be seen. */
async function textOf(db: Db, userId: string, bookId: string, from: number, to: number): Promise<{ n: number; t: string }[]> {
  const rows = await db.hubItem.findMany({ where: { userId, kind: "read-text", parentId: bookId, deletedAt: null, position: { gte: Math.floor(from / PAGES_PER_ROW), lte: Math.floor(to / PAGES_PER_ROW) } }, orderBy: { position: "asc" } });
  return rows.flatMap((r) => {
    const d = READ_KINDS["read-text"].parse(r.data);
    return d.pages.map((p, i) => ({ n: d.from + i, t: p.t })).filter((p) => p.n >= from && p.n <= to);
  });
}
/** What the companion may read: pages from the start of what is open to the furthest page reached. */
export async function knownText(db: Db, userId: string, book: Book, state: State | null, settings: ReadingSettings, to: number): Promise<{ n: number; t: string }[]> {
  const range = openRange(book.data, state?.rule ?? ruleFrom(settings, book.data.pages), state?.done ?? []);
  const seen = new Set(state?.done ?? []);
  return (await textOf(db, userId, book.id, 0, to)).filter((p) => seen.has(p.n) || (p.n >= range.from && p.n <= range.to));
}

// ───────────────────────── Reading ─────────────────────────

export interface OpenPage {
  state: State;
  page: number;
  text: string;
  /** Seconds this page asks for before the next opens, and how many are read. */
  need: number;
  /** The pages that may be opened. */
  open: { from: number; to: number };
}

const fresh = (now: Date): State => READ_KINDS["read-state"].parse({ startedAt: now.toISOString(), lastAt: now.toISOString() });
async function answer(db: Db, userId: string, book: Book, state: State, settings: ReadingSettings): Promise<OpenPage> {
  const rule = state.rule ?? ruleFrom(settings, book.data.pages);
  const text = (await textOf(db, userId, book.id, state.page, state.page))[0]?.t ?? "";
  return { state, page: state.page, text, need: secondsNeeded(countWords(text), settings), open: openRange(book.data, rule, state.done) };
}

/** Opens a page (or the one you were on). One that is locked is refused. */
export async function openPage(db: PrismaClient, userId: string, bookId: string, page: number | null, now = new Date()): Promise<OpenPage> {
  return locked(db, userId, async (tx) => {
    const [book, old, settings] = await Promise.all([getBook(tx, userId, bookId), readState(tx, userId, bookId), getReadingSettings(tx, userId)]);
    const state = old ?? fresh(now);
    const rule = state.rule ?? ruleFrom(settings, book.data.pages);
    const range = openRange(book.data, rule, state.done);
    if (page !== null && !mayOpen(book.data, rule, state.done, page)) throw new ExpenseError("That page is still locked.");
    const next = { ...state, page: page ?? Math.min(range.to, Math.max(range.from, state.page)), lastAt: now.toISOString(), tickAt: now.toISOString() };
    await put(tx, userId, "read-state", bookId, next, bookId);
    return answer(tx, userId, book, next, settings);
  });
}

/** How this book is to be read from now on. */
export async function setRule(db: PrismaClient, userId: string, bookId: string, rule: Rule, now = new Date()): Promise<OpenPage> {
  return locked(db, userId, async (tx) => {
    const [book, old, settings] = await Promise.all([getBook(tx, userId, bookId), readState(tx, userId, bookId), getReadingSettings(tx, userId)]);
    if (rule.unlock === "PORTION" && (rule.from > rule.to || rule.to >= book.data.pages)) throw new ExpenseError(`Choose pages from 1 to ${book.data.pages}, the first before the last.`);
    const state = old ?? fresh(now);
    // Coming from an open book or a portion, the pages before this one count as read, so the place is not lost.
    const stepped = rule.unlock === "PAGE" || rule.unlock === "CHAPTER";
    const was = state.rule?.unlock;
    const done = stepped && (was === "OPEN" || was === "PORTION") ? [...new Set([...state.done, ...Array.from({ length: state.page }, (_, i) => i)])].sort((a, b) => a - b) : state.done;
    const range = openRange(book.data, rule, done);
    const next = { ...state, rule, done, page: Math.min(range.to, Math.max(range.from, state.page)), lastAt: now.toISOString() };
    await put(tx, userId, "read-state", bookId, next, bookId);
    return answer(tx, userId, book, next, settings);
  });
}

export interface Tick {
  state: State;
  open: { from: number; to: number };
  /** The page was finished by this report. */
  finished: boolean;
  /** So was the book. */
  bookDone: boolean;
}
/** Reading time from the page. The page is finished when enough time was spent and its end was seen. */
export async function tick(db: PrismaClient, userId: string, t: { bookId: string; page: number; seconds: number; atEnd: boolean }, now = new Date()): Promise<Tick> {
  return locked(db, userId, async (tx) => {
    const [book, old, settings] = await Promise.all([getBook(tx, userId, t.bookId), readState(tx, userId, t.bookId), getReadingSettings(tx, userId)]);
    const state = old ?? fresh(now);
    const rule = state.rule ?? ruleFrom(settings, book.data.pages);
    if (!mayOpen(book.data, rule, state.done, t.page)) throw new ExpenseError("That page is still locked.");
    const seconds = countable(t.seconds, state.tickAt, now);
    const was = state.done.includes(t.page);
    const have = (state.spent[t.page] ?? 0) + seconds;
    const words = was ? 0 : countWords((await textOf(tx, userId, t.bookId, t.page, t.page))[0]?.t ?? "");
    const finished = !was && t.atEnd && have >= secondsNeeded(words, settings);
    const spent = { ...state.spent };
    if (was || finished) delete spent[t.page];
    else spent[t.page] = have;
    const done = finished ? [...state.done, t.page].sort((a, b) => a - b) : state.done;
    const bookDone = finished && !state.finishedAt && done.length >= book.data.pages;
    const at = now.toISOString();
    const next: State = { ...state, done, spent, seconds: state.seconds + seconds, lastAt: at, tickAt: at, finishedAt: bookDone ? at : state.finishedAt };
    await put(tx, userId, "read-state", t.bookId, next, t.bookId);
    if (seconds || finished) {
      const date = istDateOf(now);
      const day = (await one(tx, userId, "read-day", keyedId(userId, "read-day", date)))?.data ?? READ_KINDS["read-day"].parse({ date });
      const mine = day.books[t.bookId] ?? { title: "", seconds: 0, pages: 0 };
      const page = finished ? 1 : 0;
      await put(tx, userId, "read-day", date, { ...day, seconds: day.seconds + seconds, pages: day.pages + page, words: day.words + (finished ? words : 0), books: { ...day.books, [t.bookId]: { title: book.data.title, seconds: mine.seconds + seconds, pages: mine.pages + page } } });
    }
    return { state: next, open: openRange(book.data, rule, done), finished, bookDone };
  });
}

export const listDays = async (db: Db, userId: string): Promise<ReadDay[]> => (await listRead(db, userId, "read-day")).map((d) => d.data).sort((a, b) => a.date.localeCompare(b.date));
export const listMarks = (db: Db, userId: string, bookId?: string): Promise<Mark[]> => listRead(db, userId, "read-mark", { parentId: bookId });
/** A mark goes only on a page that is open. */
export async function addMark(db: PrismaClient, userId: string, bookId: string, data: unknown): Promise<Mark> {
  const [book, state, settings] = await Promise.all([getBook(db, userId, bookId), readState(db, userId, bookId), getReadingSettings(db, userId)]);
  const mark = checked("read-mark", data);
  if (!mayOpen(book.data, state?.rule ?? ruleFrom(settings, book.data.pages), state?.done ?? [], mark.page)) throw new ExpenseError("That page is still locked.");
  return addRead(db, userId, "read-mark", mark, bookId);
}

// ───────────────────────── When to read next ─────────────────────────

/** One reminder for each book: a new one takes the place of the last. */
export async function remindReading(db: PrismaClient, userId: string, bookId: string, dueAt: Date, daily: boolean, now = new Date()): Promise<void> {
  const book = await getBook(db, userId, bookId);
  if (dueAt <= now) throw new ExpenseError("Choose a time that has not passed yet.");
  await db.$transaction([
    db.userReminder.updateMany({ where: { userId, sourceType: "reading", sourceId: bookId, deletedAt: null, status: "ACTIVE" }, data: { deletedAt: now } }),
    db.userReminder.create({ data: { userId, title: `Time to read ${book.data.title}`.slice(0, 200), description: "Your book is waiting in the Reading Lounge.", dueAt, remindMe: true, repeat: daily ? "DAILY" : "NONE", sourceType: "reading", sourceId: bookId } }),
  ]);
}
export async function nextReading(db: PrismaClient, userId: string, bookId: string): Promise<{ at: string; daily: boolean } | null> {
  const r = await db.userReminder.findFirst({ where: { userId, sourceType: "reading", sourceId: bookId, deletedAt: null, status: "ACTIVE", dueAt: { gt: new Date() } }, orderBy: { dueAt: "asc" } });
  return r ? { at: r.dueAt.toISOString(), daily: r.repeat === "DAILY" } : null;
}
export const placeOf = readState;
