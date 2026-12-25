/**
 * Garden Run: Pip, a sprout, runs through five gardens gathering dewdrops on the way to the glasshouse at the end. Pip can
 * jump once more in the air. Embers and brambles cost a leaf; falling costs one too and goes back to the last lantern.
 * This file is the rules and the gardens, with no screen in them. Distances are in tiles, times in seconds, y grows downwards.
 */

export const ROWS = 10;
export const STEP = 1 / 60;
export const PIP = { w: 0.7, h: 0.86 };
export const LEAVES = 3;

const RUN = 6;
const PUSH = 42;
const GRAVITY = 34;
const JUMP = 12.6;
const AIR_JUMP = 11;
const SPRING = 18.5;
/** A jump pressed this long after leaving an edge, or before landing, still counts. */
const FORGIVE = 0.11;
/** Safe for a moment after being hurt. */
const SAFE = 1.4;

/*
 * The pieces gardens are put together from, lowest rows last (the rows above are sky).
 *   # soil   = plank (only from above)   ^ brambles   s springy leaf   o dewdrop
 *   e ember going back and forth   h ember going up and down   c lantern   P Pip's start   G glasshouse
 */
const PIECES = {
  start: [".P......", "########", "########"],
  goal: ["........", ".....G..", "########", "########"],
  lantern: ["..c...", "######", "######"],
  drops: [".o.o.o..", "........", "########", "########"],
  gap: ["...o....", "..o.o...", "........", "###..###", "###..###"],
  wideGap: ["....oo....", "...o..o...", "..........", "###....###", "###....###"],
  stairs: ["......oo", "........", "......##", "...#####", "########", "########"],
  brambles: ["....oo....", "..........", "....^^....", "##########", "##########"],
  thicket: [".....o.....", "...........", "..^^...^^..", "###########", "###########"],
  walker: ["...o..o...", "..........", "#....e...#", "##########", "##########"],
  planks: ["......oo......", "..............", "......==......", "..==......==..", "..............", "#............#", "#............#"],
  spring: ["......ooo.", "......===.", "..........", "..........", "..........", "..s.......", "##########", "##########"],
  hover: ["....o.....", "..........", "....h.....", "..........", "###...####", "###...####"],
  tower: ["......o......", ".....###.....", ".....###.....", "..==.###.==..", ".....###.....", "#############", "#############"],
  islands: ["..............", ".....o....o...", "..............", "....##...##...", "#...##...##..#", "#...##...##..#"],
  guarded: ["....ooo....", "...........", "...=====...", ".........e.", "...........", "###########", "###########"],
  cave: ["############", "############", "............", ".o..o..o..o.", "....^...^...", "############", "############"],
} as const;
type Piece = keyof typeof PIECES;

const GARDENS: { name: string; pieces: Piece[] }[] = [
  { name: "Morning beds", pieces: ["start", "drops", "gap", "stairs", "drops", "brambles", "lantern", "gap", "walker", "wideGap", "drops", "goal"] },
  { name: "Orchard", pieces: ["start", "walker", "gap", "planks", "drops", "spring", "lantern", "brambles", "wideGap", "walker", "stairs", "gap", "goal"] },
  { name: "Rain pond", pieces: ["start", "islands", "drops", "hover", "thicket", "lantern", "planks", "wideGap", "guarded", "islands", "lantern", "hover", "spring", "goal"] },
  { name: "Old wall", pieces: ["start", "tower", "walker", "cave", "gap", "lantern", "spring", "tower", "hover", "thicket", "lantern", "islands", "guarded", "cave", "goal"] },
  { name: "Night garden", pieces: ["start", "hover", "islands", "guarded", "lantern", "cave", "walker", "planks", "tower", "lantern", "thicket", "hover", "wideGap", "islands", "spring", "walker", "goal"] },
];
export const GARDEN_NAMES = GARDENS.map((g) => g.name);

export interface Ember {
  x: number;
  y: number;
  /** Where it turns: along x when it walks, along y when it hovers. */
  from: number;
  to: number;
  way: 1 | -1;
  hovers: boolean;
}
/** What never changes in a garden. */
export interface Garden {
  name: string;
  width: number;
  rows: string[];
  start: { x: number; y: number };
  goal: { x: number; y: number };
  embers: Ember[];
}

