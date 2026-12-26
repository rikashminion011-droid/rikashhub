"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import type { LifeResult } from "@/features/life/result";
import type { ChallengeAlerts } from "../challenges";
import type { PhoneAlert } from "../model";
import { clearPhone, isPhoneApp, setPhoneAlerts, setPhoneChallenges } from "../phone";

const EVERY_MS = 60_000;
/** Sent by the app (MainActivity.java) when it is opened again after a widget or a notification saved something. */
const CHANGED = "my-hub-changed";

/** In the phone app only: keeps the phone's alarms the same as the reminders and challenges here, while it is open and as it is put away. */
export function PhoneAlerts({ load }: { load: () => Promise<LifeResult<{ alerts: PhoneAlert[]; challenges: ChallengeAlerts }>> }) {
  const router = useRouter();
  useEffect(() => {
    if (!isPhoneApp()) return;
    let busy = false;
    let again = false;
    let stopped = false;
    async function sync() {
      if (busy) {
        again = true;
        return;
      }
      busy = true;
      try {
        const result = await load();
        // Signed out meanwhile: the sign-in page has cleared the alarms.
        if (result.ok && !stopped) {
          await setPhoneAlerts(result.alerts);
          await setPhoneChallenges(result.challenges);
        }
      } catch (error) {
        // No internet, for one: the alarms already set stay as they are.
        console.error("[phone] could not update the reminders", error);
      }
      busy = false;
      if (again && !stopped) {
        again = false;
        void sync();
      }
    }
    const onVisibility = () => void sync();
    const onChanged = () => {
      router.refresh();
      void sync();
    };
    void sync();
    const timer = setInterval(() => document.visibilityState === "visible" && void sync(), EVERY_MS);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener(CHANGED, onChanged);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener(CHANGED, onChanged);
    };
  }, [load, router]);
  return null;
}

/** On the sign-in pages: a signed-out phone stops ringing the last person's reminders. */
export function ClearPhoneAlerts() {
  useEffect(() => {
    void clearPhone().catch((error) => console.error("[phone] could not clear the reminders", error));
  }, []);
  return null;
}
