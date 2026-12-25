import { PIP, ROWS, type Run } from "./sprout";

/** Draws Garden Run. Everything is drawn from simple shapes; there are no picture files. */

/** The sky (top, bottom), the far hills, the near hedges, the soil and its grass, for each garden. */
const LOOK = [
  { sky: ["#ffd9a8", "#fff4dc"], hills: "#f2b98a", hedge: "#c9a35c", soil: "#7a4a32", grass: "#6fae3f" },
  { sky: ["#8fd3f0", "#e8f8ee"], hills: "#9fd0a4", hedge: "#5fa777", soil: "#6b4a2f", grass: "#4f9e3a" },
  { sky: ["#7d93b5", "#c8d6e0"], hills: "#8aa3b3", hedge: "#5b7f86", soil: "#4d4a55", grass: "#4c8f7a" },
  { sky: ["#e98a6b", "#f9d29d"], hills: "#b9698a", hedge: "#7f4a78", soil: "#5a3a4a", grass: "#a58b3c" },
  { sky: ["#141b3d", "#3d3b74"], hills: "#2b2f62", hedge: "#1f2450", soil: "#4b5185", grass: "#58b39c" },
] as const;

const TAU = Math.PI * 2;

export interface View {
  /** How many tiles fit across. */
  cols: number;
  /** Pixels in a tile. */
  tile: number;
  /** The left edge, in tiles. */
  camera: number;
  /** Seconds since the garden began, for swaying and glowing. */
  time: number;
}

/** Where the left edge should be: Pip a third of the way across, never past the ends of the garden. */
export const cameraFor = (r: Run, cols: number) => Math.max(0, Math.min(r.garden.width - cols, r.x - cols * 0.36));

export function draw(c: CanvasRenderingContext2D, r: Run, { cols, tile: u, camera, time }: View) {
  const look = LOOK[r.level % LOOK.length]!;
  const w = cols * u;
  const h = ROWS * u;
  const sky = c.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, look.sky[0]);
  sky.addColorStop(1, look.sky[1]);
  c.fillStyle = sky;
  c.fillRect(0, 0, w, h);
  if (r.level === 4) {
    c.fillStyle = "#ffffffaa";
    for (let i = 0; i < 26; i++) c.fillRect(((i * 97 + 13) % 100) * 0.01 * w, ((i * 53) % 60) * 0.01 * h, u * 0.05, u * 0.05);
  }
  ridge(c, w, h, camera * 0.2 * u, u * 5.4, u * 1.3, u * 6, look.hills);
  ridge(c, w, h, camera * 0.45 * u, u * 6.9, u * 0.5, u * 1.7, look.hedge);

  c.save();
  c.translate(-camera * u, 0);
  const { rows, width } = r.garden;
  const from = Math.max(0, Math.floor(camera) - 1);
  const to = Math.min(width - 1, Math.ceil(camera + cols) + 1);
  for (let y = 0; y < ROWS; y++)
    for (let x = from; x <= to; x++) {
      const t = rows[y]![x]!;
      const px = x * u;
      const py = y * u;
      if (t === "#") soil(c, px, py, u, look.soil, look.grass, rows[y - 1]?.[x] !== "#", x * 7 + y * 13);
      else if (t === "=") plank(c, px, py, u);
      else if (t === "^") brambles(c, px, py, u);
      else if (t === "s") springLeaf(c, px, py, u, time);
      else if (t === "o" && !r.taken.has(y * width + x)) dewdrop(c, px, py + Math.sin(time * 3 + x) * u * 0.06, u);
      else if (t === "c") lantern(c, px, py, u, r.taken.has(y * width + x), time);
      else if (t === "G") glasshouse(c, px, py, u);
    }
  for (const e of r.embers) if (e.x > from - 1 && e.x < to + 1) ember(c, e.x * u, e.y * u, u, time + e.from);
  // Pip flickers while safe after being hurt.
  if (r.safe === 0 || Math.floor(time * 12) % 2 === 0) pip(c, r, u, time);
  c.restore();
}

