import { shuffle } from "../logic";
import { COLORS, beside, board, group, int, next, pick, range, set, type Cell, type Random } from "./board";

/** Against the computer, against the clock, or from memory. */

const WORDS = "garden,planet,window,bridge,silver,monkey,pencil,castle,forest,butter,winter,candle,rocket,button,market,island,guitar,orange,turtle,school,doctor,family,basket,camera,dragon,engine,flower,hammer,jacket,kitten,ladder,mirror,needle,parrot,rabbit,temple,violin,wallet,yellow,journey,kitchen,mountain,elephant,holiday,umbrella,sandwich,notebook,building,morning,weather".split(",");
type Mark = "me" | "pc" | null;

// ───────────── Lines against the computer: four in a row, five in a row ─────────────
interface Duel {
  b: Mark[];
  turn: "me" | "pc";
}
/** The longest line through `i` if `who` played there. */
export function longest(b: readonly Mark[], i: number, who: Mark, cols: number, rows: number): number {
  return Math.max(
    ...([[1, 0], [0, 1], [1, 1], [1, -1]] as const).map(([dx, dy]) => {
      let n = 1;
      for (const s of [1, -1]) for (let [x, y] = [(i % cols) + dx * s, Math.floor(i / cols) + dy * s]; x >= 0 && y >= 0 && x < cols && y < rows && b[y * cols + x] === who; x += dx * s, y += dy * s) n++;
      return n;
    }),
  );
}
const wins = (b: readonly Mark[], who: Mark, need: number, cols: number, rows: number) => b.some((m, i) => m === who && longest(b, i, who, cols, rows) >= need);
function lineGame(cols: number, rows: number, need: number, falls: boolean, text: string) {
  const free = (b: readonly Mark[]) => (falls ? range(cols).map((c) => range(rows).reverse().map((r) => r * cols + c).find((i) => !b[i]) ?? -1).filter((i) => i >= 0) : range(cols * rows).filter((i) => !b[i]));
  const worth = (b: readonly Mark[], i: number, r: Random) => {
    const [mine, yours] = [longest(b, i, "pc", cols, rows), longest(b, i, "me", cols, rows)];
    if (mine >= need) return 1e6;
    if (yours >= need) return 1e5;
    const after = set(b, i, "pc");
    const gives = falls && i - cols >= 0 && longest(after, i - cols, "me", cols, rows) >= need ? -5e4 : 0;
    return gives + 10 ** Math.min(4, mine) + 9 * 10 ** Math.min(4, yours - 1) * (yours >= need - 1 ? 3 : 1) - Math.abs((i % cols) - (cols - 1) / 2) * 3 - (falls ? 0 : Math.abs(Math.floor(i / cols) - (rows - 1) / 2) * 3) + r() * 20;
  };
  return board<Duel>({
    start: (level) => ({ b: Array<Mark>(cols * rows).fill(null), turn: level % 2 ? "pc" : "me" }),
    cols: () => cols,
    cells: (s) => s.b.map((m) => ({ tone: m === "me" ? "blue" : m === "pc" ? "red" : "plain" })),
    status: (s) => (wins(s.b, "me", need, cols, rows) ? "won" : wins(s.b, "pc", need, cols, rows) ? "lost" : free(s.b).length ? "going" : "draw"),
    text: (s) => `${text} ${s.turn === "me" ? "Your turn (blue)." : "The computer is thinking…"}`,
    tap: (s, i) => {
      const at = falls ? free(s.b).find((j) => j % cols === i % cols) : s.b[i] ? undefined : i;
      return s.turn !== "me" || at === undefined ? s : { b: set(s.b, at, "me"), turn: "pc" };
    },
    ms: (s) => (s.turn === "pc" ? 500 : null),
    beat: (s, r) => {
      if (s.turn !== "pc") return s;
      const best = free(s.b).map((i) => [i, worth(s.b, i, r)] as const).reduce((a, b) => (b[1] > a[1] ? b : a));
      return { b: set(s.b, best[0], "pc"), turn: "me" };
    },
    end: (s) => (wins(s.b, "pc", need, cols, rows) ? "The computer won this one." : ""),
  });
}

