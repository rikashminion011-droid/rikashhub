import { describe, expect, it } from "vitest";
import { GARDEN_NAMES, LEAVES, PIP, ROWS, enterGarden, gardenOf, step, type Keys, type Run } from "@/features/break/games/sprout";

const idle: Keys = { left: false, right: false, jump: false };
const right: Keys = { ...idle, right: true };
const copy = (r: Run): Run => ({ ...r, taken: new Set(r.taken), embers: r.embers.map((e) => ({ ...e })) });
const play = (r: Run, keys: Keys, steps: number) => {
  for (let i = 0; i < steps; i++) step(r, keys);
  return r;
};

/** Plays a garden by trying short moves and going furthest right first. True when it is finished without being hurt. */
function finish(level: number): { done: boolean; furthest: number } {
  const moves: Keys[] = [right, { ...right, jump: true }, idle, { ...idle, left: true }];
  const buckets = new Map<number, Run[]>();
  const add = (r: Run) => {
    const at = Math.floor(r.x);
    buckets.set(at, [...(buckets.get(at) ?? []), r]);
  };
  const seen = new Set<string>();
  add(play(enterGarden(level), idle, 20));
  let furthest = 0;
  for (let tries = 0; tries < 60_000; tries++) {
    const at = Math.max(...buckets.keys());
    const list = buckets.get(at);
    if (!list) break;
    const from = list.pop()!;
    if (list.length === 0) buckets.delete(at);
    furthest = Math.max(furthest, from.x);
    for (const m of moves) {
      const r = play(copy(from), m, 6);
      if (r.leaves < LEAVES) continue;
      if (r.status === "goal") return { done: true, furthest: r.x };
      const key = [Math.round(r.x * 3), Math.round(r.y * 3), Math.round(r.vy / 3), Math.sign(r.vx), r.airJump, r.jumpHeld, ...r.embers.filter((e) => Math.abs(e.x - r.x) < 5).map((e) => Math.round((e.hovers ? e.y : e.x) * 2) * e.way)].join();
      if (seen.has(key)) continue;
      seen.add(key);
      add(r);
    }
  }
  return { done: false, furthest };
}

describe("Garden Run", () => {
  it("has whole gardens: even rows, one start, one glasshouse, and ground under Pip", () => {
    for (const [level] of GARDEN_NAMES.entries()) {
      const g = gardenOf(level);
      expect(g.rows).toHaveLength(ROWS);
      expect(new Set(g.rows.map((r) => r.length))).toEqual(new Set([g.width]));
      expect([...g.rows.join("")].filter((c) => c === "P" || c === "G").sort()).toEqual(["G", "P"]);
      expect(play(enterGarden(level), idle, 30).grounded).toBe(true);
      expect(g.embers.every((e) => e.to > e.from)).toBe(true);
    }
  });
  it.each(GARDEN_NAMES.map((name, i) => [name, i] as const))("%s can be finished without being hurt", (_, level) => {
    expect(finish(level)).toMatchObject({ done: true });
  });
  it("jumps higher when held, and once more in the air but not twice", () => {
    const top = (keys: (i: number) => Keys) => {
      const r = play(enterGarden(0), idle, 30);
      const floor = r.y;
      let high = 0;
      for (let i = 0; i < 90; i++) {
        step(r, keys(i));
        high = Math.max(high, floor - r.y);
      }
      return high;
    };
    const jump = { ...idle, jump: true };
    const tap = top((i) => (i < 3 ? jump : idle));
    const held = top(() => jump);
    const twice = top((i) => (i % 22 < 20 ? jump : idle));
    expect(tap).toBeLessThan(held - 0.5);
    expect(twice).toBeGreaterThan(held + 1);
    expect(twice).toBeLessThan(5);
  });
  it("gathers a drop once, and takes a leaf and goes back to the start after a fall", () => {
    const r = enterGarden(0);
    r.x = 9;
    r.y = 5.5;
    play(r, idle, 60);
    expect(r.score).toBe(10);
    r.x = 19.2;
    r.y = 9;
    play(r, idle, 60);
    expect([r.leaves, Math.floor(r.x)]).toEqual([LEAVES - 1, r.garden.start.x]);
    expect(r.y + PIP.h).toBeCloseTo(8, 1);
  });
  it("ends when the last leaf is lost, and carries score and leaves to the next garden", () => {
    const r = enterGarden(1, { score: 250, leaves: 1 });
    expect([r.score, r.leaves]).toEqual([250, 1]);
    r.y = 20;
    expect(step(r, idle)).toEqual(["hurt", "over"]);
    expect(step(r, right)).toEqual([]);
  });
});
