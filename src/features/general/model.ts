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

/** Night and day mode by the clock (India time): night runs from `nightFrom` to `dayFrom`, day from `dayFrom` to `nightFrom`. */
export const DEFAULT_THEME_TIMER = { on: false, nightFrom: "19:00", dayFrom: "06:00" };
const clockTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose a time.");

export const DEFAULT_PRIMARY = "#7c3aed";
export const DEFAULT_SURFACE = "#ffffff";

export const FOOTER_PER_PAGE = [3, 4, 5, 6] as const;

/** The footer's pages, so many at a time, each group swiped to in turn. The last may hold fewer. */
export const footerGroups = <T>(items: readonly T[], perPage: number): T[][] => Array.from({ length: Math.ceil(items.length / perPage) }, (_, i) => items.slice(i * perPage, (i + 1) * perPage));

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
      /** When `mode` was last picked with the moon button (milliseconds). With the timer on, that pick holds until the next switch. */
      modeAt: z.number().int().min(0).default(0),
      timer: z
        .object({
          on: z.boolean().default(DEFAULT_THEME_TIMER.on),
          nightFrom: clockTime.default(DEFAULT_THEME_TIMER.nightFrom),
          dayFrom: clockTime.default(DEFAULT_THEME_TIMER.dayFrom),
        })
        .refine((t) => !t.on || t.nightFrom !== t.dayFrom, "Night mode and day mode cannot start at the same time.")
        .default(DEFAULT_THEME_TIMER),
    })
    .default({ primary: DEFAULT_PRIMARY, surface: DEFAULT_SURFACE, mode: "light", modeAt: 0, timer: DEFAULT_THEME_TIMER }),
  dateFormat: z.enum(DATE_FORMATS).default("EEE, d MMM yyyy"),
  timeFormat: z.enum(TIME_FORMATS).default("12"),
  showSeconds: z.boolean().default(true),
  /** Whether the Assistant button is shown when the app opens on a device that has not chosen yet. */
  assistantDefault: z.boolean().default(false),
  /** The pages in the phone footer, in order (their addresses). Empty means the built-in choice. */
  footerPages: z.array(z.string().regex(/^\/[a-z0-9/-]*$/).max(200)).max(40).default([]),
  /** How many of them show at a time; the rest are a swipe away. */
  footerPerPage: z.number().int().min(FOOTER_PER_PAGE[0]).max(FOOTER_PER_PAGE.at(-1)!).default(5),
  /** Your own logo, replacing the "R" badge. Empty keeps the built-in one. */
  logo: logo.default(""),
});
export type GeneralSettings = z.infer<typeof generalSchema>;

// ───────────────────────── Night and day mode by the clock ─────────────────────────

/** What decides light or night mode. */
export type ThemeChoice = Pick<GeneralSettings["theme"], "mode" | "modeAt" | "timer">;

const DAY_MS = 86_400_000;
const clockMs = (time: string) => (Number(time.slice(0, 2)) * 60 + Number(time.slice(3))) * 60_000;
/** How long ago the clock in India last showed this time (0 when it shows it now). */
const sinceClock = (time: string, at: number) => (((at + 330 * 60_000 - clockMs(time)) % DAY_MS) + DAY_MS) % DAY_MS;

/** The mode the app is in at this moment. A pick with the moon button wins until the timer's next switch. */
export function modeNow({ mode, modeAt, timer }: ThemeChoice, at: Date): ThemeMode {
  if (!timer.on) return mode;
  const now = at.getTime();
  const night = sinceClock(timer.nightFrom, now);
  const day = sinceClock(timer.dayFrom, now);
  if (modeAt >= now - Math.min(night, day)) return mode;
  return night < day ? "dark" : "light";
}

/** The timer as kept in a cookie, so the first paint is already in the right mode. Empty when the timer is off. */
export const timerCookieValue = ({ modeAt, timer }: ThemeChoice) => (timer.on ? `${timer.nightFrom}_${timer.dayFrom}_${modeAt}` : "");

/** What the two cookies say. Anything unreadable counts as light mode, or no timer. */
export function choiceFromCookies(mode: string | undefined, timer: string | undefined): ThemeChoice {
  const parts = /^((?:[01]\d|2[0-3]):[0-5]\d)_((?:[01]\d|2[0-3]):[0-5]\d)_(\d{1,15})$/.exec(timer ?? "");
  return {
    mode: mode === "dark" ? "dark" : "light",
    modeAt: parts ? Number(parts[3]) : 0,
    timer: parts ? { on: true, nightFrom: parts[1]!, dayFrom: parts[2]! } : DEFAULT_THEME_TIMER,
  };
}

/** A time of day such as "19:00", written the chosen way ("07:00 PM"). */
export const formatClock = (time: string, format: TimeFormat) => formatTimeWith(new Date(clockMs(time) - 330 * 60_000), format, false);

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

/** How far apart two colours are for the eye: 1 (the same) to 21 (black on white). 4.5 is the least for comfortable reading. */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** `a` with the given percentage kept, the rest `b`. */
function mix(a: string, b: string, aPercent: number): string {
  const [x, y] = [rgbOf(a), rgbOf(b)];
  return `#${x.map((v, i) => Math.round((v * aPercent + y[i]! * (100 - aPercent)) / 100).toString(16).padStart(2, "0")).join("")}`;
}

/** The colour moved towards `end`, only as far as it needs to stand out from every one of the backgrounds. */
function clear(color: string, end: string, backgrounds: string[], least: number): string {
  for (let keep = 100; keep > 0; keep -= 4) {
    const c = mix(color, end, keep);
    if (backgrounds.every((b) => contrast(c, b) >= least)) return c;
  }
  return end;
}

