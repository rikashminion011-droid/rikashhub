"use client";

import { useEffect } from "react";
import "./install";

/** Starts the installed app's helper (public/sw.js), which shows a friendly page when there is no internet. Live site only. */
export function RegisterApp() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch((error) => console.error("[app] could not start the helper", error));
  }, []);
  return null;
}