// ───────────── Flip the discs (reversi) ─────────────
const DISC = 6;
/** The discs turned over by playing at `i`; none means it is not allowed. */
export function flips(b: readonly Mark[], i: number, who: "me" | "pc"): number[] {
  if (b[i]) return [];
  const out: number[] = [];
  for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) {
    if (!dx && !dy) continue;
    const line: number[] = [];
    for (let [x, y] = [(i % DISC) + dx, Math.floor(i / DISC) + dy]; x >= 0 && y >= 0 && x < DISC && y < DISC; x += dx, y += dy) {
      const m = b[y * DISC + x]!;
      if (!m) break;
      if (m === who) {
        out.push(...line);
        break;
      }
      line.push(y * DISC + x);
    }
  }
  return out;
}
const canPlay = (b: readonly Mark[], who: "me" | "pc") => range(DISC * DISC).filter((i) => flips(b, i, who).length > 0);
const playDisc = (b: readonly Mark[], i: number, who: "me" | "pc"): Duel => {
  const turned = new Set([i, ...flips(b, i, who)]);
  const after = b.map((m, j) => (turned.has(j) ? who : m));
  const other = who === "me" ? "pc" : "me";
  return { b: after, turn: canPlay(after, other).length ? other : who };
};
const discs = (b: readonly Mark[], who: Mark) => b.filter((m) => m === who).length;
const reversi = board<Duel>({
  start: () => ({ b: range(DISC * DISC).map((i) => (i === 14 || i === 21 ? "me" : i === 15 || i === 20 ? "pc" : null)), turn: "me" }),
  cols: () => DISC,
  cells: (s) => s.b.map((m, i): Cell => ({ t: m ? (m === "me" ? "🔵" : "🔴") : "", tone: s.turn === "me" && flips(s.b, i, "me").length ? "good" : "plain" })),
  status: (s) => (canPlay(s.b, "me").length || canPlay(s.b, "pc").length ? "going" : discs(s.b, "me") > discs(s.b, "pc") ? "won" : discs(s.b, "me") < discs(s.b, "pc") ? "lost" : "draw"),
  text: (s) => `Trap red discs between yours to turn them blue. You ${discs(s.b, "me")}, computer ${discs(s.b, "pc")}.`,
  tap: (s, i) => (s.turn === "me" && flips(s.b, i, "me").length ? playDisc(s.b, i, "me") : s),
  ms: (s) => (s.turn === "pc" ? 600 : null),
  beat: (s, r) => {
    const can = canPlay(s.b, "pc");
    if (s.turn !== "pc" || can.length === 0) return s;
    const worth = (i: number) => flips(s.b, i, "pc").length + ([0, 5, 30, 35].includes(i) ? 20 : 0) + r();
    return playDisc(s.b, can.reduce((a, b) => (worth(b) > worth(a) ? b : a)), "pc");
  },
});

// ───────────── Last stick ─────────────
const sticks = board<{ n: number; turn: "me" | "pc"; said: string }>({
  start: (level, r) => ({ n: int(r, 17, 23) + level, turn: "me", said: "" }),
  cols: () => 8,
  cells: (s) => range(Math.max(8, s.n)).map((i) => ({ t: i < s.n ? "🥢" : "", tone: "gone" })),
  status: (s) => (s.n > 0 ? "going" : s.turn === "pc" ? "won" : "lost"),
  text: (s) => `Take 1, 2 or 3. Whoever takes the last one wins. ${s.n} left. ${s.said}`,
  options: () => [{ t: "Take 1" }, { t: "Take 2" }, { t: "Take 3" }],
  pick: (s, k) => (s.turn !== "me" || s.n < k + 1 ? s : { ...s, n: s.n - k - 1, turn: "pc" }),
  ms: (s) => (s.turn === "pc" && s.n > 0 ? 700 : null),
  beat: (s, r) => {
    if (s.turn !== "pc" || s.n === 0) return s;
    const take = s.n % 4 && r() < 0.7 ? s.n % 4 : int(r, 1, Math.min(3, s.n));
    return { n: s.n - take, turn: "me", said: `The computer took ${take}.` };
  },
});

