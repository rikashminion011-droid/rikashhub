import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { fixEnglish, freeAnswer, gist, names, passages } from "@/features/reading/companion";
import { DEFAULT_SETTINGS, countWords, countable, knownTo, lastMonths, mayOpen, openRange, readingSpeed, secondsNeeded, streaks, type Rule } from "@/features/reading/model";
import { converse } from "@/features/reading/server/companion";
import { forms, fromDictionary, plainForm } from "@/features/reading/server/lookup";
import { addMark, addPages, addRead, deleteBook, finishBook, getReadingSettings, listBooks, listDays, listMarks, listRead, nextReading, openPage, remindReading, saveReadingSettings, setRule, startBook, tick } from "@/features/reading/server/service";
import { chaptersOf, paginate, pdfParagraphs, readTxt, sentences, type PdfLine } from "@/features/reading/text";
import { startTestDatabase, type TestDatabase } from "../db/test-database";

const sentence = (i: number) => `Sentence ${i} tells how Arjun walked to the old harbour and waited for Meera there.`;
const long = (n: number) => Array.from({ length: n }, (_, i) => sentence(i)).join(" ");

describe("book text", () => {
  it("cuts pages at sentences, starts chapters on a new page and loses no word", () => {
    const raw = [{ title: "One", paragraphs: [long(60)] }, { title: "Two", paragraphs: ["Short.", long(5)] }];
    const p = paginate(raw, 100);
    expect(p.chapters.map((c) => c.title)).toEqual(["One", "Two"]);
    expect(p.pages[p.chapters[1]!.page]!.t.startsWith("Short.")).toBe(true);
    for (const x of p.pages) {
      expect(countWords(x.t)).toBeLessThanOrEqual(115);
      expect(x.t).toMatch(/\.$/);
    }
    expect(p.pages.map((x) => x.t).join(" ").split(/\s+/).join(" ")).toBe(raw.flatMap((c) => c.paragraphs).join(" "));
    expect(p.words).toBe(countWords(raw.flatMap((c) => c.paragraphs).join(" ")));
  });
  it("breaks a text with no full stop too", () => {
    expect(paginate([{ title: "x", paragraphs: ["word ".repeat(1000)] }], 100).pages).toHaveLength(10);
  });
  it("finds sentences, covering all of the text", () => {
    const t = 'Mr. Rao came in. "Why?" she asked. He said nothing… Then J. K. left!\n\nA new day.';
    const s = sentences(t).map((x) => t.slice(x.start, x.end));
    expect(s.join("")).toBe(t);
    expect(s.map((x) => x.trim())).toEqual(["Mr. Rao came in.", '"Why?" she asked.', "He said nothing…", "Then J. K. left!", "A new day."]);
  });
  it("reads a text book's title, author and chapters", () => {
    const b = readTxt("Title: The Sea\nAuthor: A. Nair\n\n*** START OF THE BOOK ***\n\nChapter 1\n\nChapter 2\n\nChapter 1\n\nHe ran\r\nfast.\n\nChapter 2: Home\n\nShe slept.\n\n*** END OF THE BOOK ***\nlicence", "sea.txt");
    expect(b).toMatchObject({ title: "The Sea", author: "A. Nair" });
    expect(b.chapters).toEqual([{ title: "Chapter 1", paragraphs: ["He ran fast."] }, { title: "Chapter 2: Home", paragraphs: ["She slept."] }]);
    expect(readTxt("The Quiet Harbour\nby A. Writer\n\nIt was night.", "x.txt")).toMatchObject({ title: "The Quiet Harbour", author: "A. Writer" });
    expect(readTxt("It was night.", "the-quiet_harbour.txt").title).toBe("the quiet harbour");
    expect(chaptersOf(["Only text."], "My book")[0]!.title).toBe("My book");
  });
  it("joins a PDF's lines, without running titles and page numbers", () => {
    const line = (text: string, y: number, right = 300): PdfLine => ({ text, x: 50, y, height: 10, right });
    const pages = Array.from({ length: 5 }, (_, i) => [line("THE SEA", 10), line(`It was a won-`, 40), line("derful day and", 54), line(i < 4 ? "the boat went" : "the end.", 68), line(String(i + 1), 400, 60)]);
    const text = pdfParagraphs(pages).map((p) => p.text).join("\n");
    expect(text).not.toContain("SEA");
    expect(text).not.toMatch(/\d/);
    expect(text.startsWith("It was a wonderful day and the boat went It was a wonderful day")).toBe(true);
    expect(text.endsWith("the end.")).toBe(true);
  });
});

