"use client";

import { useSyncExternalStore } from "react";
import { isPhoneApp } from "@/features/native-app/phone";

let installed = false;
const listeners = new Set<() => void>();

if (typeof window !== "undefined") {
  // The app file is offered instead of the browser's own install window.
  window.addEventListener("beforeinstallprompt", (event) => event.preventDefault());
  window.addEventListener("appinstalled", () => {
    installed = true;
    listeners.forEach((l) => l());
  });
}

function runningAsApp() {
  return isPhoneApp() || window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** True inside the app, where there is nothing to offer (and until the browser has been asked). */
export function useInstalled(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => installed || runningAsApp(),
    () => true,
  );
}

/** The newest phone app. A new build is copied over this file, so the link never changes. */
export const APP_FILE = "/my-hub.apk";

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
