import { shuffle, type Direction } from "../logic";
import { COLORS, WAYS, around, beside, board, group, int, next, pick, range, set, type Cell } from "./board";

/** Puzzles solved board after board. None can be lost; a dead end can be started again. */

const turnBack: Record<Direction, Direction> = { up: "down", down: "up", left: "right", right: "left" };

// ───────────── Lights out ─────────────
const press = (on: boolean[], i: number, n: number) => on.map((v, j) => (j === i || beside(i, n, n).includes(j) ? !v : v));
const lights = board<{ n: number; on: boolean[] }>({
  start: (level, r) => {
    const n = 3 + Math.min(2, Math.floor(level / 2));
    let on = Array<boolean>(n * n).fill(false);
    while (!on.some(Boolean)) for (const i of shuffle(range(n * n), r).slice(0, 2 + level)) on = press(on, i, n);
    return { n, on };
  },
  cols: (s) => s.n,
  cells: (s) => s.on.map((v) => ({ tone: v ? "yellow" : "dark" })),
  status: (s) => (s.on.some(Boolean) ? "going" : "won"),
  text: () => "Turn every light off. A tap also flips the squares beside it.",
  tap: (s, i) => ({ ...s, on: press(s.on, i, s.n) }),
});

// ───────────── Sliding numbers ─────────────
const slideTo = (s: { n: number; t: number[] }, i: number) => {
  const gap = s.t.indexOf(0);
  return beside(gap, s.n, s.n).includes(i) ? { ...s, t: s.t.map((v, j) => (j === gap ? s.t[i]! : j === i ? 0 : v)) } : s;
};
const inOrder = (t: number[]) => t.every((v, i) => v === (i + 1) % t.length);
const sliding = board<{ n: number; t: number[] }>({
  start: (level, r) => {
    const n = level < 2 ? 3 : 4;
    let s = { n, t: range(n * n).map((i) => (i + 1) % (n * n)) };
    while (inOrder(s.t)) for (let k = 0; k < 30 + level * 30; k++) s = slideTo(s, pick(beside(s.t.indexOf(0), n, n), r));
    return s;
  },
  cols: (s) => s.n,
  cells: (s) => s.t.map((v) => (v ? { t: String(v), tone: "blue" } : { tone: "gone" })),
  status: (s) => (inOrder(s.t) ? "won" : "going"),
  text: () => "Put the numbers in order, the gap last.",
  tap: slideTo,
  swipe: (s, d) => {
    const i = next(s.t.indexOf(0), turnBack[d], s.n, s.n);
    return i < 0 ? s : slideTo(s, i);
  },
});

// ───────────── Colour flood ─────────────
const FLOOD = 8;
const pour = (c: number[], to: number) => {
  const all = new Set(group(0, FLOOD, FLOOD, (i) => c[i] === c[0]));
  return c.map((v, i) => (all.has(i) ? to : v));
};
const reached = (c: number[]) => group(0, FLOOD, FLOOD, (i) => c[i] === c[0]).length;
const flood = board<{ c: number[]; left: number }>({
  start: (level, r) => {
    const c = range(FLOOD * FLOOD).map(() => int(r, 0, 4));
    // Enough moves for always taking the colour that gains the most, plus a few.
    let [t, moves] = [c, 0];
    while (reached(t) < t.length) {
      t = range(5).map((k) => pour(t, k)).reduce((a, b) => (reached(b) > reached(a) ? b : a));
      moves++;
    }
    return { c, left: moves + Math.max(0, 3 - level) };
  },
  cols: () => FLOOD,
  cells: (s) => s.c.map((v) => ({ tone: COLORS[v] })),
  status: (s) => (reached(s.c) === s.c.length ? "won" : s.left === 0 ? "stuck" : "going"),
  text: (s) => `Make the board one colour, from the top left corner. ${s.left} moves left.`,
  options: (s) => range(5).map((k) => ({ t: "", tone: COLORS[k], on: s.c[0] === k })),
  pick: (s, k) => (k === s.c[0] ? s : { c: pour(s.c, k), left: s.left - 1 }),
});