function ridge(c: CanvasRenderingContext2D, w: number, h: number, shift: number, base: number, high: number, wide: number, color: string) {
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(0, h);
  for (let x = 0; x <= w + 8; x += 8) c.lineTo(x, base - Math.abs(Math.sin((x + shift) / wide)) * high - Math.sin((x + shift) / (wide * 2.3)) * high * 0.4);
  c.lineTo(w, h);
  c.fill();
}

function soil(c: CanvasRenderingContext2D, x: number, y: number, u: number, color: string, grass: string, top: boolean, seed: number) {
  c.fillStyle = color;
  // One pixel over the edge, so no line shows between two tiles.
  c.fillRect(x, y, u + 1, u + 1);
  c.fillStyle = "#ffffff1f";
  c.beginPath();
  c.ellipse(x + ((seed * 31) % 70) * 0.01 * u + u * 0.15, y + ((seed * 17) % 45) * 0.01 * u + u * 0.45, u * 0.1, u * 0.06, 0, 0, TAU);
  c.fill();
  if (!top) return;
  c.fillStyle = grass;
  c.fillRect(x, y, u + 1, u * 0.2);
  for (let i = 0; i < 4; i++) {
    c.beginPath();
    c.moveTo(x + (i * u) / 4, y + u * 0.05);
    c.lineTo(x + (i + 0.5) * (u / 4), y - u * (0.08 + ((seed + i * 5) % 3) * 0.04));
    c.lineTo(x + ((i + 1) * u) / 4, y + u * 0.05);
    c.fill();
  }
}

function plank(c: CanvasRenderingContext2D, x: number, y: number, u: number) {
  c.fillStyle = "#a9743f";
  c.fillRect(x, y, u + 1, u * 0.24);
  c.fillStyle = "#7d5128";
  c.fillRect(x, y + u * 0.18, u + 1, u * 0.08);
  c.fillRect(x + u * 0.47, y, u * 0.05, u * 0.24);
}

function brambles(c: CanvasRenderingContext2D, x: number, y: number, u: number) {
  c.strokeStyle = "#5b2a4e";
  c.lineWidth = u * 0.1;
  c.lineCap = "round";
  c.beginPath();
  c.arc(x + u * 0.3, y + u, u * 0.28, Math.PI, TAU);
  c.moveTo(x + u * 0.42, y + u);
  c.arc(x + u * 0.68, y + u, u * 0.4, Math.PI, TAU);
  c.stroke();
  c.fillStyle = "#c23b5e";
  for (const [dx, dy] of [[0.12, 0.72], [0.34, 0.62], [0.5, 0.68], [0.72, 0.5], [0.94, 0.64]] as const) {
    c.beginPath();
    c.moveTo(x + (dx - 0.07) * u, y + (dy + 0.1) * u);
    c.lineTo(x + dx * u, y + (dy - 0.12) * u);
    c.lineTo(x + (dx + 0.07) * u, y + (dy + 0.1) * u);
    c.fill();
  }
}

function springLeaf(c: CanvasRenderingContext2D, x: number, y: number, u: number, time: number) {
  const lift = Math.sin(time * 4) * u * 0.03;
  c.strokeStyle = "#e9ffb0";
  c.lineWidth = u * 0.1;
  c.beginPath();
  c.moveTo(x + u * 0.5, y + u);
  c.quadraticCurveTo(x + u * 0.38, y + u * 0.8, x + u * 0.5, y + u * 0.64 - lift);
  c.stroke();
  c.fillStyle = "#d3f26b";
  c.beginPath();
  c.moveTo(x - u * 0.08, y + u * 0.5 - lift);
  c.quadraticCurveTo(x + u * 0.5, y + u * 0.95 - lift, x + u * 1.08, y + u * 0.5 - lift);
  c.quadraticCurveTo(x + u * 0.5, y + u * 0.62 - lift, x - u * 0.08, y + u * 0.5 - lift);
  c.fill();
}

