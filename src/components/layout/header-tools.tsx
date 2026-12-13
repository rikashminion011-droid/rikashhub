"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect, useState, useSyncExternalStore, useTransition } from "react";
import { toast } from "sonner";
import { setThemeModeAction } from "@/features/general/actions";
import { formatDateWith, formatTimeWith, type GeneralSettings, type ThemeMode } from "@/features/general/model";

const COOKIE = "rh-theme";

export function applyThemeMode(mode: ThemeMode) {
  document.documentElement.classList.toggle("dark", mode === "dark");
  document.documentElement.style.colorScheme = mode;
  document.cookie = `${COOKIE}=${mode}; path=/; max-age=31536000; samesite=lax`;
}

/**
 * Keeps the page in the mode saved in Settings, for a device whose cookie says otherwise (it was changed on another device).
 * Draws nothing.
 */
export function ThemeModeSync({ mode }: { mode: ThemeMode }) {
  useEffect(() => {
    if (document.documentElement.classList.contains("dark") !== (mode === "dark")) applyThemeMode(mode);
  }, [mode]);
  return null;
}

/** The sun / moon button in the header: light or dark (night) mode, kept for this account. */
export function ThemeToggle({ mode }: { mode: ThemeMode }) {
  // Starts from the saved mode; the button then keeps its own state (the saved value only changes through it or Settings).
  const [current, setCurrent] = useState<ThemeMode>(mode);
  const [, startTransition] = useTransition();
  const next: ThemeMode = current === "dark" ? "light" : "dark";
  return (
    <button
      type="button"
      onClick={() => {
        setCurrent(next);
        applyThemeMode(next);
        startTransition(async () => {
          const result = await setThemeModeAction(next);
          if (!result.ok) toast.error(result.error);
        });
      }}
      aria-label={current === "dark" ? "Switch to light mode" : "Switch to night mode"}
      title={current === "dark" ? "Light mode" : "Night mode"}
      className="flex size-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      {current === "dark" ? <Sun className="size-4" aria-hidden /> : <Moon className="size-4" aria-hidden />}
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
