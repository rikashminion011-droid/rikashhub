import { z } from "zod";
import { dayDiff, plusDays } from "@/features/life/dates";
import { MORE_GAMES, type GameKind, type MoreId } from "./games/more/catalog";
import { WORDS } from "./words";

/**
 * The Break page: small games, as long as you like. Everything happens in the browser first (so it works with no internet)
 * and waits in an outbox there until it reaches the account.
 */

const FIRST = ["sprout", "2048", "memory", "snake", "tictactoe", "word", "math"] as const;
export type FirstId = (typeof FIRST)[number];
export type GameId = FirstId | MoreId;
export const GAMES: readonly GameId[] = [...FIRST, ...MORE_GAMES.map((g) => g.id)];
export const KINDS: readonly GameKind[] = [...new Set(MORE_GAMES.map((g) => g.kind))];

interface GameInfo {
  name: string;
  blurb: string;
  kind: GameKind;
  best: (n: number) => string;
}
const FIRST_INFO: Record<FirstId, GameInfo> = {
  sprout: { name: "Garden Run", kind: "Fast hands", blurb: "Run and jump through five gardens to the glasshouse.", best: (n) => `${n} points` },
  "2048": { name: "2048", kind: "Puzzles", blurb: "Slide the tiles and join equal numbers.", best: (n) => `${n} points` },
  memory: { name: "Memory match", kind: "Memory", blurb: "Find the eight pairs in as few moves as you can.", best: (n) => `${n} moves` },
  snake: { name: "Snake", kind: "Fast hands", blurb: "Eat, grow and do not bump into anything.", best: (n) => `${n} eaten` },
  tictactoe: { name: "Tic-tac-toe", kind: "Against the computer", blurb: "Three in a row against the computer.", best: (n) => `${n} ${n === 1 ? "win" : "wins"}` },
  word: { name: "Daily word", kind: "Words", blurb: "Guess the five-letter word. One round a day.", best: (n) => `${n}-day streak` },
  math: { name: "Math sprint", kind: "Numbers", blurb: "As many answers as you can in 60 seconds.", best: (n) => `${n} right` },
};
export const GAME_INFO = { ...FIRST_INFO, ...Object.fromEntries(MORE_GAMES.map((g) => [g.id, { ...g, best: String }])) } as Record<GameId, GameInfo>;

/** The best score after a new one: the fewest moves in Memory, all wins added up in Tic-tac-toe, the highest in the rest. */
export function bestAfter(game: GameId, best: number | null, score: number): number {
  if (best === null) return score;
  return game === "memory" ? Math.min(best, score) : game === "tictactoe" ? best + score : Math.max(best, score);
}

export const MAX_GUESSES = 6;
export const wordStateSchema = z.object({ date: z.iso.date(), guesses: z.array(z.string().regex(/^[a-z]{5}$/)).max(MAX_GUESSES), solved: z.boolean(), streak: z.number().int().min(0).max(100_000) });
export type WordState = z.infer<typeof wordStateSchema>;
export const wordOver = (w: WordState) => w.solved || w.guesses.length >= MAX_GUESSES;

/** The word of a day: the same for the whole day, on every device, with or without internet. */
export function wordOf(date: string): string {
  const n = WORDS.length;
  // 101 shares no factor with the list's length, so every word comes once before any repeats.
  return WORDS[(((dayDiff("2026-01-01", date) * 101 + 37) % n) + n) % n]!;
}

/** Today's round, continuing the saved one when it is from today. */
export const wordToday = (saved: WordState | null, today: string): WordState => (saved?.date === today ? saved : { date: today, guesses: [], solved: false, streak: saved && saved.solved && saved.date === plusDays(today, -1) ? saved.streak : 0 });

export function addGuess(w: WordState, guess: string): WordState {
  if (wordOver(w)) return w;
  const guesses = [...w.guesses, guess];
  const solved = guess === wordOf(w.date);
  return { ...w, guesses, solved, streak: solved ? w.streak + 1 : guesses.length >= MAX_GUESSES ? 0 : w.streak };
}

/** The later of two rounds; on the same day the one that got further. */
export const laterWord = (a: WordState | null, b: WordState | null): WordState | null => (!a ? b : !b ? a : b.date > a.date || (b.date === a.date && b.guesses.length > a.guesses.length) ? b : a);

/** What the account holds. */
export interface BreakData {
  /** Seconds played on `date`. */
  date: string;
  seconds: number;
  limitMinutes: number;
  games: Partial<Record<GameId, { best: number | null; plays: number }>>;
  word: WordState | null;
}
export const EMPTY_BREAK: BreakData = { date: "2026-01-01", seconds: 0, limitMinutes: 15, games: {}, word: null };

/** Played but not in the account yet. */
export const outboxSchema = z.object({
  seconds: z.record(z.iso.date(), z.number().int().min(0).max(86_400)),
  results: z.array(z.object({ game: z.custom<GameId>((g) => GAMES.includes(g as GameId)), score: z.number().int().min(0).max(10_000_000) })).max(500),
  word: wordStateSchema.nullable(),
});
export type Outbox = z.infer<typeof outboxSchema>;
export const EMPTY_OUTBOX: Outbox = { seconds: {}, results: [], word: null };
export const isEmptyOutbox = (o: Outbox) => o.results.length === 0 && !o.word && Object.values(o.seconds).every((s) => s === 0);

/** What to show: the account's figures with everything still waiting added. */
export function applyOutbox(data: BreakData, outbox: Outbox, today: string): BreakData {
  const games = { ...data.games };
  for (const r of outbox.results) {
    const g = games[r.game] ?? { best: null, plays: 0 };
    games[r.game] = { best: bestAfter(r.game, g.best, r.score), plays: g.plays + 1 };
  }
  return { date: today, seconds: (data.date === today ? data.seconds : 0) + (outbox.seconds[today] ?? 0), limitMinutes: data.limitMinutes, games, word: laterWord(data.word, outbox.word) };
}

/** The outbox once `sent` has reached the account: only what was played meanwhile is left. */
export function withoutSent(outbox: Outbox, sent: Outbox): Outbox {
  const seconds: Record<string, number> = {};
  for (const [d, s] of Object.entries(outbox.seconds)) {
    const left = s - (sent.seconds[d] ?? 0);
    if (left > 0) seconds[d] = left;
  }
  return { seconds, results: outbox.results.slice(sent.results.length), word: JSON.stringify(outbox.word) === JSON.stringify(sent.word) ? null : outbox.word };
}

/** "14:05" left of the day's limit. */
export const clock = (seconds: number) => `${Math.floor(Math.max(0, seconds) / 60)}:${String(Math.max(0, seconds) % 60).padStart(2, "0")}`;