function dewdrop(c: CanvasRenderingContext2D, x: number, y: number, u: number) {
  c.fillStyle = "#35a7e8";
  c.strokeStyle = "#ffffff";
  c.lineWidth = u * 0.05;
  c.beginPath();
  c.moveTo(x + u * 0.5, y + u * 0.2);
  c.bezierCurveTo(x + u * 0.62, y + u * 0.42, x + u * 0.74, y + u * 0.5, x + u * 0.74, y + u * 0.62);
  c.arc(x + u * 0.5, y + u * 0.62, u * 0.24, 0, Math.PI);
  c.bezierCurveTo(x + u * 0.26, y + u * 0.5, x + u * 0.38, y + u * 0.42, x + u * 0.5, y + u * 0.2);
  c.fill();
  c.stroke();
  c.fillStyle = "#ffffffcc";
  c.beginPath();
  c.arc(x + u * 0.42, y + u * 0.62, u * 0.06, 0, TAU);
  c.fill();
}

function lantern(c: CanvasRenderingContext2D, x: number, y: number, u: number, lit: boolean, time: number) {
  c.strokeStyle = "#4a3a35";
  c.lineWidth = u * 0.08;
  c.beginPath();
  c.moveTo(x + u * 0.5, y + u);
  c.lineTo(x + u * 0.5, y - u * 0.35);
  c.lineTo(x + u * 0.8, y - u * 0.35);
  c.lineTo(x + u * 0.8, y - u * 0.2);
  c.stroke();
  if (lit) {
    c.fillStyle = `rgba(255, 214, 102, ${0.28 + Math.sin(time * 5) * 0.06})`;
    c.beginPath();
    c.arc(x + u * 0.8, y + u * 0.05, u * 0.6, 0, TAU);
    c.fill();
  }
  c.fillStyle = lit ? "#ffd666" : "#8d8791";
  c.fillRect(x + u * 0.65, y - u * 0.2, u * 0.3, u * 0.42);
  c.fillStyle = "#4a3a35";
  c.fillRect(x + u * 0.62, y - u * 0.24, u * 0.36, u * 0.08);
  c.fillRect(x + u * 0.62, y + u * 0.2, u * 0.36, u * 0.07);
}

function glasshouse(c: CanvasRenderingContext2D, x: number, y: number, u: number) {
  const left = x - u * 0.7;
  const floor = y + u;
  const wide = u * 2.8;
  c.fillStyle = "#fff3bf";
  c.strokeStyle = "#ffffff";
  c.lineWidth = u * 0.1;
  c.beginPath();
  c.moveTo(left, floor);
  c.lineTo(left, floor - u * 1.5);
  c.quadraticCurveTo(left + wide / 2, floor - u * 3.6, left + wide, floor - u * 1.5);
  c.lineTo(left + wide, floor);
  c.closePath();
  c.fill();
  c.stroke();
  c.lineWidth = u * 0.06;
  c.beginPath();
  for (const at of [0.25, 0.5, 0.75]) {
    c.moveTo(left + wide * at, floor);
    c.lineTo(left + wide * at, floor - u * (at === 0.5 ? 2.55 : 2.2));
  }
  c.moveTo(left, floor - u * 1.5);
  c.lineTo(left + wide, floor - u * 1.5);
  c.stroke();
  c.fillStyle = "#4f9e3a";
  for (const at of [0.14, 0.37, 0.63, 0.86]) {
    c.beginPath();
    c.ellipse(left + wide * at, floor - u * 0.3, u * 0.2, u * 0.34, 0, 0, TAU);
    c.fill();
  }
}