/** The chosen colour made light enough to read on the night page. Words on it are always dark. Even black comes out clear. */
export function nightPrimary(color: string): string {
  for (let keep = 100; keep > 0; keep -= 5) {
    const c = mix(color, "#ffffff", keep);
    if (luminance(c) >= 0.32) return c;
  }
  return "#ffffff";
}

/** The reds, greens and other fixed colours used for amounts and notices, which must stay readable on any background. */
const FIXED_INKS = {
  "red-600": "#e7000b",
  "red-700": "#c10007",
  "red-400": "#ff6467",
  "green-600": "#00a63e",
  "green-700": "#008236",
  "green-400": "#05df72",
  "emerald-600": "#009966",
  "emerald-700": "#007a55",
  "emerald-400": "#00d492",
  "amber-600": "#e17100",
  "amber-700": "#bb4d00",
  "amber-400": "#ffb900",
} as const;

/**
 * Every colour of the app worked out from the two chosen ones. Whatever is chosen, words keep a clear difference from what is
 * behind them: dark words on a light background, light words on a dark one, and pale colours deepened only where they are used
 * for words.
 */
export function themeColors(theme: Pick<GeneralSettings["theme"], "primary" | "surface">) {
  const chosen = theme.primary.toLowerCase();
  const surface = theme.surface.toLowerCase();
  const darkSurface = contrast(surface, "#ffffff") > contrast(surface, "#000000");
  const end = darkSurface ? "#ffffff" : "#000000";
  const ink = clear(darkSurface ? mix(chosen, "#ffffff", 8) : mix(chosen, "#111111", 22), end, [surface], 10);
  // Soft fills are the main colour thinned over the background; thinned further where words on them would fade.
  const soft = (percent: number) => {
    for (let p = percent; p > 0; p--) {
      const fill = mix(chosen, surface, p);
      if (contrast(ink, fill) >= Math.min(7, contrast(ink, surface) * 0.9)) return fill;
    }
    return surface;
  };
  // A main colour almost the same as the background would make buttons vanish.
  const primary = clear(chosen, end, [surface], 1.5);
  const onPrimary = contrast(primary, "#ffffff") >= 4.5 || contrast(primary, "#ffffff") > contrast(primary, "#111111") ? "#ffffff" : "#111111";
  const header = soft(12);
  const accent = soft(10);
  const muted = soft(6);
  const behind = [surface, muted, accent, header];
  return {
    darkSurface,
    surface,
    ink,
    soft,
    primary,
    onPrimary,
    header,
    accent,
    muted,
    primaryInk: clear(chosen, end, behind, 4.5),
    mutedInk: clear(mix(ink, surface, 62), ink, behind, 5.5),
    border: clear(soft(16), ink, [surface], 1.35),
    input: clear(soft(20), ink, [surface], 1.6),
    fixed: Object.fromEntries(Object.entries(FIXED_INKS).map(([name, color]) => [name, clear(color, end, [surface, muted], name.endsWith("400") || surface !== DEFAULT_SURFACE ? 4.5 : 3)])),
    destructive: clear(darkSurface ? "#ff6467" : "#e7000b", end, [surface, muted], 4.5),
  };
}

/** Whether the chosen background is dark enough for light words (the app's night-time shades of red, green… are then used). */
export const hasDarkSurface = (theme: Pick<GeneralSettings["theme"], "surface" | "primary">) => themeColors(theme).darkSurface;

/**
 * The CSS that recolours the app from the two chosen colours, so the whole app (and the violet shades used here and there)
 * follows. With the built-in colours nothing is written, so the app looks exactly as designed.
 */
export function themeCss(theme: Pick<GeneralSettings["theme"], "primary" | "surface" | "mode">): string {
  const chosen = theme.primary.toLowerCase();
  if (chosen === DEFAULT_PRIMARY && theme.surface.toLowerCase() === DEFAULT_SURFACE) return "";
  const c = themeColors(theme);
  const light = [
    `--background:${c.surface}`,
    `--card:${c.surface}`,
    `--popover:${c.surface}`,
    `--foreground:${c.ink}`,
    `--card-foreground:${c.ink}`,
    `--popover-foreground:${c.ink}`,
    `--primary:${c.primary}`,
    `--primary-foreground:${c.onPrimary}`,
    `--primary-ink:${c.primaryInk}`,
    `--secondary:${c.soft(7)}`,
    `--secondary-foreground:${c.ink}`,
    `--muted:${c.muted}`,
    `--muted-foreground:${c.mutedInk}`,
    `--accent:${c.accent}`,
    `--accent-foreground:${c.ink}`,
    `--header:${c.header}`,
    `--border:${c.border}`,
    `--input:${c.input}`,
    `--ring:${c.primaryInk}`,
    `--destructive:${c.destructive}`,
    `--sidebar:${c.soft(5)}`,
    `--sidebar-foreground:${c.ink}`,
    `--sidebar-primary:${c.primary}`,
    `--sidebar-primary-foreground:${c.onPrimary}`,
    `--sidebar-accent:${c.header}`,
    `--sidebar-accent-foreground:${c.ink}`,
    `--sidebar-border:${c.border}`,
    `--sidebar-ring:${c.primaryInk}`,
    ...Object.entries(c.fixed).map(([name, color]) => `--ink-${name}:${color}`),
    ...(c.darkSurface ? ["color-scheme:dark!important"] : []),
  ];
  const night = nightPrimary(chosen);
  const dark = [`--primary:${night}`, "--primary-foreground:#111111", `--sidebar-primary:${night}`, "--sidebar-primary-foreground:#111111", `--ring:${night}`, `--header:${mix(chosen, "#111111", 18)}`];
  return `:root:not(.dark){${light.join(";")}}.dark{${dark.join(";")}}:root,.dark{--brand:${chosen}}`;
}