// ───────────── Small sudokus ─────────────
interface Sudoku {
  v: number[];
  given: boolean[];
  sel: number;
}
/** The squares that break a rule. */
function clashes(v: number[], n: number, bw: number, bh: number): Set<number> {
  const out = new Set<number>();
  const box = (i: number) => Math.floor(Math.floor(i / n) / bh) * n + Math.floor((i % n) / bw);
  for (const i of range(n * n)) for (const j of range(n * n)) if (i < j && v[i] && v[i] === v[j] && (i % n === j % n || Math.floor(i / n) === Math.floor(j / n) || box(i) === box(j))) {
    out.add(i);
    out.add(j);
  }
  return out;
}
const sudoku = (n: number, bw: number, bh: number) =>
  board<Sudoku>({
    start: (level, r) => {
      const names = shuffle(range(n), r);
      const rows = shuffle(range(n / bh), r).flatMap((b) => shuffle(range(bh), r).map((k) => b * bh + k));
      const full = rows.flatMap((row) => range(n).map((c) => names[(bw * (row % bh) + Math.floor(row / bh) + c) % n]! + 1));
      const holes = new Set(shuffle(range(n * n), r).slice(0, Math.min(Math.floor(n * n * 0.65), Math.floor(n * n * 0.4) + level)));
      const v = full.map((x, i) => (holes.has(i) ? 0 : x));
      return { v, given: v.map((x) => x > 0), sel: Math.min(...holes) };
    },
    cols: () => n,
    cells: (s) => {
      const bad = clashes(s.v, n, bw, bh);
      return s.v.map((v, i) => ({ t: v ? String(v) : "", tone: bad.has(i) && !s.given[i] ? "bad" : (Math.floor(Math.floor(i / n) / bh) + Math.floor((i % n) / bw)) % 2 ? "wall" : "plain", on: i === s.sel }));
    },
    status: (s) => (s.v.every(Boolean) && clashes(s.v, n, bw, bh).size === 0 ? "won" : "going"),
    text: () => `Every row, column and box holds 1 to ${n} once. Tap a square, then a number.`,
    tap: (s, i) => (s.given[i] ? s : { ...s, sel: i }),
    options: () => [...range(n).map((k) => ({ t: String(k + 1) })), { t: "⌫" }],
    pick: (s, k) => ({ ...s, v: set(s.v, s.sel, k === n ? 0 : k + 1) }),
  });

// ───────────── Box pusher ─────────────
interface Boxes {
  wall: boolean[];
  goals: number[];
  boxes: number[];
  me: number;
}
const BOX = 7;
const boxes = board<Boxes>({
  start: (level, r) => {
    for (;;) {
      const wall = range(BOX * BOX).map((i) => i % BOX === 0 || i % BOX === BOX - 1 || i < BOX || i >= BOX * (BOX - 1) || r() < 0.1);
      const free = shuffle(range(BOX * BOX).filter((i) => !wall[i]), r);
      const goals = free.slice(0, 1 + Math.min(3, Math.floor((level + 1) / 2)));
      let [b, me] = [[...goals], free[goals.length]!];
      // Played backwards from the solved board, by pulling, so it can always be solved.
      for (let k = 0; k < 120 + level * 30; k++) {
        const d = pick(WAYS, r);
        const [to, back] = [next(me, d, BOX, BOX), next(me, turnBack[d], BOX, BOX)];
        if (wall[to] || b.includes(to)) continue;
        if (b.includes(back) && r() < 0.8) b = b.map((x) => (x === back ? me : x));
        me = to;
      }
      if (b.every((x) => !goals.includes(x))) return { wall, goals, boxes: b, me };
    }
  },
  cols: () => BOX,
  cells: (s) => s.wall.map((w, i): Cell => (w ? { tone: "dark" } : s.boxes.includes(i) ? { t: "📦", tone: s.goals.includes(i) ? "good" : "plain" } : s.me === i ? { t: "🧑", tone: s.goals.includes(i) ? "good" : "plain" } : s.goals.includes(i) ? { t: "✕", tone: "good" } : { tone: "plain" })),
  status: (s) => (s.boxes.every((b) => s.goals.includes(b)) ? "won" : "going"),
  text: () => "Push every box onto a cross. Boxes can be pushed, not pulled.",
  swipe: (s, d) => {
    const to = next(s.me, d, BOX, BOX);
    if (s.wall[to]) return s;
    if (!s.boxes.includes(to)) return { ...s, me: to };
    const on = next(to, d, BOX, BOX);
    return s.wall[on] || s.boxes.includes(on) ? s : { ...s, me: to, boxes: s.boxes.map((b) => (b === to ? on : b)) };
  },
});

