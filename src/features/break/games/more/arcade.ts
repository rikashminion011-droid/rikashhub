/** Moving games on a drawing area of 320 × 400, or 640 × 400 for the ones that run sideways. Each has a start, a step in time, and a picture. */

export const W = 320;
export const H = 400;
/** The width of a game that runs sideways. */
export const WIDE = 640;
type Random = () => number;
export interface Input {
  /** Where the finger (or the arrow keys) points. */
  x: number;
  y: number;
  down: boolean;
  /** Pressed since the last step. */
  tap: boolean;
}
export interface Thing {
  x: number;
  y: number;
  w: number;
  h: number;
  vx?: number;
  vy?: number;
  t?: string;
  c?: string;
  hit?: boolean;
}
export interface Play {
  score: number;
  over: boolean;
  time: number;
  /** When the next thing comes. */
  wait: number;
  me: Thing;
  all: Thing[];
  n: number;
  lives: number;
}
export interface ArcadeDef {
  how: string;
  start: (r: Random) => Partial<Play>;
  /** `dt` in seconds. Changes `s`. */
  step: (s: Play, dt: number, i: Input, r: Random) => void;
  draw: (g: CanvasRenderingContext2D, s: Play) => void;
  sky: string;
  /** Runs sideways: played on a wide picture, with the phone turned. */
  wide?: boolean;
}
export const begin = (d: ArcadeDef, r: Random): Play => ({ score: 0, over: false, time: 0, wait: 0, me: { x: W / 2, y: H - 30, w: 30, h: 30 }, all: [], n: 0, lives: 3, ...d.start(r) });

const between = (r: Random, a: number, b: number) => a + r() * (b - a);
/** Things are placed by their middle. */
const touch = (a: Thing, b: Thing) => Math.abs(a.x - b.x) * 2 < a.w + b.w && Math.abs(a.y - b.y) * 2 < a.h + b.h;
const follow = (s: Play, i: Input, dt: number, speed = 14) => {
  s.me.x += (Math.max(s.me.w / 2, Math.min(W - s.me.w / 2, i.x)) - s.me.x) * Math.min(1, dt * speed);
};
const box = (g: CanvasRenderingContext2D, t: Thing, c = t.c ?? "#2563eb") => {
  g.fillStyle = c;
  g.beginPath();
  g.roundRect(t.x - t.w / 2, t.y - t.h / 2, t.w, t.h, Math.min(6, t.w / 2, t.h / 2));
  g.fill();
};
const icon = (g: CanvasRenderingContext2D, t: Thing, text = t.t ?? "") => {
  g.font = `${t.h}px system-ui`;
  g.fillStyle = "#111";
  g.fillText(text, t.x, t.y + 1);
};
const ball = (g: CanvasRenderingContext2D, t: Thing, c: string) => {
  g.fillStyle = c;
  g.beginPath();
  g.arc(t.x, t.y, t.w / 2, 0, 7);
  g.fill();
};
/** Moves everything and drops what has left the picture. */
const drift = (s: Play, dt: number) => {
  for (const t of s.all) [t.x, t.y] = [t.x + (t.vx ?? 0) * dt, t.y + (t.vy ?? 0) * dt];
  s.all = s.all.filter((t) => !t.hit && t.x > -60 && t.x < WIDE + 120 && t.y > -80 && t.y < H + 60);
};
const every = (s: Play, dt: number, gap: number, make: () => void) => {
  s.wait -= dt;
  if (s.wait > 0) return;
  s.wait = gap;
  make();
};
const hearts = (g: CanvasRenderingContext2D, s: Play) => icon(g, { x: W - 30, y: 14, w: 0, h: 13 }, "❤️".repeat(s.lives));
const HUES = ["#dc2626", "#2563eb", "#eab308"];

/** A bird that taps (or a balloon that holds) through gaps in the walls. */
const gaps = (hold: boolean, me: string, how: string): ArcadeDef => ({
  how,
  wide: true,
  sky: "#bae6fd",
  start: () => ({ me: { x: 70, y: 180, w: 22, h: 24, vy: 0 } }),
  step: (s, dt, i, r) => {
    s.me.vy = hold ? s.me.vy! + (i.down ? -620 : 520) * dt : i.tap ? -230 : s.me.vy! + 720 * dt;
    s.me.y += s.me.vy * dt;
    every(s, dt, Math.max(1.15, 1.7 - s.score * 0.02), () => {
      const room = Math.max(95, 140 - s.score * 2);
      const top = between(r, 30, H - room - 50);
      const vx = -130 - Math.min(70, s.score * 3);
      s.all.push({ x: WIDE + 30, y: top / 2, w: 44, h: top, vx, c: "#15803d" }, { x: WIDE + 30, y: (top + room + H) / 2, w: 44, h: H - top - room, vx, c: "#15803d" });
    });
    const before = s.all.filter((t) => t.x > 70).length;
    drift(s, dt);
    s.score += Math.round((before - s.all.filter((t) => t.x > 70).length) / 2);
    s.over = s.me.y > H - 8 || s.me.y < 0 || s.all.some((t) => touch(t, s.me));
  },
  draw: (g, s) => {
    for (const t of s.all) box(g, t);
    icon(g, s.me, me);
  },
});

