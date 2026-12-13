import { z } from "zod";

/**
 * The General settings: things about the whole app rather than one page. The page you land on after signing in, your date of
 * birth, the two theme colours and light or dark mode, how dates and times are written, whether the Assistant starts on, which
 * pages the phone footer shows (in order) and your own logo. Kept in the same per-user settings document as everything else.
 */

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Choose a colour.");
const isoDate = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, "Choose a date.");

export const DATE_FORMATS = ["EEE, d MMM yyyy", "d MMM yyyy", "dd/MM/yyyy", "MM/dd/yyyy", "yyyy-MM-dd", "EEEE, d MMMM yyyy"] as const;
export type DateFormat = (typeof DATE_FORMATS)[number];
export const TIME_FORMATS = ["12", "24"] as const;
export type TimeFormat = (typeof TIME_FORMATS)[number];
export const THEME_MODES = ["light", "dark"] as const;
export type ThemeMode = (typeof THEME_MODES)[number];

export const DEFAULT_PRIMARY = "#7c3aed";
export const DEFAULT_SURFACE = "#ffffff";

/** A logo is kept small: a square picture resized in the browser, stored as a data URL (at most about 150 KB). */
export const MAX_LOGO_LENGTH = 200_000;
const logo = z
  .string()
  .max(MAX_LOGO_LENGTH, "Choose a smaller picture.")
  .refine((v) => v === "" || /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v), "Choose a PNG, JPG or WebP picture.");

export const generalSchema = z.object({
  /** The page opened after signing in (and when the app's address is opened without a page). */
  landingPage: z.string().regex(/^\/[a-z0-9/-]*$/).max(200).default("/quick-pay"),
  dob: isoDate.or(z.literal("")).default(""),
  theme: z
    .object({
      /** Takes the place of violet: buttons, highlights, the selected menu item. */
      primary: hex.default(DEFAULT_PRIMARY),
      /** Takes the place of white: the page, cards and pop-ups (light mode only). */
      surface: hex.default(DEFAULT_SURFACE),
      mode: z.enum(THEME_MODES).default("light"),
    })
    .default({ primary: DEFAULT_PRIMARY, surface: DEFAULT_SURFACE, mode: "light" }),
  dateFormat: z.enum(DATE_FORMATS).default("EEE, d MMM yyyy"),
  timeFormat: z.enum(TIME_FORMATS).default("12"),
  showSeconds: z.boolean().default(true),
  /** Whether the Assistant button is shown when the app opens on a device that has not chosen yet. */
  assistantDefault: z.boolean().default(false),
  /** The pages in the phone footer, in order (their addresses). Empty means the built-in choice. */
  footerPages: z.array(z.string().regex(/^\/[a-z0-9/-]*$/).max(200)).max(40).default([]),
  /** Your own logo, replacing the "R" badge. Empty keeps the built-in one. */
  logo: logo.default(""),
});
export type GeneralSettings = z.infer<typeof generalSchema>;

// ───────────────────────── Dates and times ─────────────────────────

const pad = (n: number) => String(n).padStart(2, "0");
const DAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAYS_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** The parts of an instant as the clock on the wall in India shows it. */
export function istParts(at: Date) {
  const ist = new Date(at.getTime() + 330 * 60_000);
  return { y: ist.getUTCFullYear(), m: ist.getUTCMonth(), d: ist.getUTCDate(), wd: ist.getUTCDay(), h: ist.getUTCHours(), min: ist.getUTCMinutes(), s: ist.getUTCSeconds() };
}

/** A date written the chosen way, e.g. "Sun, 13 Dec 2026" or "13/12/2026". */
export function formatDateWith(at: Date, format: DateFormat): string {
  const p = istParts(at);
  switch (format) {
    case "EEE, d MMM yyyy":
      return `${DAYS_SHORT[p.wd]}, ${p.d} ${MONTHS_SHORT[p.m]} ${p.y}`;
    case "d MMM yyyy":
      return `${p.d} ${MONTHS_SHORT[p.m]} ${p.y}`;
    case "dd/MM/yyyy":
      return `${pad(p.d)}/${pad(p.m + 1)}/${p.y}`;
    case "MM/dd/yyyy":
      return `${pad(p.m + 1)}/${pad(p.d)}/${p.y}`;
    case "yyyy-MM-dd":
      return `${p.y}-${pad(p.m + 1)}-${pad(p.d)}`;
    case "EEEE, d MMMM yyyy":
      return `${DAYS_LONG[p.wd]}, ${p.d} ${MONTHS_LONG[p.m]} ${p.y}`;
  }
}