// ───────────── Ice slide ─────────────
const ICE = 8;
const glide = (rock: boolean[], from: number, d: Direction) => {
  for (let i = from; ; ) {
    const to = next(i, d, ICE, ICE);
    if (to < 0 || rock[to]) return i;
    i = to;
  }
};
const ice = board<{ rock: boolean[]; me: number; goal: number; moves: number }>({
  start: (level, r) => {
    let best = { rock: [] as boolean[], me: 0, goal: 0, moves: 0, far: 0 };
    for (let k = 0; k < 400 && best.far < 4 + level; k++) {
      const rock = range(ICE * ICE).map(() => r() < 0.17);
      const me = int(r, 0, ICE * ICE - 1);
      rock[me] = false;
      const far = new Map([[me, 0]]);
      for (const i of far.keys()) for (const d of WAYS) if (!far.has(glide(rock, i, d))) far.set(glide(rock, i, d), far.get(i)! + 1);
      const [goal, steps] = [...far].reduce((a, b) => (b[1] > a[1] ? b : a));
      if (steps > best.far) best = { rock, me, goal, moves: 0, far: steps };
    }
    return { rock: best.rock, me: best.me, goal: best.goal, moves: 0 };
  },
  cols: () => ICE,
  cells: (s) => s.rock.map((w, i): Cell => (w ? { t: "🪨", tone: "wall" } : i === s.me ? { t: "🐧", tone: "blue" } : i === s.goal ? { t: "🐟", tone: "good" } : { tone: "plain" })),
  status: (s) => (s.me === s.goal ? "won" : "going"),
  text: (s) => `The penguin slides until something stops it. Stop on the fish. ${s.moves} moves.`,
  swipe: (s, d) => ({ ...s, me: glide(s.rock, s.me, d), moves: s.moves + 1 }),
});

// ───────────── Maze ─────────────
const maze = board<{ n: number; wall: boolean[]; me: number }>({
  start: (level, r) => {
    const n = 9 + 2 * Math.min(5, level);
    const wall = Array<boolean>(n * n).fill(true);
    const at = [n + 1];
    wall[n + 1] = false;
    while (at.length) {
      const i = at.at(-1)!;
      const ways = WAYS.map((d) => [next(i, d, n, n), next(next(i, d, n, n), d, n, n)] as const).filter(([, far], k) => far >= 0 && wall[far] && !(k % 2 && Math.floor(far / n) !== Math.floor(i / n)));
      if (ways.length === 0) at.pop();
      else {
        const [mid, far] = pick(ways, r);
        wall[mid] = wall[far] = false;
        at.push(far);
      }
    }
    return { n, wall, me: n + 1 };
  },
  cols: (s) => s.n,
  cells: (s) => s.wall.map((w, i): Cell => (w ? { tone: "dark" } : i === s.me ? { tone: "red" } : i === s.n * (s.n - 1) - 2 ? { tone: "good" } : { tone: "gone" })),
  status: (s) => (s.me === s.n * (s.n - 1) - 2 ? "won" : "going"),
  text: () => "Swipe to run from the red square to the green one.",
  swipe: (s, d) => {
    let me = s.me;
    for (;;) {
      const to = next(me, d, s.n, s.n);
      if (s.wall[to]) return { ...s, me };
      me = to;
      // Stops where another way opens.
      if (WAYS.some((w) => w !== d && w !== turnBack[d] && !s.wall[next(me, w, s.n, s.n)])) return { ...s, me };
    }
  },
});

