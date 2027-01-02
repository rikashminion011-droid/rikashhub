"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { saveReadingSettingsAction } from "../actions";
import type { ReadingSettings } from "../model";
import { lost } from "./bits";

/** The settings, changed at once here and saved to the account a moment later. */
export function useReadingSettings(initial: ReadingSettings) {
  const [settings, setSettings] = useState(initial);
  const waiting = useRef<Partial<ReadingSettings>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const send = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const patch = waiting.current;
    if (!Object.keys(patch).length) return;
    waiting.current = {};
    const r = await saveReadingSettingsAction(patch).catch(lost);
    if (!r.ok) toast.error(r.error);
  }, []);
  const change = useCallback(
    (patch: Partial<ReadingSettings>) => {
      setSettings((s) => ({ ...s, ...patch }));
      waiting.current = { ...waiting.current, ...patch };
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void send(), 600);
    },
    [send],
  );
  useEffect(() => () => void send(), [send]);
  return [settings, change] as const;
}
export type ChangeSettings = (patch: Partial<ReadingSettings>) => void;