describe("unlocking", () => {
  const book = { pages: 10, chapters: [{ title: "A", page: 0 }, { title: "B", page: 4 }] };
  const rule = (unlock: Rule["unlock"], from = 0, to = 0) => ({ unlock, from, to });
  it("opens what the plan says", () => {
    expect(openRange(book, rule("PAGE"), [])).toEqual({ from: 0, to: 0 });
    expect(openRange(book, rule("PAGE"), [0, 1, 5])).toEqual({ from: 0, to: 2 });
    expect(openRange(book, rule("CHAPTER"), [])).toEqual({ from: 0, to: 3 });
    expect(openRange(book, rule("CHAPTER"), [0, 1, 2, 3])).toEqual({ from: 0, to: 9 });
    expect(openRange(book, rule("PORTION", 3, 5), [])).toEqual({ from: 3, to: 5 });
    expect(mayOpen(book, rule("PORTION", 3, 5), [], 6)).toBe(false);
    expect(mayOpen(book, rule("OPEN"), [], 9)).toBe(true);
  });
  it("counts no more time than has passed", () => {
    const now = new Date("2027-01-02T10:00:10Z");
    expect(countable(3600, "2027-01-02T10:00:00Z", now)).toBe(12);
    expect(countable(8, "2027-01-02T10:00:00Z", now)).toBe(8);
    expect(countable(-5, null, now)).toBe(0);
    expect(secondsNeeded(180, { wpm: 180, strictness: "STRICT" })).toBe(60);
    expect(knownTo({ page: 2, done: [0, 5] })).toBe(5);
  });
  it("counts streaks, speed and months", () => {
    const d = (date: string, seconds = 120) => ({ date, seconds });
    expect(streaks([d("2026-12-30"), d("2026-12-31"), d("2027-01-01"), d("2026-12-20"), d("2027-01-02", 20)], "2027-01-02")).toEqual({ now: 3, best: 3 });
    expect(streaks([], "2027-01-02")).toEqual({ now: 0, best: 0 });
    expect(readingSpeed([{ words: 400, seconds: 120 }])).toBe(200);
    expect(lastMonths("2027-01-02", 3)).toEqual(["2026-11", "2026-12", "2027-01"]);
  });
});