export function gardenOf(level: number): Garden {
  const { name, pieces } = GARDENS[level]!;
  const rows = Array.from({ length: ROWS }, (_, r) =>
    pieces
      .map((p) => {
        const piece: readonly string[] = PIECES[p];
        return piece[r - (ROWS - piece.length)] ?? ".".repeat(piece[0]!.length);
      })
      .join(""),
  );
  const width = rows[0]!.length;
  let start = { x: 1, y: 1 };
  let goal = { x: width - 2, y: 1 };
  const embers: Ember[] = [];
  const solid = (x: number, y: number) => rows[y]?.[x] === "#";
  rows.forEach((row, y) =>
    [...row].forEach((c, x) => {
      if (c === "P") start = { x, y };
      if (c === "G") goal = { x, y };
      if (c === "h") embers.push({ x, y, from: y - 1.6, to: y + 1.6, way: 1, hovers: true });
      if (c === "e") {
        // It walks above the nearest soil, up to a wall, an edge or four tiles from where it began.
        let ground = y;
        while (ground < ROWS - 1 && !solid(x, ground + 1)) ground++;
        const open = (at: number) => at >= 0 && at < width && !solid(at, ground) && solid(at, ground + 1);
        let from = x;
        let to = x;
        while (x - from < 4 && open(from - 1)) from--;
        while (to - x < 4 && open(to + 1)) to++;
        embers.push({ x, y: ground, from, to, way: -1, hovers: false });
      }
    }),
  );
  return { name, width, rows, start, goal, embers };
}

export interface Keys {
  left: boolean;
  right: boolean;
  jump: boolean;
}
export type Happening = "jump" | "drop" | "spring" | "hurt" | "lantern" | "goal" | "over";

export interface Run {
  level: number;
  garden: Garden;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  grounded: boolean;
  /** Seconds left in which a jump from the ground still counts. */
  ledge: number;
  /** Seconds left in which a jump already pressed still counts. */
  asked: number;
  airJump: boolean;
  jumpHeld: boolean;
  safe: number;
  leaves: number;
  score: number;
  /** Dewdrops gathered and lanterns lit, as row × width + column. */
  taken: Set<number>;
  back: { x: number; y: number };
  embers: Ember[];
  status: "playing" | "goal" | "over";
}

const stand = (at: { x: number; y: number }) => ({ x: at.x + (1 - PIP.w) / 2, y: at.y + 1 - PIP.h });

export function enterGarden(level: number, kept?: Pick<Run, "score" | "leaves">): Run {
  const garden = gardenOf(level);
  return { level, garden, ...stand(garden.start), vx: 0, vy: 0, facing: 1, grounded: false, ledge: 0, asked: 0, airJump: true, jumpHeld: false, safe: 0, leaves: kept?.leaves ?? LEAVES, score: kept?.score ?? 0, taken: new Set(), back: garden.start, embers: garden.embers.map((e) => ({ ...e })), status: "playing" };
}

const overlaps = (r: Run, x: number, y: number, w: number, h: number) => r.x < x + w && r.x + PIP.w > x && r.y < y + h && r.y + PIP.h > y;