// ───────────── Picture clues (nonogram) ─────────────
const clue = (line: boolean[]) => line.map((v) => (v ? "x" : " ")).join("").split(" ").filter(Boolean).map((x) => x.length).join(" ") || "0";
const lines = (on: boolean[], n: number) => [range(n).map((c) => clue(range(n).map((r) => on[r * n + c]!))), range(n).map((r) => clue(on.slice(r * n, r * n + n)))] as const;
const nonogram = board<{ n: number; top: string[]; side: string[]; on: boolean[] }>({
  start: (level, r) => {
    const n = level < 2 ? 4 : 5;
    const on = range(n * n).map(() => r() < 0.6);
    on[0] = true;
    const [top, side] = lines(on, n);
    return { n, top, side, on: on.map(() => false) };
  },
  cols: (s) => s.n + 1,
  cells: (s) => [{ tone: "gone" }, ...s.top.map((t): Cell => ({ t, tone: "gone", small: true })), ...range(s.n).flatMap((r): Cell[] => [{ t: s.side[r], tone: "gone", small: true }, ...range(s.n).map((c): Cell => ({ tone: s.on[r * s.n + c] ? "dark" : "plain" }))])],
  status: (s) => (JSON.stringify(lines(s.on, s.n)) === JSON.stringify([s.top, s.side]) ? "won" : "going"),
  text: () => "The numbers say how many squares in a row are dark. “2 1” is two together, a gap, then one.",
  tap: (s, i) => {
    const [x, y] = [(i % (s.n + 1)) - 1, Math.floor(i / (s.n + 1)) - 1];
    return x < 0 || y < 0 ? s : { ...s, on: set(s.on, y * s.n + x, !s.on[y * s.n + x]) };
  },
});

// ───────────── Peg jump ─────────────
const PEG = 5;
const jumps = (p: boolean[], from: number) => WAYS.map((d) => [next(from, d, PEG, PEG), next(next(from, d, PEG, PEG), d, PEG, PEG), d] as const).filter(([mid, to, d]) => mid >= 0 && next(mid, d, PEG, PEG) >= 0 && p[mid] && !p[to]);
const pegs = board<{ p: boolean[]; sel: number }>({
  start: (level, r) => {
    for (;;) {
      const p = Array<boolean>(PEG * PEG).fill(false);
      p[int(r, 0, PEG * PEG - 1)] = true;
      let made = 0;
      for (let k = 0; k < 200 && made < 3 + level; k++) {
        const from = pick(range(PEG * PEG).filter((i) => p[i]), r);
        const d = pick(WAYS, r);
        const mid = next(from, d, PEG, PEG);
        const to = mid < 0 ? -1 : next(mid, d, PEG, PEG);
        if (to < 0 || p[mid] || p[to]) continue;
        p[from] = false;
        p[mid] = p[to] = true;
        made++;
      }
      if (made >= Math.min(12, 3 + level)) return { p, sel: -1 };
    }
  },
  cols: () => PEG,
  cells: (s) => s.p.map((v, i) => ({ t: v ? "🔵" : "", tone: s.sel >= 0 && jumps(s.p, s.sel).some((j) => j[1] === i) ? "good" : "plain", on: i === s.sel })),
  status: (s) => (s.p.filter(Boolean).length === 1 ? "won" : s.p.some((v, i) => v && jumps(s.p, i).length) ? "going" : "stuck"),
  text: () => "Jump one ball over another to take it away. Leave just one.",
  tap: (s, i) => {
    if (s.p[i]) return { ...s, sel: i };
    const j = s.sel < 0 ? undefined : jumps(s.p, s.sel).find((x) => x[1] === i);
    return j ? { p: s.p.map((v, k) => (k === i ? true : k === s.sel || k === j[0] ? false : v)), sel: i } : s;
  },
});

