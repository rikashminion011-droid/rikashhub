"use client";

import { BedDouble, ChevronRight, CloudMoon, Eye, Loader2, Moon, StickyNote, Sun, Sunrise, Wind, type LucideIcon } from "lucide-react";
import { useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { roleOf, type SleepAction, type SleepRole } from "../tracking";
import { SCENE_LOOK, buzz, sceneOfRole } from "./sleep-theme";

export const ROLE_ICON: Record<SleepRole, LucideIcon> = { bed: BedDouble, restless: Wind, asleep: Moon, back: CloudMoon, awake: Eye, wake: Sunrise, up: Sun, note: StickyNote };

/** Room the round knob takes at the start of the track. */
const KNOB = 52;
const EDGE = 4;
/** How much of the way counts as the whole way: letting go before it records nothing. */
const COMPLETE = 0.92;
const DONE_MS = 1200;

/**
 * Slide the round icon to the far end to record an action. Letting go earlier springs it back and records nothing. While one
 * action is being saved `disabled` keeps every slider still, so a second one cannot be sent.
 */
export function SleepSlider({ action, primary, disabled, haptics, onFire }: { action: SleepAction; primary: boolean; disabled: boolean; haptics: boolean; onFire: () => Promise<boolean> }) {
  const track = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; max: number; at: number; reached: boolean } | null>(null);
  const [phase, setPhase] = useState<"idle" | "dragging" | "saving" | "done">("idle");
  const role = roleOf(action);
  const Icon = ROLE_ICON[role];
  const move = (x: number) => track.current?.style.setProperty("--x", `${x}px`);
  const room = () => (track.current?.clientWidth ?? 300) - KNOB - EDGE * 2;

  async function finish() {
    drag.current = null;
    move(room());
    setPhase("saving");
    const ok = await onFire();
    if (!ok) {
      move(0);
      return setPhase("idle");
    }
    setPhase("done");
    window.setTimeout(() => {
      move(0);
      setPhase("idle");
    }, DONE_MS);
  }
  function letGo(cancelled: boolean) {
    const d = drag.current;
    if (!d) return;
    if (!cancelled && d.at >= d.max * COMPLETE) return void finish();
    drag.current = null;
    move(0);
    setPhase("idle");
  }

  return (
    <div
      ref={track}
      // Quick Entry's pages swipe sideways; dragging this slider must not move the page.
      data-no-swipe
      data-dragging={phase === "dragging"}
      data-end={phase === "saving" || phase === "done"}
      className={cn("ss-slider relative flex h-[60px] items-center rounded-full border text-white select-none", primary ? "border-white/30 bg-black/25 shadow-lg shadow-black/20" : "border-white/15 bg-black/20", phase === "done" && "ss-done", disabled && phase === "idle" && "opacity-60")}
      style={{ ["--ss-tone" as string]: action.color }}
    >
      <span aria-hidden className="ss-trail absolute inset-0 rounded-full" style={{ background: `linear-gradient(90deg, color-mix(in srgb, ${action.color} 55%, transparent), ${action.color} 60%, ${SCENE_LOOK[sceneOfRole(role)].light})`, opacity: phase === "idle" ? 0.35 : 0.9 }} />
      <span className={cn("pointer-events-none absolute inset-0 flex items-center justify-center gap-2 pr-4 pl-16 font-semibold transition-opacity", primary ? "text-[15px]" : "text-sm", phase === "dragging" && "opacity-70")} style={{ textShadow: "0 1px 3px rgb(0 0 0 / 55%)" }}>
        <span className="truncate">{phase === "done" ? "Recorded" : phase === "saving" ? "Saving…" : action.name}</span>
        {phase === "idle" || phase === "dragging" ? (
          <span aria-hidden className="flex shrink-0">
            {[0, 1, 2].map((i) => (
              <ChevronRight key={i} className="ss-arrow -ml-2 size-4 first:ml-0" style={{ animationDelay: `${i * 0.18}s` }} />
            ))}
          </span>
        ) : null}
      </span>
      <button
        type="button"
        aria-label={`Slide to record ${action.name}`}
        disabled={disabled || phase === "saving" || phase === "done"}
        className="ss-knob relative z-10 flex shrink-0 cursor-grab touch-none items-center justify-center rounded-full text-white outline-none focus-visible:ring-3 focus-visible:ring-white/70 active:cursor-grabbing"
        style={{ width: KNOB, height: KNOB, marginLeft: EDGE, backgroundColor: action.color }}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, max: room(), at: 0, reached: false };
          setPhase("dragging");
          buzz(haptics, 6);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          d.at = Math.min(d.max, Math.max(0, e.clientX - d.x));
          move(d.at);
          const reached = d.at >= d.max * COMPLETE;
          if (reached && !d.reached) buzz(haptics, 12);
          d.reached = reached;
        }}
        onPointerUp={() => letGo(false)}
        onPointerCancel={() => letGo(true)}
        onKeyDown={(e) => {
          // Keyboard: Enter or Space records it. Holding the key down does not repeat it.
          if (e.key !== "Enter" && e.key !== " ") return;
          e.preventDefault();
          if (!e.repeat && phase === "idle") void finish();
        }}
      >
        <span className="relative">
          {phase === "done" ? (
            <svg viewBox="0 0 24 24" className="ss-check size-7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          ) : phase === "saving" ? (
            <Loader2 className="size-6 animate-spin" />
          ) : (
            <Icon className="size-6" style={{ filter: "drop-shadow(0 0 5px rgb(255 255 255 / 60%))" }} />
          )}
        </span>
      </button>
    </div>
  );
}