/** Moves everything on by one STEP (the run is changed in place) and says what happened. */
export function step(r: Run, keys: Keys): Happening[] {
  if (r.status !== "playing") return [];
  const out: Happening[] = [];
  const { rows, width } = r.garden;
  const tile = (x: number, y: number) => (x < 0 || x >= width ? "#" : (rows[y]?.[x] ?? "."));

  // Running: quick to start and to stop.
  const wanted = ((keys.right ? 1 : 0) - (keys.left ? 1 : 0)) * RUN;
  r.vx += Math.max(-PUSH * STEP, Math.min(PUSH * STEP, wanted - r.vx));
  if (wanted) r.facing = wanted > 0 ? 1 : -1;

  // Jumping: once from the ground, once more in the air; letting go early makes it lower.
  r.ledge = r.grounded ? FORGIVE : Math.max(0, r.ledge - STEP);
  r.asked = keys.jump && !r.jumpHeld ? FORGIVE : Math.max(0, r.asked - STEP);
  if (r.asked > 0 && (r.ledge > 0 || r.airJump)) {
    if (r.ledge > 0) r.vy = -JUMP;
    else {
      r.vy = -AIR_JUMP;
      r.airJump = false;
    }
    r.ledge = 0;
    r.asked = 0;
    out.push("jump");
  }
  if (!keys.jump && r.jumpHeld && r.vy < -5) r.vy = -5;
  r.jumpHeld = keys.jump;
  r.vy = Math.min(16, r.vy + GRAVITY * STEP);

  // Sideways, then up or down, stopping at soil.
  const top = () => Math.floor(r.y + 0.001);
  const bottom = () => Math.floor(r.y + PIP.h - 0.001);
  r.x += r.vx * STEP;
  for (let y = top(); y <= bottom(); y++) {
    if (r.vx > 0 && tile(Math.floor(r.x + PIP.w), y) === "#") {
      r.x = Math.floor(r.x + PIP.w) - PIP.w - 0.001;
      r.vx = 0;
    } else if (r.vx < 0 && tile(Math.floor(r.x), y) === "#") {
      r.x = Math.floor(r.x) + 1.001;
      r.vx = 0;
    }
  }
  const feet = r.y + PIP.h;
  r.y += r.vy * STEP;
  r.grounded = false;
  for (let x = Math.floor(r.x); x <= Math.floor(r.x + PIP.w); x++) {
    if (r.vy >= 0) {
      const under = Math.floor(r.y + PIP.h);
      const t = tile(x, under);
      // A plank holds only someone who was above it.
      if (t === "#" || (t === "=" && feet <= under + 0.001)) {
        r.y = under - PIP.h;
        r.vy = 0;
        r.grounded = true;
        r.airJump = true;
      }
    } else if (tile(x, Math.floor(r.y)) === "#") {
      r.y = Math.floor(r.y) + 1;
      r.vy = 0;
    }
  }

  // What Pip touches.
  let hurt = false;
  for (let y = Math.max(0, top()); y <= Math.min(ROWS - 1, bottom()); y++)
    for (let x = Math.floor(r.x); x <= Math.floor(r.x + PIP.w); x++) {
      const t = tile(x, y);
      const key = y * width + x;
      if (t === "o" && !r.taken.has(key)) {
        r.taken.add(key);
        r.score += 10;
        out.push("drop");
      } else if (t === "c" && !r.taken.has(key)) {
        r.taken.add(key);
        r.back = { x, y };
        out.push("lantern");
      } else if (t === "s" && r.vy >= 0 && overlaps(r, x + 0.1, y + 0.55, 0.8, 0.45)) {
        r.vy = -SPRING;
        r.airJump = true;
        r.grounded = false;
        // Holding or letting go of jump does not cut a spring short.
        r.jumpHeld = false;
        r.asked = 0;
        out.push("spring");
      } else if (t === "^" && overlaps(r, x + 0.2, y + 0.45, 0.6, 0.55)) hurt = true;
    }
  for (const e of r.embers) {
    const v = (e.hovers ? 2.2 : 1.8) * STEP * e.way;
    if (e.hovers) e.y += v;
    else e.x += v;
    const at = e.hovers ? e.y : e.x;
    if (at >= e.to) e.way = -1;
    else if (at <= e.from) e.way = 1;
    if (overlaps(r, e.x + 0.22, e.y + 0.3, 0.56, 0.6)) hurt = true;
  }

  r.safe = Math.max(0, r.safe - STEP);
  const fell = r.y > ROWS + 1;
  if (fell || (hurt && r.safe === 0)) {
    r.leaves -= 1;
    r.safe = SAFE;
    out.push("hurt");
    if (fell) Object.assign(r, stand(r.back), { vx: 0, vy: 0, grounded: false });
    else {
      r.vy = -8;
      r.airJump = true;
    }
    if (r.leaves <= 0) {
      r.status = "over";
      out.push("over");
      return out;
    }
  }
  if (overlaps(r, r.garden.goal.x, r.garden.goal.y - 1, 1.6, 2)) {
    r.status = "goal";
    r.score += 100 + r.leaves * 20;
    out.push("goal");
  }
  return out;
}