// ───────────── Tower ─────────────
const tower = board<{ rods: number[][]; sel: number; moves: number }>({
  start: (level) => ({ rods: [range(3 + Math.min(4, level)).reverse(), [], []], sel: -1, moves: 0 }),
  cols: () => 3,
  tall: true,
  cells: (s) => {
    const n = s.rods.flat().length;
    return s.rods.map((rod, i) => ({ stack: rod.map((d) => ({ tone: COLORS[d % 6]!, w: (d + 2) / (n + 1) })), on: i === s.sel }));
  },
  status: (s) => (s.rods[2]!.length === s.rods.flat().length ? "won" : "going"),
  text: (s) => `Move the tower to the last place. A bigger ring never sits on a smaller one. ${s.moves} moves (best ${2 ** s.rods.flat().length - 1}).`,
  tap: (s, i) => {
    if (s.sel < 0) return s.rods[i]!.length ? { ...s, sel: i } : s;
    const d = s.rods[s.sel]!.at(-1)!;
    if (i === s.sel || (s.rods[i]!.at(-1) ?? 99) < d) return { ...s, sel: -1 };
    return { rods: s.rods.map((rod, k) => (k === s.sel ? rod.slice(0, -1) : k === i ? [...rod, d] : rod)), sel: -1, moves: s.moves + 1 };
  },
});

// ───────────── Tube sort ─────────────
const TUBE = 4;
export const tubesDone = (t: number[][]) => t.every((x) => x.length === 0 || (x.length === TUBE && x.every((c) => c === x[0])));
/** Pours the top colour over, as much as fits. Null when it may not go there. */
export function pourTube(t: number[][], a: number, b: number): number[][] | null {
  const [from, to] = [t[a]!, t[b]!];
  const c = from.at(-1);
  if (a === b || c === undefined || to.length === TUBE || (to.length && to.at(-1) !== c)) return null;
  let n = 0;
  while (n < TUBE - to.length && n < from.length && from[from.length - 1 - n] === c) n++;
  return t.map((x, i) => (i === a ? x.slice(0, -n) : i === b ? [...x, ...Array<number>(n).fill(c)] : x));
}
/** Whether it can be solved, looking no further than `limit` positions. */
function canSort(t: number[][], limit = 4000): boolean {
  const seen = new Set<string>();
  const todo = [t];
  while (todo.length && seen.size < limit) {
    const at = todo.pop()!;
    if (tubesDone(at)) return true;
    const key = at.map((x) => x.join("")).sort().join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    for (const a of range(at.length)) for (const b of range(at.length)) {
      const p = pourTube(at, a, b);
      if (p && !(at[b]!.length === 0 && at[a]!.every((c) => c === at[a]![0]))) todo.push(p);
    }
  }
  return false;
}
const tubes = board<{ t: number[][]; sel: number }>({
  start: (level, r) => {
    const n = 3 + Math.min(3, Math.floor(level / 2));
    for (;;) {
      const all = shuffle(range(n * TUBE).map((i) => i % n), r);
      const t = [...range(n).map((i) => all.slice(i * TUBE, i * TUBE + TUBE)), [], []];
      if (!tubesDone(t) && canSort(t)) return { t, sel: -1 };
    }
  },
  cols: (s) => Math.min(s.t.length, 4),
  tall: true,
  cells: (s) => s.t.map((x, i) => ({ stack: x.map((c) => ({ tone: COLORS[c]! })), on: i === s.sel })),
  status: (s) => (tubesDone(s.t) ? "won" : s.t.some((_, a) => s.t.some((_, b) => pourTube(s.t, a, b))) ? "going" : "stuck"),
  text: () => "One colour in each tube. Tap a tube, then where to pour it: onto the same colour or into an empty one.",
  tap: (s, i) => (s.sel < 0 ? (s.t[i]!.length ? { ...s, sel: i } : s) : { t: pourTube(s.t, s.sel, i) ?? s.t, sel: -1 }),
});

