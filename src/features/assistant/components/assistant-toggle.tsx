"use client";

import { Bot } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { useAssistantPlace } from "../store";

/**
 * "Assistant" in the side menu: shows the floating bot button in the bottom-right corner (or wherever it was dragged),
 * or hides it again.
 */
export function AssistantToggle({ onDone }: { onDone?: () => void }) {
  const { shown, setShown, setOpen } = useAssistantPlace();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    void Promise.resolve(useAssistantPlace.persist.rehydrate()).then(() => setReady(true));
  }, []);
  const on = ready && shown;
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => {
        setShown(!on);
        if (on) setOpen(false);
        onDone?.();
      }}
      className={cn(
        "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
        on ? "bg-primary text-primary-foreground hover:bg-primary/85" : "border border-violet-300 text-violet-700 hover:bg-violet-50 dark:border-violet-700 dark:text-violet-300 dark:hover:bg-violet-950/40",
      )}
    >
      <Bot className="size-4" aria-hidden />
      <span className="flex-1 text-left">Assistant</span>
      <span className="text-[11px] font-normal opacity-80">{on ? "On" : "Off"}</span>
    </button>
  );
}
