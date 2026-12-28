"use client";

import { BedDouble, ChevronsRight, Eye, Moon, StickyNote, Sun, Sunrise, type LucideIcon } from "lucide-react";
import { useRef, useState } from "react";
import { cn } from "@/lib/utils";
import type { ActionKind, SleepAction } from "../tracking";

const ICON: Record<ActionKind, LucideIcon> = { bed: BedDouble, asleep: Moon, awake: Eye, wake: Sunrise, up: Sun, note: StickyNote };
const KNOB = 52;

/**
 * One step of the night as a track: drag the round icon from left to right to record it. A drag can't happen by accident in
 * a pocket, so no double tap is needed. Letting go before the end springs it back.
 */
export function SwipeAction({ action, prominent, onFire }: { action: SleepAction; prominent: boolean; onFire: () => Promise<boolean> }) {
  const track = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; max: number } | null>(null);
  const [dx, setDx] = useState(0);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [done, setDone] = useState(false);
  const Icon = ICON[action.kind];

  const end = async (fire: boolean) => {
    start.current = null;
    setDragging(false);
    if (!fire) return setDx(0);
    setBusy(true);
    const ok = await onFire();
    setBusy(false);
    setDone(ok);
    setDx(0);
    if (ok) window.setTimeout(() => setDone(false), 1800);
  };

  return (
    <div
      ref={track}
      // Quick Entry's pages swipe sideways; dragging this slider must not move the page.
      data-no-swipe
      className={cn("relative flex h-[60px] items-center overflow-hidden rounded-full border-2 bg-muted/40 select-none", prominent ? "border-current" : "border-transparent")}
      style={{ color: action.color }}
    >
      <span className="absolute inset-y-0 left-0 rounded-full opacity-20" style={{ width: dx + KNOB + 4, backgroundColor: action.color }} aria-hidden />
      <span className={cn("pointer-events-none absolute inset-0 flex items-center justify-center gap-1 pl-12 text-sm font-semibold text-foreground transition-opacity", dx > 40 && "opacity-40")}>
        {done ? "Recorded ✓" : action.name}
        {!done ? <ChevronsRight className="size-4 animate-pulse text-muted-foreground" /> : null}
      </span>
      <button
        type="button"
        aria-label={`Slide to record ${action.name}`}
        disabled={busy}
        className="relative z-10 ml-1 flex touch-none items-center justify-center rounded-full text-white shadow-md transition-transform disabled:opacity-70"
        style={{ width: KNOB, height: KNOB, backgroundColor: action.color, transform: `translateX(${dx}px)`, transitionDuration: dragging ? "0ms" : "200ms" }}
        onPointerDown={(e) => {
          if (busy) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          start.current = { x: e.clientX, max: (track.current?.clientWidth ?? 300) - KNOB - 8 };
          setDragging(true);
        }}
        onPointerMove={(e) => {
          if (!start.current) return;
          setDx(Math.min(start.current.max, Math.max(0, e.clientX - start.current.x)));
        }}
        onPointerUp={() => start.current && void end(dx >= start.current.max * 0.85)}
        onPointerCancel={() => void end(false)}
        onKeyDown={(e) => {
          // Keyboard: Enter or Space records it.
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            void end(true);
          }
        }}
      >
        <Icon className="size-6" />
      </button>
    </div>
  );
}