// ───────────── Walks: knight hop and one line ─────────────
const WALK = 5;
const knightFrom = (i: number) => range(WALK * WALK).filter((j) => Math.abs((i % WALK) - (j % WALK)) * Math.abs(Math.floor(i / WALK) - Math.floor(j / WALK)) === 2);
const stepFrom = (i: number) => beside(i, WALK, WALK);
const walk = (from: (i: number) => number[], icon: string, length: (level: number) => number, text: string) => {
  const go = (s: { lit: boolean[]; me: number }, i: number) => (s.lit[i] && from(s.me).includes(i) ? { lit: set(s.lit, i, false), me: i } : s);
  return board<{ lit: boolean[]; me: number }>({
    start: (level, r) => {
      const want = Math.min(WALK * WALK - 4, length(level));
      for (;;) {
        const path = [int(r, 0, WALK * WALK - 1)];
        while (path.length < want) {
          const ways = from(path.at(-1)!).filter((j) => !path.includes(j));
          if (ways.length === 0) break;
          path.push(pick(ways, r));
        }
        if (path.length === want) return { lit: range(WALK * WALK).map((i) => path.indexOf(i) > 0), me: path[0]! };
      }
    },
    cols: () => WALK,
    cells: (s) => s.lit.map((v, i): Cell => (i === s.me ? { t: icon, tone: "blue" } : { tone: v ? (from(s.me).includes(i) ? "good" : "yellow") : "gone" })),
    status: (s) => (!s.lit.some(Boolean) ? "won" : from(s.me).some((i) => s.lit[i]) ? "going" : "stuck"),
    text: () => text,
    tap: go,
    ...(from === stepFrom ? { swipe: (s: { lit: boolean[]; me: number }, d: Direction) => go(s, next(s.me, d, WALK, WALK)) } : {}),
  });
};

// ───────────── Queens ─────────────
const attacks = (a: number, b: number, n: number) => {
  const [x, y] = [Math.abs((a % n) - (b % n)), Math.abs(Math.floor(a / n) - Math.floor(b / n))];
  return x === 0 || y === 0 || x === y;
};
const queens = board<{ n: number; q: number[] }>({
  start: (level) => ({ n: 4 + Math.min(4, level), q: [] }),
  cols: (s) => s.n,
  cells: (s) => range(s.n * s.n).map((i) => ({ t: s.q.includes(i) ? "👑" : "", tone: s.q.includes(i) && s.q.some((j) => j !== i && attacks(i, j, s.n)) ? "bad" : (i + Math.floor(i / s.n) * (1 - (s.n % 2))) % 2 ? "wall" : "plain" })),
  status: (s) => (s.q.length === s.n && s.q.every((a) => s.q.every((b) => a === b || !attacks(a, b, s.n))) ? "won" : "going"),
  text: (s) => `Place ${s.n} crowns. No two in the same row, column or slanting line.`,
  tap: (s, i) => ({ ...s, q: s.q.includes(i) ? s.q.filter((j) => j !== i) : [...s.q, i] }),
});