// ───────────── Risky dice ─────────────
const dice = board<{ me: number; pc: number; pot: number; die: number; turn: "me" | "pc" }>({
  start: () => ({ me: 0, pc: 0, pot: 0, die: 0, turn: "me" }),
  cols: () => 1,
  cells: (s) => [{ t: s.die ? "⚀⚁⚂⚃⚄⚅"[s.die - 1] : "🎲", tone: s.die === 1 ? "bad" : s.turn === "me" ? "blue" : "red" }],
  status: (s) => (s.me >= 50 ? "won" : s.pc >= 50 ? "lost" : "going"),
  text: (s) => `First to 50. Rolls add up until you keep them, but a 1 loses them. You ${s.me}, computer ${s.pc}, on the table ${s.pot}${s.turn === "pc" ? " (computer's turn)" : ""}.`,
  options: () => [{ t: "Roll" }, { t: "Keep" }],
  pick: (s, k, r) => (s.turn !== "me" ? s : k === 1 ? (s.pot ? { ...s, me: s.me + s.pot, pot: 0, turn: "pc" } : s) : roll(s, r)),
  ms: (s) => (s.turn === "pc" ? 800 : null),
  beat: (s, r) => (s.turn !== "pc" ? s : s.pot >= 15 || s.pc + s.pot >= 50 ? { ...s, pc: s.pc + s.pot, pot: 0, turn: "me" } : roll(s, r)),
});
function roll<T extends { pot: number; die: number; turn: "me" | "pc" }>(s: T, r: Random): T {
  const die = int(r, 1, 6);
  return die === 1 ? { ...s, die, pot: 0, turn: s.turn === "me" ? "pc" : "me" } : { ...s, die, pot: s.pot + die };
}

// ───────────── Code breaker ─────────────
const TRIES = 8;
/** Right colour in the right place, and right colour in another place. */
export function judge(code: readonly number[], guess: readonly number[]): [number, number] {
  const exact = code.filter((c, i) => c === guess[i]).length;
  const shared = range(6).reduce((n, c) => n + Math.min(code.filter((x) => x === c).length, guess.filter((x) => x === c).length), 0);
  return [exact, shared - exact];
}
const code = board<{ code: number[]; rows: number[][]; now: number[] }>({
  start: (_, r) => ({ code: range(4).map(() => int(r, 0, 5)), rows: [], now: [] }),
  cols: () => 5,
  cells: (s) =>
    range(TRIES).flatMap((k): Cell[] => {
      const row = s.rows[k] ?? (k === s.rows.length ? s.now : []);
      const [a, b] = s.rows[k] ? judge(s.code, row) : [0, 0];
      return [...range(4).map((i): Cell => ({ tone: row[i] === undefined ? "plain" : COLORS[row[i]] })), { t: s.rows[k] ? "●".repeat(a) + "○".repeat(b) || "–" : "", tone: "gone", small: true }];
    }),
  status: (s) => (s.rows.some((x) => judge(s.code, x)[0] === 4) ? "won" : s.rows.length === TRIES ? "lost" : "going"),
  text: () => "Find the four hidden colours. ● right colour and place, ○ right colour in the wrong place.",
  options: () => [...COLORS.map((tone) => ({ t: "", tone })), { t: "⌫" }],
  pick: (s, k) => (k === 6 ? { ...s, now: s.now.slice(0, -1) } : s.now.length === 3 ? { ...s, rows: [...s.rows, [...s.now, k]], now: [] } : { ...s, now: [...s.now, k] }),
  end: () => "No tries left.",
});

// ───────────── Higher or lower ─────────────
const CARDS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
const higher = board<{ card: number; suit: string; run: number; over: boolean }>({
  start: (_, r) => ({ card: int(r, 2, 10), suit: pick(["♠", "♥", "♦", "♣"], r), run: 0, over: false }),
  cols: () => 1,
  cells: (s) => [{ t: `${CARDS[s.card]}${s.suit}`, tone: s.over ? "bad" : "plain" }],
  status: (s) => (s.over ? "lost" : "going"),
  score: (s) => s.run,
  text: (s) => `Is the next card higher or lower? A is the lowest. ${s.run} in a row.`,
  options: () => [{ t: "Lower" }, { t: "Higher" }],
  pick: (s, k, r) => {
    const card = int(r, 0, 12);
    const ok = card === s.card || card > s.card === (k === 1);
    return { card, suit: pick(["♠", "♥", "♦", "♣"], r), run: s.run + (ok ? 1 : 0), over: !ok };
  },
  end: (s) => `${s.run} in a row.`,
});

