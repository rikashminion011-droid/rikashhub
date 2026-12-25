import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addTile, computerMove, gradeGuess, newSnake, newSum, slide, stepSnake, stuck, winningLine, type Mark } from "@/features/break/games/logic";
import { EMPTY_BREAK, EMPTY_OUTBOX, addGuess, applyOutbox, bestAfter, wordOf, wordOver, wordToday, withoutSent, type Outbox } from "@/features/break/model";
import { loadBreak, saveBreak } from "@/features/break/server/service";
import { WORDS } from "@/features/break/words";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { plusDays } from "@/features/life/dates";
import { startTestDatabase, type TestDatabase } from "../db/test-database";

const TODAY = "2026-12-25";

describe("the games", () => {
  it("2048 joins each pair once and sees when it is stuck", () => {
    const row = (r: number[]) => [...r, ...Array<number>(12).fill(0)];
    expect(slide(row([2, 2, 2, 2]), "left")).toEqual({ board: row([4, 4, 0, 0]), gained: 8, moved: true });
    expect(slide(row([2, 0, 2, 4]), "right").board).toEqual(row([0, 0, 4, 4]));
    expect(slide(row([2, 4, 0, 0]), "left").moved).toBe(false);
    const down = slide([2, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 4, 0, 0, 0], "down").board;
    expect([down[8], down[12]]).toEqual([4, 4]);
    expect(addTile(row([2, 2, 2, 2]), () => 0)[4]).toBe(2);
    expect(stuck([2, 4, 2, 4, 4, 2, 4, 2, 2, 4, 2, 4, 4, 2, 4, 2])).toBe(true);
  });
  it("snake grows, cannot turn back on itself, and ends at a wall", () => {
    let s = newSnake(() => 0);
    s = { ...s, food: s.body[0]! + 1 };
    s = stepSnake(s, "left", () => 0);
    expect(s).toMatchObject({ direction: "right", eaten: 1, over: false });
    expect(s.body).toHaveLength(4);
    for (let i = 0; i < 20; i++) s = stepSnake(s, "right", () => 0.99);
    expect(s.over).toBe(true);
  });
  it("tic-tac-toe wins when it can, blocks, and never takes a full square", () => {
    const b = (t: string) => [...t].map((c) => (c === "." ? null : c)) as Mark[];
    expect(computerMove(b("XX.OO.X.."), () => 0)).toBe(5);
    expect(computerMove(b("XX..O...."), () => 0)).toBe(2);
    for (let i = 0; i < 50; i++) expect([6, 8]).toContain(computerMove(b("XOXXOO.X."), () => i / 50));
    expect(winningLine(b("X..X..X.."))).toEqual([0, 3, 6]);
  });
  it("grades a repeated letter only as often as the word holds it", () => {
    expect(gradeGuess("allow", "laugh")).toEqual(["elsewhere", "elsewhere", "no", "no", "no"]);
    expect(gradeGuess("great", "great")).toEqual(Array(5).fill("right"));
  });
  it("math answers are never below zero", () => {
    for (let i = 0; i < 300; i++) {
      const s = newSum(i % 40, Math.random);
      const [a, op, b] = s.text.split(" ");
      expect(s.answer).toBe(op === "+" ? +a! + +b! : op === "×" ? +a! * +b! : +a! - +b!);
      expect(s.answer).toBeGreaterThanOrEqual(0);
    }
  });
});

describe("the daily word", () => {
  it("has unique five-letter words and uses them all before repeating", () => {
    expect(WORDS.every((w) => /^[a-z]{5}$/.test(w))).toBe(true);
    expect(new Set(WORDS).size).toBe(WORDS.length);
    expect(new Set(WORDS.map((_, i) => wordOf(plusDays(TODAY, i)))).size).toBe(WORDS.length);
  });
  it("keeps a streak from day to day and allows one round a day", () => {
    let w = addGuess(wordToday(null, TODAY), "zzzzz");
    w = addGuess(w, wordOf(TODAY));
    expect(w).toMatchObject({ solved: true, streak: 1 });
    expect(addGuess(w, "about")).toBe(w);
    expect(wordToday(w, TODAY)).toBe(w);
    const next = addGuess(wordToday(w, "2026-12-26"), wordOf("2026-12-26"));
    expect(next.streak).toBe(2);
    expect(wordToday(w, "2026-12-27").streak).toBe(0);
    let lost = wordToday(next, "2026-12-27");
    for (let i = 0; i < 6; i++) lost = addGuess(lost, "zzzzz");
    expect([wordOver(lost), lost.streak]).toEqual([true, 0]);
  });
});

const played: Outbox = { seconds: { [TODAY]: 100 }, results: [{ game: "memory", score: 14 }, { game: "memory", score: 11 }, { game: "tictactoe", score: 1 }, { game: "2048", score: 900 }], word: { date: TODAY, guesses: ["about"], solved: false, streak: 0 } };

describe("play waiting to be saved", () => {
  it("shows with the account's figures, and leaves only what came after the save", () => {
    const shown = applyOutbox({ ...EMPTY_BREAK, date: TODAY, seconds: 50, games: { memory: { best: 12, plays: 3 } } }, played, TODAY);
    expect(shown).toMatchObject({ seconds: 150, games: { memory: { best: 11, plays: 5 }, tictactoe: { best: 1, plays: 1 } }, word: { guesses: ["about"] } });
    expect(applyOutbox({ ...EMPTY_BREAK, date: "2026-12-24", seconds: 900 }, EMPTY_OUTBOX, TODAY).seconds).toBe(0);
    const more: Outbox = { ...played, seconds: { [TODAY]: 130 }, results: [...played.results, { game: "snake", score: 3 }] };
    expect(withoutSent(more, played)).toEqual({ seconds: { [TODAY]: 30 }, results: [{ game: "snake", score: 3 }], word: null });
    expect([bestAfter("memory", 10, 12), bestAfter("tictactoe", 4, 1), bestAfter("math", 9, 12)]).toEqual([10, 5, 12]);
  });
});

const A = { id: "55555555-5555-4555-8555-555555555555", email: "b@example.com", name: "B" };
let database: TestDatabase;
let db: TestDatabase["prisma"];
beforeAll(async () => {
  database = await startTestDatabase();
  db = database.prisma;
  await ensureUserSetup(db, A);
});
afterAll(async () => {
  await database?.close();
});

describe("break records", () => {
  it("adds time and keeps bests, and never lets an older round of the word replace a later one", async () => {
    await saveBreak(db, A.id, played, TODAY);
    await saveBreak(db, A.id, { seconds: { [TODAY]: 20, "2020-01-01": 500 }, results: [{ game: "memory", score: 20 }, { game: "tictactoe", score: 1 }, { game: "tictactoe", score: 0 }], word: { date: TODAY, guesses: [], solved: false, streak: 0 } }, TODAY);
    const data = await loadBreak(db, A.id, 15, TODAY);
    expect(data).toMatchObject({ seconds: 120, limitMinutes: 15, games: { memory: { best: 11, plays: 3 }, tictactoe: { best: 2, plays: 3 }, "2048": { best: 900, plays: 1 } }, word: { guesses: ["about"] } });
    expect(await db.breakDay.count({ where: { userId: A.id } })).toBe(1);
    expect((await loadBreak(db, A.id, 15, "2026-12-26")).seconds).toBe(0);
  });
});