/** Things fall; some are caught, some are kept away from. */
const falling = (good: string[], bad: string[], me: string, catches: boolean, how: string, sky: string): ArcadeDef => ({
  how,
  sky,
  start: () => ({ me: { x: W / 2, y: H - 26, w: 40, h: 36 } }),
  step: (s, dt, i, r) => {
    follow(s, i, dt);
    every(s, dt, Math.max(0.28, 0.85 - s.time * 0.008), () => {
      const isGood = catches && r() > 0.25;
      const list = isGood ? good : bad;
      s.all.push({ x: between(r, 18, W - 18), y: -20, w: 24, h: 26, vy: between(r, 130, 190) + s.time * 2.5, t: list[Math.floor(r() * list.length)], c: isGood ? "good" : "bad" });
    });
    for (const t of s.all) {
      if (touch(t, s.me)) {
        t.hit = true;
        if (t.c === "good") s.score++;
        else s.lives--;
      } else if (t.c === "good" && t.y > H + 20) [t.hit, s.lives] = [true, s.lives - 1];
    }
    drift(s, dt);
    if (!catches) s.score = Math.floor(s.time);
    s.over = s.lives <= 0;
  },
  draw: (g, s) => {
    for (const t of s.all) icon(g, t);
    icon(g, s.me, me);
    hearts(g, s);
  },
});

