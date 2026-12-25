"use client";

import { useSyncExternalStore } from "react";
import { isPhoneApp } from "@/features/native-app/phone";

/** Chrome, Edge and Samsung Internet hand this over when the site can be installed; Safari and Firefox never do. */
type InstallPromptEvent = Event & { prompt: () => Promise<unknown>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

export type InstallState = "installed" | "ready" | "manual";

let promptEvent: InstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

// Listened for from the first moment: the browser offers it only once, often before any menu is opened.
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    promptEvent = event as InstallPromptEvent;
    changed();
  });
  window.addEventListener("appinstalled", () => {
    promptEvent = null;
    installed = true;
    changed();
  });
}

function runningAsApp() {
  return isPhoneApp() || window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** installed: nothing to offer. ready: the browser can install it now. manual: the user adds it from the browser's own menu. */
export function useInstallState(): InstallState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => (installed || runningAsApp() ? "installed" : promptEvent ? "ready" : "manual"),
    () => "installed",
  );
}

/** Opens the browser's own install window. False when it has none to show. */
export async function askToInstall(): Promise<boolean> {
  const event = promptEvent;
  if (!event) return false;
  // Each offer works once; the browser sends a new one if this is dismissed.
  promptEvent = null;
  await event.prompt();
  await event.userChoice;
  changed();
  return true;
}

export type Device = "ios" | "android" | "computer";

export function deviceOf(userAgent: string, touchPoints: number): Device {
  // An iPad says it is a Mac; only the iPad has a touch screen.
  if (/iPad|iPhone|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1)) return "ios";
  return /Android/.test(userAgent) ? "android" : "computer";
}

export const INSTALL_STEPS: Record<Device, string[]> = {
  ios: ["Open My Hub in Safari.", "Tap the Share button (a square with an arrow pointing up).", "Choose “Add to Home Screen”, then tap Add."],
  android: ["Open My Hub in Chrome.", "Tap the three dots at the top right.", "Choose “Install app” or “Add to Home screen”, then Install."],
  computer: ["Open My Hub in Chrome or Edge.", "Click the install icon at the right end of the address bar.", "Click Install."],
};