// ───────────── Treasure ─────────────
const MAP = 7;
const far = (a: number, b: number) => Math.abs((a % MAP) - (b % MAP)) + Math.abs(Math.floor(a / MAP) - Math.floor(b / MAP));
const treasure = board<{ at: number; dug: number[]; tries: number }>({
  start: (level, r) => ({ at: int(r, 0, MAP * MAP - 1), dug: [], tries: Math.max(4, 7 - Math.floor(level / 2)) }),
  cols: () => MAP,
  cells: (s) => range(MAP * MAP).map((i): Cell => (s.dug.includes(i) ? (i === s.at ? { t: "💎", tone: "good" } : { t: String(far(i, s.at)), tone: "wall" }) : { tone: "yellow" })),
  status: (s) => (s.dug.includes(s.at) ? "won" : s.dug.length >= s.tries ? "lost" : "going"),
  text: (s) => `Dig for the diamond. The number is how many steps away it is. ${s.tries - s.dug.length} digs left.`,
  tap: (s, i) => (s.dug.includes(i) ? s : { ...s, dug: [...s.dug, i] }),
  end: () => "No digs left.",
});

// ───────────── From memory ─────────────
const squares = board<{ n: number; lit: number[]; found: number[]; miss: number; show: boolean }>({
  start: (level, r) => {
    const n = level < 3 ? 4 : level < 8 ? 5 : 6;
    return { n, lit: shuffle(range(n * n), r).slice(0, 3 + level), found: [], miss: -1, show: true };
  },
  cols: (s) => s.n,
  cells: (s) => range(s.n * s.n).map((i) => ({ tone: i === s.miss ? "bad" : (s.show || s.miss >= 0 ? s.lit : s.found).includes(i) ? "blue" : "plain" })),
  status: (s) => (s.miss >= 0 ? "lost" : s.found.length === s.lit.length ? "won" : "going"),
  text: (s) => (s.show ? "Remember the blue squares." : `Now tap them. ${s.lit.length - s.found.length} to go.`),
  ms: (s) => (s.show ? 1400 + s.lit.length * 100 : null),
  beat: (s) => ({ ...s, show: false }),
  tap: (s, i) => (s.show || s.found.includes(i) ? s : s.lit.includes(i) ? { ...s, found: [...s.found, i] } : { ...s, miss: i }),
  end: () => "That one was not blue.",
});
const echo = board<{ seq: number[]; at: number; lit: boolean; play: boolean; over: boolean }>({
  start: (_, r) => ({ seq: [int(r, 0, 3)], at: 0, lit: false, play: true, over: false }),
  cols: () => 2,
  cells: (s) => range(4).map((i) => ({ tone: COLORS[i], on: s.play && s.lit && s.seq[s.at] === i, t: s.play && s.lit && s.seq[s.at] === i ? "●" : "" })),
  status: (s) => (s.over ? "lost" : "going"),
  score: (s) => s.seq.length - 1,
  text: (s) => (s.play ? "Watch the order…" : `Your turn: ${s.at} of ${s.seq.length}`),
  ms: (s) => (s.play ? Math.max(220, 480 - s.seq.length * 15) : null),
  beat: (s) => (!s.lit ? { ...s, lit: true } : s.at + 1 < s.seq.length ? { ...s, lit: false, at: s.at + 1 } : { ...s, lit: false, at: 0, play: false }),
  tap: (s, i, r) => (s.play ? s : s.seq[s.at] !== i ? { ...s, over: true } : s.at + 1 < s.seq.length ? { ...s, at: s.at + 1 } : { seq: [...s.seq, int(r, 0, 3)], at: 0, lit: false, play: true, over: false }),
  end: (s) => `You followed ${s.seq.length - 1}.`,
});
const digits = board<{ n: string; typed: string; show: boolean }>({
  start: (level, r) => ({ n: range(3 + level).map(() => int(r, 1, 9)).join(""), typed: "", show: true }),
  cols: () => 1,
  cells: (s) => [{ t: s.show || s.typed.length === s.n.length ? s.n : s.typed || "?", tone: s.show ? "blue" : "plain", small: s.n.length > 7 }],
  status: (s) => (s.typed === s.n ? "won" : s.n.startsWith(s.typed) ? "going" : "lost"),
  text: (s) => (s.show ? "Remember the number." : "Type it."),
  ms: (s) => (s.show ? 1000 + s.n.length * 350 : null),
  beat: (s) => ({ ...s, show: false }),
  options: () => range(9).map((k) => ({ t: String(k + 1) })),
  pick: (s, k) => (s.show ? s : { ...s, typed: s.typed + (k + 1) }),
  end: (s) => `It was ${s.n}.`,
});
const chimp = board<{ at: number[]; done: number; miss: boolean }>({
  start: (level, r) => ({ at: shuffle(range(25), r).slice(0, 4 + level), done: 0, miss: false }),
  cols: () => 5,
  cells: (s) => range(25).map((i): Cell => (s.at.indexOf(i) < s.done ? { tone: "gone" } : { tone: "blue", t: s.done === 0 || s.miss ? String(s.at.indexOf(i) + 1) : "" })),
  status: (s) => (s.miss ? "lost" : s.done === s.at.length ? "won" : "going"),
  text: () => "Look first: once you tap 1, the other numbers hide. Tap them in order.",
  tap: (s, i) => (s.at.indexOf(i) < s.done ? s : s.at[s.done] === i ? { ...s, done: s.done + 1 } : { ...s, miss: true }),
  end: () => "Wrong order.",
});
const THINGS = ["🍎", "🍊", "🍋", "🍇", "🍓", "🥕", "🌽", "🍩", "⚽", "🎈", "🐟", "🦋", "🌻", "🌙", "⭐", "🔔", "🚗", "🎁", "🔑", "🐘", "🍄", "🎸", "☂️", "🧦", "🪁"];
const newest = board<{ seen: string[]; now: string[]; over: boolean }>({
  start: (_, r) => ({ seen: [], now: shuffle(THINGS, r).slice(0, 1), over: false }),
  cols: (s) => Math.min(5, Math.ceil(Math.sqrt(s.now.length)) + 1),
  cells: (s) => s.now.map((t) => ({ t, tone: s.over && !s.seen.includes(t) ? "good" : "plain" })),
  status: (s) => (s.over ? "lost" : s.now.length === THINGS.length ? "won" : "going"),
  score: (s) => s.seen.length,
  text: (s) => `Tap the one that was not there before. ${s.seen.length} found.`,
  tap: (s, i, r) => {
    if (s.seen.includes(s.now[i]!)) return { ...s, over: true };
    return { seen: s.now, now: shuffle([...s.now, pick(THINGS.filter((t) => !s.now.includes(t)), r)], r), over: false };
  },
  end: () => "That one was there before. The new one is green.",
});