export const ARCADE = {
  flap: gaps(false, "🐤", "Tap to flap. Do not touch the walls."),
  copter: gaps(true, "🚁", "Hold to rise, let go to sink."),
  catch: falling(["🍎", "🍊", "🍇", "🍓"], ["💣"], "🧺", true, "Move the basket. Catch the fruit, leave the bombs.", "#dcfce7"),
  dodge: falling([], ["☄️", "🪨"], "🚀", false, "Move out of the way for as long as you can.", "#c7d2fe"),
  bricks: {
    how: "Move the bat to keep the ball up, and break every brick.",
    sky: "#ede9fe",
    start: () => ({ me: { x: W / 2, y: H - 20, w: 70, h: 10 }, all: wall(), n: 0 }),
    step: (s, dt, i) => {
      follow(s, i, dt, 20);
      const b = s.all[0]!;
      const speed = 210 + s.n * 30;
      if (!b.vy) [b.vx, b.vy] = [speed * 0.5, -speed * 0.85];
      b.x += b.vx! * dt;
      b.y += b.vy * dt;
      if (b.x < 6 || b.x > W - 6) [b.vx, b.x] = [b.x < 6 ? Math.abs(b.vx!) : -Math.abs(b.vx!), Math.max(6, Math.min(W - 6, b.x))];
      if (b.y < 6) b.vy = Math.abs(b.vy);
      if (b.vy > 0 && touch(b, s.me)) {
        const a = ((b.x - s.me.x) / s.me.w) * 2;
        [b.vx, b.vy] = [Math.sin(a) * speed, -Math.cos(a) * speed];
      }
      const hit = s.all.slice(1).find((t) => touch(t, b));
      if (hit) {
        s.score++;
        s.all = s.all.filter((t) => t !== hit);
        if (Math.abs(b.y - hit.y) / hit.h > Math.abs(b.x - hit.x) / hit.w) b.vy = b.y > hit.y ? Math.abs(b.vy) : -Math.abs(b.vy);
        else b.vx = b.x > hit.x ? Math.abs(b.vx!) : -Math.abs(b.vx!);
      }
      if (s.all.length === 1) [s.all, s.n] = [wall(), s.n + 1];
      if (b.y > H + 10) [s.lives, s.all[0]] = [s.lives - 1, { x: s.me.x, y: H - 40, w: 11, h: 11 }];
      s.over = s.lives <= 0;
    },
    draw: (g, s) => {
      for (const t of s.all.slice(1)) box(g, t);
      box(g, s.me, "#4c1d95");
      ball(g, s.all[0]!, "#111827");
      hearts(g, s);
    },
  },
  pong: {
    how: "Move your bat at the bottom. Let the ball past and you lose a heart.",
    sky: "#ccfbf1",
    start: () => ({ me: { x: W / 2, y: H - 18, w: 66, h: 10 }, all: [{ x: W / 2, y: 18, w: 60, h: 10 }, { x: W / 2, y: H / 2, w: 13, h: 13, vx: 90, vy: 190 }] }),
    step: (s, dt, i) => {
      follow(s, i, dt, 20);
      const [pc, b] = s.all as [Thing, Thing];
      const fast = 1 + s.n * 0.04;
      b.x += b.vx! * dt * fast;
      b.y += b.vy! * dt * fast;
      if (b.x < 7 || b.x > W - 7) b.vx = b.x < 7 ? Math.abs(b.vx!) : -Math.abs(b.vx!);
      pc.x += Math.max(-130 * dt, Math.min(130 * dt, b.x - pc.x));
      if (b.vy! > 0 && touch(b, s.me)) [b.vy, b.vx, s.n] = [-190, (b.x - s.me.x) * 7, s.n + 1];
      if (b.vy! < 0 && touch(b, pc)) b.vy = 190;
      const gone = b.y < -10 ? 1 : b.y > H + 10 ? -1 : 0;
      if (gone) {
        if (gone > 0) s.score++;
        else s.lives--;
        [b.x, b.y, b.vx, b.vy, s.n] = [W / 2, H / 2, gone * 80, -190 * gone, 0];
      }
      s.over = s.lives <= 0;
    },
    draw: (g, s) => {
      box(g, s.all[0]!, "#dc2626");
      box(g, s.me);
      ball(g, s.all[1]!, "#111827");
      hearts(g, s);
    },
  },
  stack: {
    how: "Tap to drop the moving block on the pile. What hangs over is cut off.",
    sky: "#ffedd5",
    start: () => ({ me: { x: 0, y: 0, w: 110, h: 20 }, all: [{ x: W / 2, y: 0, w: 110, h: 20 }] }),
    step: (s, _, i) => {
      const top = s.all.at(-1)!;
      s.me.x = W / 2 + Math.sin(s.time * (1.6 + s.score * 0.05)) * 125;
      if (!i.tap) return;
      const [a, b] = [Math.max(top.x - top.w / 2, s.me.x - s.me.w / 2), Math.min(top.x + top.w / 2, s.me.x + s.me.w / 2)];
      if (b - a < 2) return void (s.over = true);
      const good = top.w - (b - a) < 5;
      s.all.push({ x: good ? top.x : (a + b) / 2, y: 0, w: good ? top.w : b - a, h: 20 });
      s.me.w = s.all.at(-1)!.w;
      s.score++;
    },
    draw: (g, s) => {
      const shown = s.all.slice(-13);
      shown.forEach((t, k) => box(g, { ...t, y: H - 20 - k * 20 }, `hsl(${((s.all.length - shown.length + k) * 23) % 360} 65% 50%)`));
      box(g, { ...s.me, y: H - 20 - shown.length * 20 }, "#1f2937");
    },
  },
  invaders: {
    how: "Move the ship. It shoots by itself. Do not let them land.",
    sky: "#e0e7ff",
    start: () => ({ me: { x: W / 2, y: H - 22, w: 28, h: 30 } }),
    step: (s, dt, i, r) => {
      follow(s, i, dt);
      s.n -= dt;
      if (s.n <= 0) {
        s.n = 0.28;
        s.all.push({ x: s.me.x, y: H - 44, w: 4, h: 12, vy: -420, c: "shot" });
      }
      every(s, dt, Math.max(0.35, 1.1 - s.time * 0.01), () => s.all.push({ x: between(r, 20, W - 20), y: -16, w: 26, h: 26, vy: 45 + s.time, vx: between(r, -25, 25), t: r() < 0.5 ? "👾" : "🛸" }));
      for (const t of s.all) {
        if (!t.t) continue;
        if (t.x < 14 || t.x > W - 14) t.vx = t.x < 14 ? Math.abs(t.vx!) : -Math.abs(t.vx!);
        const shot = s.all.find((b) => b.c === "shot" && !b.hit && touch(b, t));
        if (shot) [shot.hit, t.hit, s.score] = [true, true, s.score + 1];
        else if (t.y > H - 8 || touch(t, s.me)) [t.hit, s.lives] = [true, s.lives - 1];
      }
      drift(s, dt);
      s.over = s.lives <= 0;
    },
    draw: (g, s) => {
      for (const t of s.all) if (t.t) icon(g, t);
      else box(g, t, "#dc2626");
      icon(g, s.me, "🚀");
      hearts(g, s);
    },
  },
  hop: {
    how: "It jumps by itself. Move left and right to land on the clouds and climb.",
    sky: "#e0f2fe",
    start: (r) => ({ me: { x: W / 2, y: H - 60, w: 26, h: 28, vy: -420 }, all: [{ x: W / 2, y: H - 20, w: 70, h: 10 }, ...Array.from({ length: 6 }, (_, k) => ({ x: between(r, 40, W - 40), y: H - 80 - k * 60, w: 60, h: 10 }))] }),
    step: (s, dt, i, r) => {
      follow(s, i, dt, 9);
      const feet = s.me.y + 14;
      s.me.vy! += 800 * dt;
      s.me.y += s.me.vy! * dt;
      if (s.me.vy! > 0) for (const t of s.all) if (feet <= t.y && s.me.y + 14 >= t.y - 5 && Math.abs(t.x - s.me.x) < t.w / 2 + 10) [s.me.vy, s.me.y] = [-420, t.y - 20];
      if (s.me.y < 170) {
        const up = 170 - s.me.y;
        s.me.y = 170;
        s.n += up;
        for (const t of s.all) t.y += up;
      }
      s.all = s.all.filter((t) => t.y < H + 10);
      while (s.all.length < 7) s.all.push({ x: between(r, 35, W - 35), y: Math.min(...s.all.map((t) => t.y)) - 60 - Math.min(30, s.score / 8), w: Math.max(36, 60 - s.score / 8), h: 10 });
      s.score = Math.floor(s.n / 20);
      s.over = s.me.y > H + 20;
    },
    draw: (g, s) => {
      for (const t of s.all) box(g, t, "#64748b");
      icon(g, s.me, "🐸");
    },
  },
  runner: {
    how: "Tap to jump over the cactus. Tap again in the air for a second jump.",
    wide: true,
    sky: "#fef3c7",
    start: () => ({ me: { x: 60, y: H - 54, w: 22, h: 30, vy: 0 }, wait: 1 }),
    step: (s, dt, i, r) => {
      const ground = H - 54;
      if (i.tap && s.n < 2) [s.me.vy, s.n] = [-390, s.n + 1];
      s.me.vy! += 1050 * dt;
      s.me.y = Math.min(ground, s.me.y + s.me.vy! * dt);
      if (s.me.y === ground) [s.me.vy, s.n] = [0, 0];
      every(s, dt, between(r, 0.9, 1.7) * Math.max(0.65, 1 - s.time / 120), () => s.all.push({ x: WIDE + 20, y: H - 54, w: 18, h: between(r, 26, 42), vx: -190 - s.time * 3, t: "🌵" }));
      drift(s, dt);
      s.score = Math.floor(s.time * 2);
      s.over = s.all.some((t) => touch({ ...t, w: 12, h: t.h - 8 }, s.me));
    },
    draw: (g, s) => {
      g.fillStyle = "#b45309";
      g.fillRect(0, H - 38, WIDE, 38);
      for (const t of s.all) icon(g, t);
      icon(g, s.me, "🏃");
    },
  },
  balloons: {
    how: "Pop the balloons before they fly away.",
    sky: "#fce7f3",
    start: () => ({}),
    step: (s, dt, i, r) => {
      every(s, dt, Math.max(0.3, 0.9 - s.time * 0.01), () => s.all.push({ x: between(r, 25, W - 25), y: H + 30, w: 44, h: 42, vy: -70 - s.time * 2, t: "🎈" }));
      if (i.tap) {
        const hit = s.all.find((t) => touch(t, { x: i.x, y: i.y, w: 12, h: 16 }));
        if (hit) [hit.hit, s.score] = [true, s.score + 1];
      }
      for (const t of s.all) if (!t.hit && t.y < -24) [t.hit, s.lives] = [true, s.lives - 1];
      drift(s, dt);
      s.over = s.lives <= 0;
    },
    draw: (g, s) => {
      for (const t of s.all) icon(g, t);
      hearts(g, s);
    },
  },
  racer: {
    how: "Point at a lane to change into it. Do not hit the other cars.",
    sky: "#d1d5db",
    start: () => ({ me: { x: W / 2, y: H - 44, w: 34, h: 40 } }),
    step: (s, dt, i, r) => {
      const lane = Math.max(0, Math.min(2, Math.floor((i.x / W) * 3)));
      s.me.x += ((lane + 0.5) * (W / 3) - s.me.x) * Math.min(1, dt * 12);
      every(s, dt, Math.max(0.5, 1.05 - s.time * 0.008), () => {
        const free = Math.floor(r() * 3);
        for (const k of [0, 1, 2]) if (k !== free && r() < 0.65) s.all.push({ x: (k + 0.5) * (W / 3), y: -40, w: 34, h: 40, vy: 190 + s.time * 3.5, t: ["🚙", "🚕", "🚚"][k] });
      });
      const ahead = s.all.filter((t) => t.y < H).length;
      drift(s, dt);
      s.score += ahead - s.all.filter((t) => t.y < H).length;
      s.over = s.all.some((t) => touch({ ...t, w: 28, h: 34 }, s.me));
    },
    draw: (g, s) => {
      g.fillStyle = "#fff";
      for (const k of [1, 2]) for (let y = ((s.time * 220) % 50) - 50; y < H; y += 50) g.fillRect((k * W) / 3 - 2, y, 4, 26);
      for (const t of s.all) icon(g, t);
      icon(g, s.me, "🏎️");
    },
  },
  flip: {
    how: "Tap to fall the other way: floor to ceiling and back.",
    wide: true,
    sky: "#f5d0fe",
    start: () => ({ me: { x: 60, y: H - 40, w: 22, h: 24, vy: 1 }, wait: 1 }),
    step: (s, dt, i, r) => {
      if (i.tap) s.me.vy = -s.me.vy!;
      s.me.y = Math.max(40, Math.min(H - 40, s.me.y + s.me.vy! * 900 * dt));
      every(s, dt, Math.max(0.55, 1.1 - s.time * 0.008), () => s.all.push({ x: WIDE + 20, y: r() < 0.5 ? 58 : H - 58, w: 24, h: 60, vx: -190 - s.time * 3, c: "#a21caf" }));
      drift(s, dt);
      s.score = Math.floor(s.time * 2);
      s.over = s.all.some((t) => touch(t, s.me));
    },
    draw: (g, s) => {
      g.fillStyle = "#701a75";
      g.fillRect(0, 0, WIDE, 28);
      g.fillRect(0, H - 28, WIDE, 28);
      for (const t of s.all) box(g, t);
      ball(g, s.me, "#2563eb");
    },
  },
  target: {
    how: "Tap when the line is inside the green part. It gets smaller and faster.",
    sky: "#f1f5f9",
    start: (r) => ({ me: { x: 0, y: 200, w: 4, h: 70 }, all: [{ x: between(r, 70, W - 70), y: 200, w: 90, h: 50 }] }),
    step: (s, dt, i, r) => {
      s.n += dt * (1.7 + s.score * 0.09);
      s.me.x = W / 2 + Math.sin(s.n) * 145;
      if (!i.tap) return;
      if (touch(s.me, s.all[0]!)) {
        s.score++;
        s.all = [{ x: between(r, 50, W - 50), y: 200, w: Math.max(18, 90 - s.score * 5), h: 50 }];
      } else s.lives--;
      s.over = s.lives <= 0;
    },
    draw: (g, s) => {
      box(g, { x: W / 2, y: 200, w: 300, h: 50 }, "#cbd5e1");
      box(g, s.all[0]!, "#16a34a");
      box(g, s.me, "#111827");
      hearts(g, s);
    },
  },
  colours: {
    how: "Tap to change your colour. It must match the bar that comes down.",
    sky: "#ecfccb",
    start: () => ({ me: { x: W / 2, y: H - 60, w: 34, h: 34 }, n: 0 }),
    step: (s, dt, i, r) => {
      if (i.tap) s.n = (s.n + 1) % 3;
      every(s, dt, Math.max(0.75, 1.6 - s.time * 0.012), () => s.all.push({ x: W / 2, y: -10, w: W, h: 16, vy: 150 + s.time * 2, c: HUES[Math.floor(r() * 3)] }));
      for (const t of s.all) if (t.y > H - 76) {
        t.hit = true;
        if (t.c === HUES[s.n]) s.score++;
        else s.over = true;
      }
      drift(s, dt);
    },
    draw: (g, s) => {
      for (const t of s.all) box(g, t);
      ball(g, s.me, HUES[s.n]!);
    },
  },
} satisfies Record<string, ArcadeDef>;
export type ArcadeId = keyof typeof ARCADE;

/** The ball first, then the bricks. */
function wall(): Thing[] {
  return [{ x: W / 2, y: H - 60, w: 11, h: 11 }, ...Array.from({ length: 40 }, (_, i) => ({ x: 20 + (i % 8) * 40, y: 40 + Math.floor(i / 8) * 18, w: 36, h: 14, c: `hsl(${Math.floor(i / 8) * 55} 70% 50%)` }))];
}