// ───────────── Pipes ─────────────
const turnPipe = (m: number) => ((m << 1) | (m >> 3)) & 15;
/** Every opening meets another opening. */
export const pipesJoined = (p: number[], n: number) => p.every((m, i) => WAYS.every((d, k) => !(m & (1 << k)) || (next(i, d, n, n) >= 0 && (p[next(i, d, n, n)]! & (1 << ((k + 2) % 4))) > 0)));
const pipes = board<{ n: number; p: number[] }>({
  start: (level, r) => {
    const n = 3 + Math.min(3, Math.floor((level + 1) / 2));
    const p = Array<number>(n * n).fill(0);
    const done = [int(r, 0, n * n - 1)];
    while (done.length < n * n) {
      const i = pick(done, r);
      const k = int(r, 0, 3);
      const to = next(i, WAYS[k]!, n, n);
      if (to < 0 || done.includes(to)) continue;
      p[i]! |= 1 << k;
      p[to]! |= 1 << ((k + 2) % 4);
      done.push(to);
    }
    let mixed = p;
    while (pipesJoined(mixed, n)) mixed = p.map((m) => range(int(r, 0, 3)).reduce(turnPipe, m));
    return { n, p: mixed };
  },
  cols: (s) => s.n,
  cells: (s) => s.p.map((pipe) => ({ pipe, tone: "plain" })),
  status: (s) => (pipesJoined(s.p, s.n) ? "won" : "going"),
  text: () => "Tap a pipe to turn it. Join them all with no open ends.",
  tap: (s, i) => ({ ...s, p: set(s.p, i, turnPipe(s.p[i]!)) }),
});

// ───────────── Minefield ─────────────
interface Mines {
  mines: number[];
  count: number;
  open: boolean[];
  flag: boolean[];
  flagging: boolean;
}
const MINE = 8;
const near = (s: Mines, i: number) => around(i, MINE).filter((j) => s.mines.includes(j)).length;
const mines = board<Mines>({
  start: (level) => ({ mines: [], count: Math.min(16, 7 + level), open: Array<boolean>(MINE * MINE).fill(false), flag: Array<boolean>(MINE * MINE).fill(false), flagging: false }),
  cols: () => MINE,
  cells: (s) => {
    const lost = s.open.some((v, i) => v && s.mines.includes(i));

    return s.open.map((v, i): Cell => (s.mines.includes(i) && lost ? { t: "💣", tone: "bad" } : v ? { t: near(s, i) ? String(near(s, i)) : "", tone: "plain" } : { t: s.flag[i] ? "🚩" : "", tone: "blue" }));
  },
  status: (s) => (s.open.some((v, i) => v && s.mines.includes(i)) ? "lost" : s.open.filter((v) => !v).length === s.count ? "won" : "going"),
  text: (s) => `A number is how many mines touch that square. ${s.count} mines. The first tap is always safe.`,
  options: (s) => [
    { t: "Open", on: !s.flagging },
    { t: "Flag 🚩", on: s.flagging },
  ],
  pick: (s, k) => ({ ...s, flagging: k === 1 }),
  tap: (s, i, r) => {
    if (s.open[i]) return s;
    if (s.flagging) return { ...s, flag: set(s.flag, i, !s.flag[i]) };
    if (s.flag[i]) return s;
    const t = s.mines.length ? s : { ...s, mines: shuffle(range(MINE * MINE).filter((j) => j !== i && !around(i, MINE).includes(j)), r).slice(0, s.count) };
    const open = [...t.open];
    const todo = [i];
    while (todo.length) {
      const j = todo.pop()!;
      if (open[j]) continue;
      open[j] = true;
      if (!t.mines.includes(j) && near(t, j) === 0) todo.push(...around(j, MINE));
    }
    return { ...t, open };
  },
});

export const PUZZLES = {
  lights, sliding, flood, sudoku4: sudoku(4, 2, 2), sudoku6: sudoku(6, 3, 2), boxes, ice, maze, nonogram, pegs, tower, tubes,
  knight: walk(knightFrom, "🐴", (l) => 6 + l * 2, "Hop like a chess knight (two and one) onto every yellow square once."),
  oneline: walk(stepFrom, "✏️", (l) => 11 + l, "Go through every yellow square once, without lifting the pencil."),
  queens, pipes, mines,
};