describe("free companion and words", () => {
  const pages = [{ n: 0, t: `The boat was old. In the evening Arjun sat by it, and Arjun waited. ${long(4)}` }, { n: 1, t: "Then Meera gave Arjun the letter. He was afraid to open it, because Meera was crying." }];
  const ask = (text: string, mode: "BUDDY" | "DEVIL" = "BUDDY") => freeAnswer({ text, mode, pages, page: 1, turn: 0, fix: true });
  it("answers from the pages reached and refuses what comes later", () => {
    expect(names(pages)).toContain("Arjun");
    expect(passages(pages, "What about the letter?", 1)[0]).toMatchObject({ n: 1 });
    expect(ask("Who is Meera?").text).toContain("(page 2)");
    expect(ask("How does the story end?").text).toContain("up to page 2");
    expect(ask("Summarise this page").text).toContain("page 2");
    expect(gist(pages, 2)).toHaveLength(2);
    // A view is talked about, not looked up.
    expect(ask("I think Meera is very brave here").text).not.toContain("shown us");
  });
  it("corrects common slips and leaves good English alone", () => {
    expect(fixEnglish("I think he don't like the sea")[0]).toMatchObject({ said: "he don't", better: "he doesn't" });
    expect(fixEnglish("I thinks Meera are brave because she climb every night.", ["Meera"]).map((f) => f.better)).toEqual(["Meera is", "I think", "she climbs"]);
    expect(fixEnglish("Why did she climb? I think he tries, and Meera and Arjun are friends.", ["Meera", "Arjun"])).toEqual([]);
    expect(fixEnglish("He didn't went home")[0]!.better).toBe("didn't go");
    expect(fixEnglish("She was happy because he came back.")).toEqual([]);
    expect(ask("I am agree with him").fixes[0]!.better).toContain("I agree");
  });
  it("reads a dictionary answer, everyday meanings first", () => {
    const m = fromDictionary([{ word: "run", phonetic: "/rʌn/", meanings: [{ partOfSpeech: "verb", synonyms: ["sprint"], antonyms: [], definitions: [{ definition: "(archaic) To flow." }, { definition: "To move fast on foot.", example: "Run!" }] }] }])!;
    expect(m).toMatchObject({ word: "run", simple: "To move fast on foot.", synonyms: ["sprint"], examples: ["Run!"] });
    expect(fromDictionary({ title: "No Definitions Found" })).toBeNull();
    expect(plainForm([{ text: "Predicted; expected." }, { text: "simple past and past participle of promise" }])).toBe("promise");
    expect(plainForm([{ text: "plural of city" }])).toBe("city");
    expect(plainForm([{ text: "A thing of beauty." }])).toBeNull();
    expect(forms("running")).toContain("run");
    expect(forms("cities")).toContain("city");
  });
});

