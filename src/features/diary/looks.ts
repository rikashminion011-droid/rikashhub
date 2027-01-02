import type { CSSProperties } from "react";
import { COVERS, PAPERS, type HubData } from "@/features/hub/model";

/** How a diary looks: its cover (tinted with the diary's colour) and its pages. */
export type DiaryLook = HubData<"diary">;
export const PLAIN_LOOK: DiaryLook = { cover: "leather", paper: "ruled" };
export const COVER_LABEL: Record<(typeof COVERS)[number], string> = { leather: "Leather", linen: "Linen", marble: "Marble", botanical: "Botanical", midnight: "Midnight" };
export const PAPER_LABEL: Record<(typeof PAPERS)[number], string> = { ruled: "Ruled", plain: "Plain", dotted: "Dotted", grid: "Grid", aged: "Old paper" };

const svg = (body: string, w: number, h = w) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}'>${body}</svg>`)}")`;
const GRAIN = svg("<filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3'/><feColorMatrix values='0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .55 -.12'/></filter><rect width='160' height='160' filter='url(#n)' opacity='.55'/>", 160);
const VEINS = svg("<filter id='m'><feTurbulence type='turbulence' baseFrequency='.012 .02' numOctaves='5' seed='4'/><feColorMatrix values='0 0 0 0 .25  0 0 0 0 .25  0 0 0 0 .3  0 0 0 -5 1.25'/></filter><rect width='300' height='400' filter='url(#m)' opacity='.5'/>", 300, 400);
const LEAVES = svg("<g fill='none' stroke='#fff' stroke-opacity='.42' stroke-width='1.3' stroke-linecap='round'><path d='M20 190C40 140 44 90 34 30'/><path d='M36 130c20-4 30-16 32-34-20 2-30 14-32 34zM38 90c-18-4-28-16-28-32 18 2 28 14 28 32zM37 62c14-4 22-14 22-28-14 2-22 12-22 28z' fill='#fff' fill-opacity='.14'/><path d='M130 200c-14-40-12-76 4-112'/><path d='M124 158c-20-2-30-12-34-28 20 0 32 10 34 28zM126 126c18-2 28-12 30-28-18 0-28 10-30 28z' fill='#fff' fill-opacity='.14'/></g>", 170, 210);
const STARS = svg("<g fill='#f5e6b8'><circle cx='24' cy='30' r='1.1'/><circle cx='90' cy='18' r='.8'/><circle cx='140' cy='64' r='1.3'/><circle cx='60' cy='84' r='.7'/><circle cx='112' cy='120' r='.9'/><circle cx='30' cy='140' r='1.2'/><circle cx='150' cy='150' r='.7'/><circle cx='78' cy='156' r='1'/></g>", 170);

export interface CoverStyle {
  cover: CSSProperties;
  spine: string;
  /** The name's colour. */
  ink: string;
  /** The line pressed around the edge. */
  edge: string;
}
/** Colours are mixed towards brown or grey, so even a bright one looks like cloth or leather. */
export function coverStyle(cover: DiaryLook["cover"], color: string): CoverStyle {
  const calm = (into: string, much: number) => `color-mix(in oklab, ${color} ${100 - much}%, ${into})`;
  if (cover === "linen")
    return {
      cover: { backgroundColor: calm("#b9ab95", 52), backgroundImage: "repeating-linear-gradient(0deg, rgb(255 255 255 / .10) 0 1px, transparent 1px 3px), repeating-linear-gradient(90deg, rgb(0 0 0 / .09) 0 1px, transparent 1px 3px), linear-gradient(120deg, rgb(255 255 255 / .16), transparent 45%, rgb(0 0 0 / .14))" },
      spine: calm("#4a4033", 65),
      ink: "#fffaf0",
      edge: "rgb(255 250 240 / .35)",
    };
  if (cover === "marble") return { cover: { backgroundColor: "#eeebe6", backgroundImage: `${VEINS}, linear-gradient(130deg, #faf8f5, #e2ded7)` }, spine: calm("#3b3630", 40), ink: "#2f2a25", edge: "rgb(176 141 87 / .7)" };
  if (cover === "botanical") return { cover: { backgroundColor: calm("#33463a", 62), backgroundImage: `${LEAVES}, linear-gradient(150deg, rgb(255 255 255 / .10), transparent 50%, rgb(0 0 0 / .22))` }, spine: calm("#1d2a22", 72), ink: "#f4f1e4", edge: "rgb(244 241 228 / .35)" };
  if (cover === "midnight") return { cover: { backgroundColor: calm("#101629", 80), backgroundImage: `${STARS}, radial-gradient(circle at 75% 18%, rgb(245 230 184 / .30) 0 7%, transparent 8%), linear-gradient(180deg, transparent, rgb(0 0 0 / .35))` }, spine: "#0a0e1c", ink: "#f5e6b8", edge: "rgb(245 230 184 / .45)" };
  return { cover: { backgroundColor: calm("#3b2a1f", 55), backgroundImage: `${GRAIN}, radial-gradient(ellipse at 35% 20%, rgb(255 255 255 / .18), transparent 55%), linear-gradient(140deg, transparent 50%, rgb(0 0 0 / .28))` }, spine: calm("#1d130d", 72), ink: "#ecd9a8", edge: "rgb(236 217 168 / .45)" };
}

export const LINE = 32;
/** The paper of a page; its lines use the colours of the light or dark theme (--diary-line, --diary-margin). */
export function paperStyle(paper: DiaryLook["paper"]): CSSProperties {
  const rules = `repeating-linear-gradient(to bottom, transparent 0, transparent ${LINE - 1}px, var(--diary-line) ${LINE - 1}px, var(--diary-line) ${LINE}px)`;
  const margin = "linear-gradient(to right, transparent 2.25rem, var(--diary-margin) 2.25rem, var(--diary-margin) calc(2.25rem + 1px), transparent calc(2.25rem + 1px))";
  const base: CSSProperties = { lineHeight: `${LINE}px`, backgroundAttachment: "local", paddingTop: 0 };
  if (paper === "plain") return base;
  if (paper === "dotted") return { ...base, backgroundImage: "radial-gradient(circle, var(--diary-line) 1.2px, transparent 1.6px)", backgroundSize: "16px 16px" };
  if (paper === "grid") return { ...base, backgroundImage: "linear-gradient(var(--diary-line) 1px, transparent 1px), linear-gradient(90deg, var(--diary-line) 1px, transparent 1px)", backgroundSize: "16px 16px" };
  return { ...base, backgroundImage: paper === "aged" ? rules : `${margin}, ${rules}` };
}
/** The sheet itself, under its lines. */
export const sheetStyle = (paper: DiaryLook["paper"]): CSSProperties => (paper === "aged" ? { backgroundImage: `radial-gradient(ellipse at center, transparent 55%, rgb(146 98 42 / .20)), ${GRAIN}`, backgroundColor: "color-mix(in oklab, #ead7ae 78%, var(--card))" } : {});