// ───────────── Against the clock ─────────────
const moles = board<{ at: number; kind: string; left: number; score: number }>({
  start: () => ({ at: 4, kind: "🐹", left: 45, score: 0 }),
  cols: () => 3,
  cells: (s) => range(9).map((i) => ({ t: i === s.at ? s.kind : "", tone: "green" })),
  status: (s) => (s.left > 0 ? "going" : "lost"),
  score: (s) => s.score,
  text: (s) => `Tap the hamster, never the cactus. ${s.score} points.`,
  ms: (s) => Math.max(450, 950 - (45 - s.left) * 12),
  beat: (s, r) => ({ ...s, at: pick(range(9).filter((i) => i !== s.at), r), kind: r() < 0.2 ? "🌵" : "🐹", left: s.left - 1 }),
  tap: (s, i) => (i !== s.at ? s : { ...s, at: -1, score: Math.max(0, s.score + (s.kind === "🐹" ? 1 : -3)) }),
  end: (s) => `${s.score} points.`,
});
const reaction = board<{ wait: number; go: number; round: number; score: number; said: string }>({
  start: (_, r) => ({ wait: int(r, 1200, 3500), go: 0, round: 0, score: 0, said: "Wait for green…" }),
  cols: () => 1,
  cells: (s) => [{ t: s.go ? "TAP!" : "Wait", tone: s.go ? "green" : "red" }],
  status: (s) => (s.round === 5 ? "lost" : "going"),
  score: (s) => s.score,
  text: (s) => `${s.said} Round ${Math.min(5, s.round + 1)} of 5.`,
  ms: (s) => (s.go ? null : s.wait),
  beat: (s) => (s.go ? s : { ...s, go: Date.now() }),
  tap: (s, _, r) => {
    const ms = Date.now() - s.go;
    // A different wait each time, so the clock starts again.
    const wait = int(r, 1200, 3500) + (s.wait % 2 ? 0 : 1);
    return s.go ? { wait, go: 0, round: s.round + 1, score: s.score + Math.max(0, Math.round((1000 - ms) / 5)), said: `${ms} ms.` } : { ...s, wait, round: s.round + 1, said: "Too early!" };
  },
  end: (s) => `${s.said} ${s.score} points in all.`,
});
const shade = board<{ n: number; odd: number; hue: number; left: number; score: number }>({
  start: (_, r) => ({ n: 2, odd: int(r, 0, 3), hue: int(r, 0, 359), left: 30, score: 0 }),
  cols: (s) => s.n,
  cells: (s) => range(s.n * s.n).map((i) => ({ bg: `hsl(${s.hue} 60% ${i === s.odd ? 50 + Math.max(4, 20 - s.score) : 50}%)` })),
  status: (s) => (s.left > 0 ? "going" : "lost"),
  score: (s) => s.score,
  text: (s) => `Tap the square with a different shade. ${s.left}s left, ${s.score} found.`,
  ms: () => 1000,
  beat: (s) => ({ ...s, left: s.left - 1 }),
  tap: (s, i, r) => {
    if (i !== s.odd) return { ...s, left: Math.max(0, s.left - 3) };
    const n = Math.min(7, 2 + Math.floor((s.score + 1) / 3));
    return { n, odd: int(r, 0, n * n - 1), hue: int(r, 0, 359), left: s.left, score: s.score + 1 };
  },
  end: (s) => `${s.score} found.`,
});
const inorder = board<{ n: number; t: number[]; at: number; left: number }>({
  start: (level, r) => {
    const n = level < 1 ? 4 : 5;
    return { n, t: shuffle(range(n * n), r), at: 0, left: Math.max(18, (n === 4 ? 30 : 50) - level * 3) };
  },
  cols: (s) => s.n,
  cells: (s) => s.t.map((v) => ({ t: String(v + 1), tone: v < s.at ? "gone" : "plain" })),
  status: (s) => (s.at === s.t.length ? "won" : s.left > 0 ? "going" : "lost"),
  text: (s) => `Tap 1, 2, 3… as fast as you can. Next: ${Math.min(s.t.length, s.at + 1)}. ${s.left}s left.`,
  ms: () => 1000,
  beat: (s) => ({ ...s, left: s.left - 1 }),
  tap: (s, i) => (s.t[i] === s.at ? { ...s, at: s.at + 1 } : s),
  end: () => "Time!",
});
const tens = board<{ v: number[]; sel: number; left: number; score: number }>({
  start: (_, r) => ({ v: tenPairs(r), sel: -1, left: 60, score: 0 }),
  cols: () => 4,
  cells: (s) => s.v.map((v, i) => ({ t: v ? String(v) : "", tone: v ? "purple" : "gone", on: i === s.sel })),
  status: (s) => (s.left > 0 ? "going" : "lost"),
  score: (s) => s.score,
  text: (s) => `Tap two numbers that make 10. ${s.left}s left, ${s.score} pairs.`,
  ms: () => 1000,
  beat: (s) => ({ ...s, left: s.left - 1 }),
  tap: (s, i, r) => {
    if (!s.v[i]) return s;
    if (s.sel < 0 || s.sel === i) return { ...s, sel: s.sel === i ? -1 : i };
    if (s.v[i]! + s.v[s.sel]! !== 10) return { ...s, sel: i };
    const v = s.v.map((x, j) => (j === i || j === s.sel ? 0 : x));
    return { ...s, v: v.some(Boolean) ? v : tenPairs(r), sel: -1, score: s.score + 1 };
  },
  end: (s) => `${s.score} pairs.`,
});
const tenPairs = (r: Random) => shuffle(range(8).flatMap(() => ((a) => [a, 10 - a])(int(r, 1, 9))), r);
const builder = board<{ word: string; tiles: string[]; used: number[]; left: number; score: number }>({
  start: (_, r) => ({ ...newWord("", r), left: 75, score: 0 }),
  cols: (s) => s.word.length,
  cells: (s) => s.tiles.map((t, i) => ({ t: t.toUpperCase(), tone: s.used.includes(i) ? "gone" : "orange" })),
  status: (s) => (s.left > 0 ? "going" : "lost"),
  score: (s) => s.score,
  text: (s) => `Spell the word: ${[...s.word].map((_, i) => (s.used[i] === undefined ? "_" : s.tiles[s.used[i]]!.toUpperCase())).join(" ")}. ${s.left}s left, ${s.score} words.`,
  ms: () => 1000,
  beat: (s) => ({ ...s, left: s.left - 1 }),
  tap: (s, i, r) => {
    if (s.used.includes(i)) return { ...s, used: s.used.slice(0, s.used.indexOf(i)) };
    const used = [...s.used, i];
    const made = used.map((j) => s.tiles[j]).join("");
    if (used.length < s.word.length) return { ...s, used };
    return made === s.word ? { ...s, ...newWord(s.word, r), score: s.score + 1 } : { ...s, used: [] };
  },
  options: () => [{ t: "Clear" }, { t: "Skip" }],
  pick: (s, k, r) => (k === 0 ? { ...s, used: [] } : { ...s, ...newWord(s.word, r) }),
  end: (s) => `${s.score} words. The last one was “${s.word}”.`,
});
function newWord(not: string, r: Random) {
  const word = pick(WORDS.filter((w) => w !== not), r);
  let tiles = [...word];
  while (tiles.join("") === word) tiles = shuffle([...word], r);
  return { word, tiles, used: [] as number[] };
}

