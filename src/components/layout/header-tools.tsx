"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect, useSyncExternalStore, useTransition } from "react";
import { toast } from "sonner";
import { setThemeModeAction } from "@/features/general/actions";
import { choiceFromCookies, formatDateWith, formatTimeWith, modeNow, timerCookieValue, type GeneralSettings, type ThemeChoice, type ThemeMode } from "@/features/general/model";

const COOKIE = "rh-theme";
const TIMER_COOKIE = "rh-theme-timer";

const isDark = () => document.documentElement.classList.contains("dark");

function paint(mode: ThemeMode) {
  if (isDark() === (mode === "dark")) return;
  document.documentElement.classList.toggle("dark", mode === "dark");
  document.documentElement.style.colorScheme = mode;
}

const readCookie = (name: string) =>
  document.cookie
    .split("; ")
    .find((c) => c.startsWith(`${name}=`))
    ?.slice(name.length + 1);

/** The mode, the timer and the last moon button pick as this device has them now. */
export const currentTheme = (): ThemeChoice => choiceFromCookies(readCookie(COOKIE), readCookie(TIMER_COOKIE));

/** Puts the page in the right mode for this moment, and remembers the choice on this device. */
export function applyTheme(theme: ThemeChoice) {
  document.cookie = `${COOKIE}=${theme.mode}; path=/; max-age=31536000; samesite=lax`;
  document.cookie = `${TIMER_COOKIE}=${timerCookieValue(theme)}; path=/; max-age=${theme.timer.on ? 31536000 : 0}; samesite=lax`;
  paint(modeNow(theme, new Date()));
}

/**
 * Keeps the page in the mode saved in Settings, for a device whose cookies say otherwise (it was changed on another device),
 * and switches between night and day when the timer says so. Draws nothing.
 */
export function ThemeModeSync({ theme }: { theme: ThemeChoice }) {
  const { mode, modeAt } = theme;
  const { on, nightFrom, dayFrom } = theme.timer;
  useEffect(() => {
    applyTheme({ mode, modeAt, timer: { on, nightFrom, dayFrom } });
  }, [mode, modeAt, on, nightFrom, dayFrom]);

  useEffect(() => {
    if (!on) return;
    const follow = () => paint(modeNow(currentTheme(), new Date()));
    const tick = window.setInterval(follow, 10_000);
    // A phone stops timers while the app is in the background: look again the moment it comes back.
    document.addEventListener("visibilitychange", follow);
    return () => {
      window.clearInterval(tick);
      document.removeEventListener("visibilitychange", follow);
    };
  }, [on]);
  return null;
}

function subscribeMode(onChange: () => void) {
  const watcher = new MutationObserver(onChange);
  watcher.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => watcher.disconnect();
}

/**
 * The sun / moon button in the header: light or dark (night) mode, kept for this account. With the timer on, the pick holds
 * until the timer's next switch.
 */
export function ThemeToggle({ theme }: { theme: ThemeChoice }) {
  // Follows the page itself, so the button is right whoever changed the mode: this button, Settings or the timer.
  const dark = useSyncExternalStore(subscribeMode, isDark, () => modeNow(theme, new Date()) === "dark");
  const [, startTransition] = useTransition();
  const next: ThemeMode = dark ? "light" : "dark";
  return (
    <button
      type="button"
      onClick={() => {
        applyTheme({ ...currentTheme(), mode: next, modeAt: Date.now() });
        startTransition(async () => {
          const result = await setThemeModeAction(next);
          if (!result.ok) toast.error(result.error);
        });
      }}
      aria-label={dark ? "Switch to light mode" : "Switch to night mode"}
      title={`${dark ? "Light mode" : "Night mode"}${theme.timer.on ? " until the timer switches next" : ""}`}
      className="flex size-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      {dark ? <Sun className="size-4" aria-hidden /> : <Moon className="size-4" aria-hidden />}
    </button>
  );
}

/**
 * The live clock beside View Balance, e.g. "Sun, 13 Dec 2026 10:15:32 PM", in India time and the date and time format chosen in
 * Settings > General. It is drawn only in the browser (the server's second would be stale), and phones show the time alone.
 */
export function LiveClock({ format }: { format: Pick<GeneralSettings, "dateFormat" | "timeFormat" | "showSeconds"> }) {
  const now = useNow();
  if (!now) return <span className="hidden w-24 sm:block" aria-hidden />;
  const date = formatDateWith(now, format.dateFormat);
  const time = formatTimeWith(now, format.timeFormat, format.showSeconds);
  return (
    <time dateTime={now.toISOString()} className="shrink-0 rounded-lg px-2 text-xs font-medium whitespace-nowrap text-muted-foreground tabular-nums sm:text-sm" aria-live="off">
      <span className="hidden lg:inline">{date} </span>
      {time}
    </time>
  );
}

function subscribeSeconds(onTick: () => void) {
  const tick = window.setInterval(onTick, 1000);
  return () => window.clearInterval(tick);
}
const currentSecond = () => Math.floor(Date.now() / 1000);
const noSecond = () => 0;

/** The current time, updated every second; null while rendering on the server (so the first paint never shows a stale time). */
export function useNow(): Date | null {
  const second = useSyncExternalStore(subscribeSeconds, currentSecond, noSecond);
  return second ? new Date(second * 1000) : null;
}
