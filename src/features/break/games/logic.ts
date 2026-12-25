/** The rules of the break games, with no screen in them. `random` gives numbers from 0 up to 1, as Math.random does. */

type Random = () => number;
const pick = <T,>(list: readonly T[], random: Random): T => list[Math.min(list.length - 1, Math.floor(random() * list.length))]!;

export function shuffle<T>(list: readonly T[], random: Random): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

// ───────────── 2048: a 4×4 board, 0 for an empty square ─────────────

export type Direction = "left" | "right" | "up" | "down";

/** The board with a new 2 (or, one time in ten, a 4) in an empty square. */
export function addTile(board: readonly number[], random: Random): number[] {
  const empty = board.flatMap((v, i) => (v === 0 ? [i] : []));
  if (empty.length === 0) return [...board];
  const at = pick(empty, random);
  return board.map((v, i) => (i === at ? (random() < 0.9 ? 2 : 4) : v));
}
export const newBoard = (random: Random) => addTile(addTile(Array<number>(16).fill(0), random), random);

/** Slides every tile one way; two equal tiles that meet join once. */
export function slide(board: readonly number[], direction: Direction): { board: number[]; gained: number; moved: boolean } {
  const next = Array<number>(16).fill(0);
  let gained = 0;
  for (let line = 0; line < 4; line++) {
    // The squares of this row or column, from the side the tiles move to.
    const cells = [0, 1, 2, 3].map((n) => (direction === "left" ? line * 4 + n : direction === "right" ? line * 4 + 3 - n : direction === "up" ? n * 4 + line : (3 - n) * 4 + line));
    const tiles = cells.map((c) => board[c]!).filter((v) => v > 0);
    const joined: number[] = [];
    for (let i = 0; i < tiles.length; i++) {
      if (tiles[i] === tiles[i + 1]) {
        joined.push(tiles[i]! * 2);
        gained += tiles[i]! * 2;
        i++;
      } else joined.push(tiles[i]!);
    }
    joined.forEach((v, i) => (next[cells[i]!] = v));
  }
  return { board: next, gained, moved: next.some((v, i) => v !== board[i]) };
}
export const stuck = (board: readonly number[]) => (["left", "right", "up", "down"] as const).every((d) => !slide(board, d).moved);

// ───────────── Snake: a square board, cells numbered row by row, the head first ─────────────

export const SNAKE_SIZE = 15;
export interface SnakeState {
  body: number[];
  direction: Direction;
  food: number;
  eaten: number;
  over: boolean;
}
const OPPOSITE: Record<Direction, Direction> = { left: "right", right: "left", up: "down", down: "up" };

function placeFood(body: readonly number[], random: Random): number {
  const free = Array.from({ length: SNAKE_SIZE * SNAKE_SIZE }, (_, i) => i).filter((c) => !body.includes(c));
  return free.length ? pick(free, random) : -1;
}
export function newSnake(random: Random): SnakeState {
  const middle = Math.floor(SNAKE_SIZE / 2) * SNAKE_SIZE + 4;
  const body = [middle, middle - 1, middle - 2];
  return { body, direction: "right", food: placeFood(body, random), eaten: 0, over: false };
}
/** One step the way asked, unless that would turn straight back on itself. */
export function stepSnake(s: SnakeState, wanted: Direction, random: Random): SnakeState {
  if (s.over) return s;
  const direction = wanted === OPPOSITE[s.direction] ? s.direction : wanted;
  const head = s.body[0]!;
  const x = (head % SNAKE_SIZE) + (direction === "left" ? -1 : direction === "right" ? 1 : 0);
  const y = Math.floor(head / SNAKE_SIZE) + (direction === "up" ? -1 : direction === "down" ? 1 : 0);
  if (x < 0 || y < 0 || x >= SNAKE_SIZE || y >= SNAKE_SIZE) return { ...s, direction, over: true };
  const next = y * SNAKE_SIZE + x;
  const eats = next === s.food;
  // The tail moves away in the same step, so following right behind it is fine.
  const rest = eats ? s.body : s.body.slice(0, -1);
  if (rest.includes(next)) return { ...s, direction, over: true };
  const body = [next, ...rest];
  const food = eats ? placeFood(body, random) : s.food;
  return { body, direction, food, eaten: s.eaten + (eats ? 1 : 0), over: food === -1 };
}

// ───────────── Tic-tac-toe: you are X, the computer is O ─────────────

export type Mark = "X" | "O" | null;
const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]] as const;
export const winningLine = (b: readonly Mark[]): readonly number[] | null => LINES.find(([x, y, z]) => b[x] && b[x] === b[y] && b[y] === b[z]) ?? null;

/** The computer's square: it wins when it can and usually blocks you, but it can be beaten. */
export function computerMove(b: readonly Mark[], random: Random): number {
  const free = b.flatMap((m, i) => (m === null ? [i] : []));
  const finishes = (mark: Mark) => free.find((i) => winningLine(b.map((m, j) => (j === i ? mark : m))));
  const win = finishes("O");
  if (win !== undefined) return win;
  const block = finishes("X");
  if (block !== undefined && random() < 0.85) return block;
  if (b[4] === null && random() < 0.7) return 4;
  return pick(free, random);
}

// ───────────── Daily word ─────────────

export type LetterMark = "right" | "elsewhere" | "no";
/** How each letter did. A letter guessed twice is only marked as often as the word holds it. */
export function gradeGuess(guess: string, word: string): LetterMark[] {
  const left = [...word].filter((c, i) => c !== guess[i]);
  return [...guess].map((c, i) => {
    if (c === word[i]) return "right";
    const at = left.indexOf(c);
    if (at === -1) return "no";
    left.splice(at, 1);
    return "elsewhere";
  });
}

// ───────────── Mental math ─────────────

export interface Sum {
  text: string;
  answer: number;
}
/** A sum that gets harder with every five right answers, never with an answer below zero. */
export function newSum(right: number, random: Random): Sum {
  const level = Math.min(5, Math.floor(right / 5));
  const upTo = (n: number) => 1 + Math.floor(random() * n);
  const kind = pick(["+", "−", "×"] as const, random);
  if (kind === "×") {
    const a = 1 + upTo(8 + level);
    const b = 1 + upTo(4 + level);
    return { text: `${a} × ${b}`, answer: a * b };
  }
  const a = upTo(20 + level * 15);
  const b = upTo(20 + level * 15);
  if (kind === "+") return { text: `${a} + ${b}`, answer: a + b };
  return { text: `${Math.max(a, b)} − ${Math.min(a, b)}`, answer: Math.abs(a - b) };
}