// ───────────── Save the word ─────────────
const LETTERS = [..."abcdefghijklmnopqrstuvwxyz"];
const missesOf = (s: { word: string; said: string[] }) => s.said.filter((c) => !s.word.includes(c)).length;
const hangman = board<{ word: string; said: string[] }>({
  start: (_, r) => ({ word: pick(WORDS, r), said: [] }),
  cols: (s) => s.word.length,
  cells: (s) => [...s.word].map((c) => ({ t: s.said.includes(c) || missesOf(s) >= 6 ? c.toUpperCase() : "", tone: s.said.includes(c) ? "good" : "plain" })),
  status: (s) => (missesOf(s) >= 6 ? "lost" : [...s.word].every((c) => s.said.includes(c)) ? "won" : "going"),
  text: (s) => `Guess the word, letter by letter. ${"❤️".repeat(Math.max(0, 6 - missesOf(s)))}`,
  options: (s) => LETTERS.map((c) => ({ t: c.toUpperCase(), tone: !s.said.includes(c) ? undefined : s.word.includes(c) ? "good" : "gone" })),
  pick: (s, k) => (s.said.includes(LETTERS[k]!) ? s : { ...s, said: [...s.said, LETTERS[k]!] }),
  end: (s) => `The word was “${s.word}”.`,
});