/** A time written the chosen way, e.g. "10:15:32 PM" or "22:15". */
export function formatTimeWith(at: Date, format: TimeFormat, seconds: boolean): string {
  const p = istParts(at);
  const tail = seconds ? `:${pad(p.s)}` : "";
  if (format === "24") return `${pad(p.h)}:${pad(p.min)}${tail}`;
  const h12 = p.h % 12 === 0 ? 12 : p.h % 12;
  return `${pad(h12)}:${pad(p.min)}${tail} ${p.h < 12 ? "AM" : "PM"}`;
}

export const DATE_FORMAT_LABEL: Record<DateFormat, string> = Object.fromEntries(
  DATE_FORMATS.map((f) => [f, formatDateWith(new Date(Date.UTC(2026, 11, 13, 4, 45, 32)), f)]),
) as Record<DateFormat, string>;

// ───────────────────────── Theme colours ─────────────────────────

function rgbOf(color: string): [number, number, number] {
  const n = Number.parseInt(color.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Relative luminance (0 black … 1 white), to choose dark or light text on a colour. */
export function luminance(color: string): number {
  const [r, g, b] = rgbOf(color).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const mix = (a: string, b: string, aPercent: number) => `color-mix(in oklab, ${a} ${aPercent}%, ${b})`;

/**
 * The CSS that recolours the app from the two chosen colours. Every surface, border and soft fill is mixed from them, so the
 * whole app (and the violet shades used here and there) follows. With the built-in colours nothing is written, so the app looks
 * exactly as designed.
 */
export function themeCss(theme: GeneralSettings["theme"]): string {
  const primary = theme.primary.toLowerCase();
  const surface = theme.surface.toLowerCase();
  if (primary === DEFAULT_PRIMARY && surface === DEFAULT_SURFACE) return "";
  const onPrimary = luminance(primary) > 0.45 ? "#111111" : "#ffffff";
  const darkSurface = luminance(surface) < 0.3;
  const ink = darkSurface ? mix(primary, "#ffffff", 8) : mix(primary, "#111111", 22);
  const soft = (p: number) => mix(primary, surface, p);
  const light = [
    `--background:${surface}`,
    `--card:${surface}`,
    `--popover:${surface}`,
    `--foreground:${ink}`,
    `--card-foreground:${ink}`,
    `--popover-foreground:${ink}`,
    `--primary:${primary}`,
    `--primary-foreground:${onPrimary}`,
    `--secondary:${soft(7)}`,
    `--secondary-foreground:${ink}`,
    `--muted:${soft(6)}`,
    `--muted-foreground:${mix(ink, surface, 62)}`,
    `--accent:${soft(10)}`,
    `--accent-foreground:${ink}`,
    `--header:${soft(12)}`,
    `--border:${soft(16)}`,
    `--input:${soft(20)}`,
    `--ring:${mix(primary, surface, 75)}`,
    `--sidebar:${soft(5)}`,
    `--sidebar-foreground:${ink}`,
    `--sidebar-primary:${primary}`,
    `--sidebar-primary-foreground:${onPrimary}`,
    `--sidebar-accent:${soft(12)}`,
    `--sidebar-accent-foreground:${ink}`,
    `--sidebar-border:${soft(16)}`,
    `--sidebar-ring:${mix(primary, surface, 75)}`,
  ];
  const dark = [`--primary:${mix(primary, "#ffffff", 80)}`, `--primary-foreground:${onPrimary}`, `--sidebar-primary:${mix(primary, "#ffffff", 80)}`, `--ring:${mix(primary, "#000000", 70)}`, `--header:${mix(primary, "#111111", 18)}`];
  return `:root:not(.dark){${light.join(";")}}.dark{${dark.join(";")}}:root,.dark{--brand:${primary}}`;
}
