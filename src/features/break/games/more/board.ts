/** What every board game gives the screen: squares to tap, and the rules as plain functions of a state. No screen in here. */
import type { Direction } from "../logic";

export type Random = () => number;
export type Tone = "red" | "blue" | "green" | "yellow" | "purple" | "orange" | "dark" | "wall" | "good" | "bad" | "plain" | "gone";
export interface Cell {
  t?: string;
  tone?: Tone;
  /** An exact colour instead of a tone. */
  bg?: string;
  /** Picked at the moment. */
  on?: boolean;
  small?: boolean;
  /** Pieces from the bottom up (towers and tubes); `w` is the width from 0 to 1. */
  stack?: { tone: Tone; w?: number }[];
  /** Which sides a pipe opens to: 1 up, 2 right, 4 down, 8 left. */
  pipe?: number;
}
export type Status = "going" | "won" | "lost" | "draw" | "stuck";
export interface BoardDef<S> {
  start: (level: number, r: Random) => S;
  cols: (s: S) => number;
  cells: (s: S) => Cell[];
  status: (s: S) => Status;
  text?: (s: S) => string;
  tap?: (s: S, i: number, r: Random) => S;
  swipe?: (s: S, d: Direction, r: Random) => S;
  options?: (s: S) => { t: string; tone?: Tone; on?: boolean }[];
  pick?: (s: S, i: number, r: Random) => S;
  /** What happens by itself, every `ms` (null: nothing at the moment). */
  ms?: (s: S) => number | null;
  beat?: (s: S, r: Random) => S;
  /** Left out: the score is how many boards were solved. */
  score?: (s: S) => number;
  tall?: boolean;
  /** Said when it ends. */
  end?: (s: S) => string;
}
/** The games have different states; the screen does not look inside them. */
export type AnyBoard = BoardDef<unknown>;
export const board = <S,>(d: BoardDef<S>) => d as unknown as AnyBoard;

export const int = (r: Random, from: number, to: number) => from + Math.min(to - from, Math.floor(r() * (to - from + 1)));
export const pick = <T,>(list: readonly T[], r: Random): T => list[int(r, 0, list.length - 1)]!;
export const range = (n: number) => Array.from({ length: n }, (_, i) => i);
export const set = <T,>(list: readonly T[], i: number, v: T): T[] => list.map((x, j) => (j === i ? v : x));
export const COLORS: Tone[] = ["red", "blue", "green", "yellow", "purple", "orange"];
export const WAYS: Direction[] = ["up", "right", "down", "left"];

/** The square next to `i`, or -1 past the edge. */
export function next(i: number, d: Direction, cols: number, rows: number): number {
  const [x, y] = [(i % cols) + (d === "left" ? -1 : d === "right" ? 1 : 0), Math.floor(i / cols) + (d === "up" ? -1 : d === "down" ? 1 : 0)];
  return x < 0 || y < 0 || x >= cols || y >= rows ? -1 : y * cols + x;
}
export const beside = (i: number, cols: number, rows: number) => WAYS.map((d) => next(i, d, cols, rows)).filter((j) => j >= 0);
/** All eight squares around. */
export const around = (i: number, n: number) => range(n * n).filter((j) => j !== i && Math.abs((j % n) - (i % n)) <= 1 && Math.abs(Math.floor(j / n) - Math.floor(i / n)) <= 1);
/** The joined squares of one kind that `from` belongs to. */
export function group(from: number, cols: number, rows: number, same: (i: number) => boolean): number[] {
  const seen = new Set([from]);
  const todo = [from];
  while (todo.length) for (const j of beside(todo.pop()!, cols, rows)) if (!seen.has(j) && same(j)) {
    seen.add(j);
    todo.push(j);
  }
  return [...seen];
}