// ───────────── Clear the colours, and match three ─────────────
const [CW, CH] = [7, 8];
const blob = (c: number[], i: number) => group(i, CW, CH, (j) => c[j] === c[i]);
const clear = board<{ c: number[]; score: number }>({
  start: (_, r) => ({ c: range(CW * CH).map(() => int(r, 0, 3)), score: 0 }),
  cols: () => CW,
  cells: (s) => s.c.map((v) => ({ tone: v < 0 ? "gone" : COLORS[v] })),
  status: (s) => (s.c.some((v, i) => v >= 0 && blob(s.c, i).length > 1) ? "going" : "lost"),
  score: (s) => s.score,
  text: (s) => `Tap two or more of a colour that touch. Bigger groups score far more. ${s.score} points.`,
  tap: (s, i) => {
    const hit = s.c[i]! < 0 ? [] : blob(s.c, i);
    if (hit.length < 2) return s;
    const columns = range(CW).map((x) => range(CH).map((y) => y * CW + x).filter((j) => s.c[j]! >= 0 && !hit.includes(j)).map((j) => s.c[j]!)).filter((col) => col.length);
    return { c: range(CW * CH).map((j) => columns[j % CW]?.[Math.floor(j / CW) - (CH - (columns[j % CW]?.length ?? 0))] ?? -1), score: s.score + hit.length * (hit.length - 1) };
  },
  end: (s) => `No more groups. ${s.score} points.`,
});
const GEM = 6;
const GEMS = ["🍎", "🍋", "🍇", "🥝", "🫐"];
/** Every gem that is part of three or more in a line. */
export function matched(g: readonly number[]): Set<number> {
  const out = new Set<number>();
  for (const i of range(GEM * GEM)) for (const d of ["right", "down"] as const) {
    const a = next(i, d, GEM, GEM);
    const b = a < 0 ? -1 : next(a, d, GEM, GEM);
    if (b >= 0 && g[i] === g[a] && g[a] === g[b]) for (const x of [i, a, b]) out.add(x);
  }
  return out;
}
function settle(g: number[], r: Random): { g: number[]; score: number } {
  let score = 0;
  for (let chain = 1; ; chain++) {
    const hit = matched(g);
    if (hit.size === 0) return { g, score };
    score += hit.size * 10 * chain;
    const columns = range(GEM).map((x) => range(GEM).map((y) => y * GEM + x).filter((i) => !hit.has(i)).map((i) => g[i]!));
    for (const col of columns) while (col.length < GEM) col.unshift(int(r, 0, GEMS.length - 1));
    g = range(GEM * GEM).map((i) => columns[i % GEM]![Math.floor(i / GEM)]!);
  }
}
const swapGems = (g: number[], a: number, b: number) => g.map((v, i) => (i === a ? g[b]! : i === b ? g[a]! : v));
const fruits = board<{ g: number[]; sel: number; left: number; score: number }>({
  start: (_, r) => ({ g: settle(range(GEM * GEM).map(() => int(r, 0, GEMS.length - 1)), r).g, sel: -1, left: 20, score: 0 }),
  cols: () => GEM,
  cells: (s) => s.g.map((v, i) => ({ t: GEMS[v], tone: "plain", on: i === s.sel })),
  // Without any move left it would be a dead end, so it ends there too.
  status: (s) => (s.left > 0 && range(GEM * GEM).some((i) => beside(i, GEM, GEM).some((j) => matched(swapGems(s.g, i, j)).size)) ? "going" : "lost"),
  score: (s) => s.score,
  text: (s) => `Tap two fruits side by side to swap them and line up three. ${s.left} moves left, ${s.score} points.`,
  tap: (s, i, r) => {
    if (s.sel < 0 || !beside(s.sel, GEM, GEM).includes(i)) return { ...s, sel: s.sel === i ? -1 : i };
    const g = swapGems(s.g, s.sel, i);
    if (matched(g).size === 0) return { ...s, sel: -1 };
    const after = settle(g, r);
    return { g: after.g, sel: -1, left: s.left - 1, score: s.score + after.score };
  },
  end: (s) => `${s.score} points.`,
});

export const DUELS = {
  four: lineGame(7, 6, 4, true, "Four in a row wins. Tap a column."),
  five: lineGame(9, 9, 5, false, "Five in a row wins."),
  reversi, sticks, dice, code, higher, treasure, squares, echo, digits, chimp, newest, moles, reaction, shade, inorder, tens, builder, hangman, clear, fruits,
};
