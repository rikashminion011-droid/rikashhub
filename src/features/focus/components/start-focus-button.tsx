"use client";

import { Timer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { FocusTarget } from "../model";
import { requestFocus } from "../store";

/** Starts a focus round for a task or an activity. With `label` it shows the words beside the icon. */
export function StartFocusButton({ target, label, className }: { target: FocusTarget; label?: boolean; className?: string }) {
  return (
    <Button
      type="button"
      size={label ? "sm" : "icon-sm"}
      variant={label ? "outline" : "ghost"}
      className={cn(className)}
      aria-label={`Start focus on ${target.title}`}
      title="Start focus"
      onClick={(e) => {
        e.stopPropagation();
        requestFocus(target);
      }}
    >
      <Timer /> {label ? "Start focus" : null}
    </Button>
  );
}