describe("the library", () => {
  const user = { id: "00000000-0000-4000-8000-0000000000b1", email: "read@example.com", name: "Read" };
  const other = { id: "00000000-0000-4000-8000-0000000000b2", email: "read2@example.com", name: "Read 2" };
  let t: TestDatabase;
  let bookId: string;
  const pages = Array.from({ length: 30 }, (_, i) => ({ t: `Page number ${i} secret${i} here. ${long(4)}`, c: i < 10 ? 0 : 1 }));
  const at = (s: number) => new Date(Date.parse("2027-01-02T10:00:00Z") + s * 1000);
  beforeAll(async () => {
    t = await startTestDatabase();
    await ensureUserSetup(t.prisma, user);
    await ensureUserSetup(t.prisma, other);
    bookId = await startBook(t.prisma, user.id, { title: "The Sea", author: "A", format: "TXT", pages: 30, words: 1800, chapters: [{ title: "One", page: 0 }, { title: "Two", page: 10 }] });
    await expect(finishBook(t.prisma, user.id, bookId)).rejects.toThrow("did not arrive");
    expect(await listBooks(t.prisma, user.id)).toEqual([]);
    await addPages(t.prisma, user.id, bookId, 0, pages.slice(0, 25));
    await addPages(t.prisma, user.id, bookId, 25, pages.slice(25));
    await finishBook(t.prisma, user.id, bookId);
  }, 120_000);
  afterAll(() => t?.close());

  it("keeps a page locked until the one before is really read", async () => {
    const first = await openPage(t.prisma, user.id, bookId, null, at(0));
    expect(first).toMatchObject({ page: 0, open: { from: 0, to: 0 } });
    await expect(openPage(t.prisma, user.id, bookId, 1, at(1))).rejects.toThrow("still locked");
    await expect(tick(t.prisma, user.id, { bookId, page: 1, seconds: 60, atEnd: true }, at(1))).rejects.toThrow("still locked");
    // Claiming an hour after two seconds does not help, nor does time without reaching the end.
    expect((await tick(t.prisma, user.id, { bookId, page: 0, seconds: 3600, atEnd: true }, at(2))).finished).toBe(false);
    expect((await tick(t.prisma, user.id, { bookId, page: 0, seconds: first.need + 5, atEnd: false }, at(60))).finished).toBe(false);
    const done = await tick(t.prisma, user.id, { bookId, page: 0, seconds: 1, atEnd: true }, at(61));
    expect(done).toMatchObject({ finished: true, open: { to: 1 } });
    expect((await openPage(t.prisma, user.id, bookId, 1, at(62))).text).toContain("secret1");
    const [day] = await listDays(t.prisma, user.id);
    expect(day).toMatchObject({ date: "2027-01-02", pages: 1 });
    expect(day!.seconds).toBeGreaterThan(10);
  });

  it("does not let the companion know a page not reached", async () => {
    const reply = await converse(t.prisma, user.id, bookId, "Tell me about secret7 and secret2", "BUDDY");
    expect(reply.smart).toBe(false);
    expect(reply.talk[1]!.data.text).not.toMatch(/secret([2-9]|\d\d)/);
    expect((await converse(t.prisma, user.id, bookId, "What is secret1?", "BUDDY")).talk[1]!.data.text).toContain("secret1");
    expect(await listRead(t.prisma, user.id, "read-talk", { parentId: bookId })).toHaveLength(4);
    await expect(converse(t.prisma, other.id, bookId, "hi", "BUDDY")).rejects.toThrow("no longer");
  });

  it("follows the plan chosen for the book", async () => {
    const portion = { unlock: "PORTION" as const, from: 11, to: 13, aloud: true, companion: false };
    expect(await setRule(t.prisma, user.id, bookId, portion, at(100))).toMatchObject({ page: 11, open: { from: 11, to: 13 } });
    await expect(openPage(t.prisma, user.id, bookId, 14, at(101))).rejects.toThrow("locked");
    await expect(addMark(t.prisma, user.id, bookId, { type: "bookmark", page: 20 })).rejects.toThrow("locked");
    await expect(setRule(t.prisma, user.id, bookId, { ...portion, to: 30 })).rejects.toThrow("from 1 to 30");
    // Back to page by page: the place is kept.
    expect(await setRule(t.prisma, user.id, bookId, { ...portion, unlock: "PAGE" }, at(102))).toMatchObject({ page: 11, open: { from: 0, to: 11 } });
  });

  it("keeps settings, marks and one reminder for each book", async () => {
    await saveReadingSettings(t.prisma, user.id, { look: "sepia" });
    expect(await saveReadingSettings(t.prisma, user.id, { rate: 2.5 })).toEqual({ ...DEFAULT_SETTINGS, look: "sepia", rate: 2.5 });
    await expect(saveReadingSettings(t.prisma, user.id, { rate: 9 })).rejects.toThrow();
    expect(await getReadingSettings(t.prisma, other.id)).toEqual(DEFAULT_SETTINGS);
    await addMark(t.prisma, user.id, bookId, { type: "highlight", page: 2, start: 0, end: 4, quote: "Page" });
    expect(await listMarks(t.prisma, user.id, bookId)).toHaveLength(1);
    const soon = new Date(Date.now() + 3_600_000);
    await remindReading(t.prisma, user.id, bookId, soon, false);
    await remindReading(t.prisma, user.id, bookId, new Date(soon.getTime() + 60_000), true);
    expect(await t.prisma.userReminder.count({ where: { userId: user.id, sourceType: "reading", deletedAt: null } })).toBe(1);
    expect((await nextReading(t.prisma, user.id, bookId))!.daily).toBe(true);
    await expect(remindReading(t.prisma, user.id, bookId, new Date(0), false)).rejects.toThrow("not passed");
  });

  it("deletes a book with its text, keeping the words and days", async () => {
    await addRead(t.prisma, user.id, "read-word", { word: "harbour" });
    await deleteBook(t.prisma, other.id, bookId);
    expect(await listBooks(t.prisma, user.id)).toHaveLength(1);
    await deleteBook(t.prisma, user.id, bookId);
    expect(await listBooks(t.prisma, user.id)).toEqual([]);
    expect(await t.prisma.hubItem.count({ where: { userId: user.id, kind: { in: ["read-text", "read-talk", "read-mark", "read-state"] } } })).toBe(0);
    expect(await listRead(t.prisma, user.id, "read-word")).toHaveLength(1);
    expect(await listDays(t.prisma, user.id)).toHaveLength(1);
    expect(await nextReading(t.prisma, user.id, bookId)).toBeNull();
  });
});