function ember(c: CanvasRenderingContext2D, x: number, y: number, u: number, time: number) {
  const flick = Math.sin(time * 11) * u * 0.06;
  c.fillStyle = "#ff7a2f55";
  c.beginPath();
  c.arc(x + u * 0.5, y + u * 0.6, u * 0.5, 0, TAU);
  c.fill();
  c.fillStyle = "#ee4b2b";
  c.beginPath();
  c.moveTo(x + u * 0.5 + flick, y + u * 0.08);
  c.quadraticCurveTo(x + u * 0.86, y + u * 0.5, x + u * 0.8, y + u * 0.72);
  c.arc(x + u * 0.5, y + u * 0.68, u * 0.3, 0, Math.PI);
  c.quadraticCurveTo(x + u * 0.18, y + u * 0.45, x + u * 0.5 + flick, y + u * 0.08);
  c.fill();
  c.fillStyle = "#ffd166";
  c.beginPath();
  c.ellipse(x + u * 0.5, y + u * 0.76, u * 0.17, u * 0.19, 0, 0, TAU);
  c.fill();
  c.fillStyle = "#3b1420";
  c.fillRect(x + u * 0.36, y + u * 0.56, u * 0.08, u * 0.13);
  c.fillRect(x + u * 0.56, y + u * 0.56, u * 0.08, u * 0.13);
}

/** Pip: a round seed with two leaves on top that trail behind, and small boots. */
function pip(c: CanvasRenderingContext2D, r: Run, u: number, time: number) {
  const running = r.grounded && Math.abs(r.vx) > 0.5;
  c.save();
  c.translate((r.x + PIP.w / 2) * u, (r.y + PIP.h) * u);
  c.scale(r.facing, 1);
  const stretch = Math.max(-0.12, Math.min(0.14, -r.vy * 0.012));
  const bob = running ? Math.abs(Math.sin(time * 16)) * u * 0.04 : 0;
  c.fillStyle = "#5a3826";
  const stride = running ? Math.sin(time * 16) * u * 0.14 : 0;
  c.beginPath();
  c.ellipse(-u * 0.14 + stride, -u * 0.06, u * 0.13, u * 0.08, 0, 0, TAU);
  c.ellipse(u * 0.14 - stride, -u * 0.06, u * 0.13, u * 0.08, 0, 0, TAU);
  c.fill();
  c.translate(0, -bob);
  c.scale(1 - stretch, 1 + stretch);
  c.fillStyle = "#f4d58d";
  c.strokeStyle = "#8a5a2b";
  c.lineWidth = u * 0.05;
  c.beginPath();
  c.ellipse(0, -u * 0.38, u * 0.33, u * 0.32, 0, 0, TAU);
  c.fill();
  c.stroke();
  // Leaves: they tip back with speed.
  const lean = -Math.min(0.7, Math.abs(r.vx) * 0.09) + Math.sin(time * 6) * 0.06;
  c.fillStyle = "#3fa34d";
  c.strokeStyle = "#1f6b34";
  c.lineWidth = u * 0.035;
  for (const turn of [-0.75, 0.55]) {
    c.save();
    c.translate(0, -u * 0.68);
    c.rotate(turn + lean);
    c.beginPath();
    c.moveTo(0, 0);
    c.quadraticCurveTo(-u * 0.17, -u * 0.22, 0, -u * 0.44);
    c.quadraticCurveTo(u * 0.17, -u * 0.22, 0, 0);
    c.fill();
    c.stroke();
    c.restore();
  }
  c.fillStyle = "#3a2417";
  c.beginPath();
  c.ellipse(u * 0.06, -u * 0.42, u * 0.04, u * 0.065, 0, 0, TAU);
  c.ellipse(u * 0.21, -u * 0.42, u * 0.04, u * 0.065, 0, 0, TAU);
  c.fill();
  c.fillStyle = "#ef9a8a";
  c.beginPath();
  c.arc(-u * 0.02, -u * 0.3, u * 0.05, 0, TAU);
  c.fill();
  c.restore();
}
