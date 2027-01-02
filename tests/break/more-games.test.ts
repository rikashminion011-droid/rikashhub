import { describe, expect, it } from "vitest";
import { ARCADE, H, W, begin, type ArcadeDef } from "@/features/break/games/more/arcade";
import type { Status } from "@/features/break/games/more/board";
import { MORE_GAMES } from "@/features/break/games/more/catalog";
import { flips, judge, longest, matched } from "@/features/break/games/more/duels";
import { BOARDS } from "@/features/break/games/more/more-game";
import { pipesJoined, pourTube } from "@/features/break/games/more/puzzles";
import { QUIZZES, isPrime, numberWords, roman } from "@/features/break/games/more/quiz";
import { GAMES, GAME_INFO } from "@/features/break/model";

/** The same "random" numbers every run. */
function dice(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

describe("the list of games", () => {
  it("has more than 100, each with its own id and name, and each can be played", () => {
    expect(GAMES.length).toBeGreaterThan(100);
    expect(new Set(GAMES).size).toBe(GAMES.length);
    expect(new Set(GAMES.map((g) => GAME_INFO[g].name)).size).toBe(GAMES.length);
    const built = [...Object.keys(BOARDS), ...Object.keys(QUIZZES), ...Object.keys(ARCADE)];
    expect(MORE_GAMES.map((g) => g.id).sort()).toEqual(built.sort());
  });
});

describe("questions", () => {
  it("always offer the right answer once, without repeats", () => {
    for (const [id, make] of Object.entries(QUIZZES)) {
      const r = dice(7);
      for (let i = 0; i < 300; i++) {
        const q = make(i % 9, r);
        expect(q.choices[q.right], id).toBeTruthy();
        if (id !== "oddout") expect(new Set(q.choices).size, `${id}: ${q.ask} ${q.choices}`).toBe(q.choices.length);
        expect(q.choices.length, id).toBeGreaterThan(1);
      }
    }
  });
  it("know their facts", () => {
    expect([roman(94), roman(44), roman(9)]).toEqual(["XCIV", "XLIV", "IX"]);
    expect([numberWords(305), numberWords(42), numberWords(13)]).toEqual(["three hundred and five", "forty-two", "thirteen"]);
    expect([1, 2, 9, 29, 49].map(isPrime)).toEqual([false, true, false, true, false]);
    const r = dice(3);
    for (let i = 0; i < 200; i++) {
      const q = QUIZZES.times(i % 8, r);
      const [a, b] = q.ask.split(" × ").map(Number);
      expect(Number(q.choices[q.right])).toBe(a! * b!);
    }
  });
});

describe("boards", () => {
  it("start unfinished on every level and stay whole whatever is tapped", () => {
    for (const [id, def] of Object.entries(BOARDS)) {
      const r = dice(11);
      for (const level of [0, 1, 2, 4, 7]) {
        let s = def.start(level, r);
        expect(def.status(s), `${id} level ${level}`).toBe("going");
        for (let i = 0; i < 150 && def.status(s) === "going"; i++) {
          const n = def.cells(s).length;
          const k = Math.floor(r() * 4);
          if (k === 0 && def.beat && def.ms?.(s)) s = def.beat(s, r);
          else if (k === 1 && def.pick) s = def.pick(s, Math.floor(r() * def.options!(s).length), r);
          else if (k === 2 && def.swipe) s = def.swipe(s, (["up", "down", "left", "right"] as const)[Math.floor(r() * 4)]!, r);
          else if (def.tap) s = def.tap(s, Math.floor(r() * n), r);
          expect(def.cols(s), id).toBeGreaterThan(0);
          expect(["going", "won", "lost", "draw", "stuck"] satisfies Status[]).toContain(def.status(s));
          def.text?.(s);
          def.end?.(s);
        }
      }
    }
  }, 60_000);
  it("against the computer always reach an end", () => {
    for (const id of ["four", "five", "reversi", "sticks", "dice"]) {
      const def = BOARDS[id]!;
      for (let g = 0; g < 8; g++) {
        const r = dice(g + 1);
        let s = def.start(g, r);
        let i = 0;
        for (; i < 5000 && def.status(s) === "going"; i++) {
          if (def.ms?.(s)) s = def.beat!(s, r);
          else if (def.pick) s = def.pick(s, Math.floor(r() * 3), r);
          else s = def.tap!(s, Math.floor(r() * def.cells(s).length), r);
        }
        expect(def.status(s), id).not.toBe("going");
      }
    }
  });
  it("know their rules", () => {
    expect(judge([0, 0, 1, 2], [0, 1, 0, 0])).toEqual([1, 2]);
    const line = Array.from({ length: 42 }, (_, i) => (i > 34 && i < 38 ? ("me" as const) : null));
    expect(longest(line, 38, "me", 7, 6)).toBe(4);
    const start = Array.from({ length: 36 }, (_, i) => (i === 14 || i === 21 ? ("me" as const) : i === 15 || i === 20 ? ("pc" as const) : null));
    expect(flips(start, 16, "me")).toEqual([15]);
    expect(flips(start, 0, "me")).toEqual([]);
    expect(matched([1, 1, 1, 2, 3, 4, ...Array.from({ length: 30 }, (_, i) => 10 + i)])).toEqual(new Set([0, 1, 2]));
    expect(pourTube([[1, 2, 2], [2], []], 0, 1)).toEqual([[1], [2, 2, 2], []]);
    expect(pourTube([[1], [2], []], 0, 1)).toBeNull();
    expect(pipesJoined([2, 8, 2, 8], 2)).toBe(true);
    expect(pipesJoined([2, 4, 2, 8], 2)).toBe(false);
  });
  it("the tower can be finished", () => {
    const def = BOARDS.tower!;
    let s = def.start(0, Math.random);
    for (const [a, b] of [[0, 2], [0, 1], [2, 1], [0, 2], [1, 0], [1, 2], [0, 2]]) s = def.tap!(def.tap!(s, a!, Math.random), b!, Math.random);
    expect(def.status(s)).toBe("won");
  });
});

describe("moving games", () => {
  it("end when nothing is done, and can be played for a while by some way of playing", () => {
    for (const [id, d] of Object.entries(ARCADE)) {
      const def: ArcadeDef = d;
      const run = (play: (t: number, r: () => number) => { x: number; y: number; down: boolean; tap: boolean }) => {
        const r = dice(5);
        const s = begin(def, r);
        for (let i = 0; i < 60 * 240 && !s.over; i++) {
          s.time += 1 / 60;
          def.step(s, 1 / 60, play(i, r), r);
          expect(Number.isFinite(s.me.x + s.me.y) && s.all.length < 300, id).toBe(true);
        }
        return s;
      };
      const wild = run((_, r) => ({ x: r() * W, y: r() * H, down: r() < 0.5, tap: r() < 0.06 }));
      expect(wild.time, id).toBeGreaterThan(0.3);
      if (!["stack", "target", "hop"].includes(id)) expect(run(() => ({ x: W / 2, y: 0, down: false, tap: false })).over, id).toBe(true);
    }
  });
});
