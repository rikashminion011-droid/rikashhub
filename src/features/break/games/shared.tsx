"use client";

import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, RotateCcw } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { playSound } from "../sound";
import type { Direction } from "./logic";

/** Sent when the page needs to ask something: a game that moves by itself waits. */
export const PAUSE = "break:pause";

export interface GameProps {
  /** A finished game's score. */
  onResult: (score: number) => void;
  /** The score so far, so a game closed half way (or by the time limit) still counts. */
  onLive?: (score: number) => void;
}

const KEYS: Record<string, Direction> = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down", a: "left", d: "right", w: "up", s: "down" };

/** Arrow keys (or W A S D) and swipes on the board. */
export function useDirections(onMove: (d: Direction) => void) {
  const move = useRef(onMove);
  useEffect(() => {
    move.current = onMove;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const d = KEYS[e.key];
      if (!d || e.ctrlKey || e.metaKey || e.altKey || (e.target instanceof HTMLElement && e.target.closest("input, textarea, select, [role=dialog]"))) return;
      e.preventDefault();
      playSound("move");
      move.current(d);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const start = useRef<{ x: number; y: number } | null>(null);
  return {
    onPointerDown: (e: React.PointerEvent) => {
      start.current = { x: e.clientX, y: e.clientY };
    },
    onPointerUp: (e: React.PointerEvent) => {
      if (!start.current) return;
      const dx = e.clientX - start.current.x;
      const dy = e.clientY - start.current.y;
      start.current = null;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
      playSound("move");
      onMove(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up");
    },
  };
}

/** Four arrow buttons, for a phone. */
export function ArrowPad({ onMove }: { onMove: (d: Direction) => void }) {
  const key = (d: Direction, icon: ReactNode, place: string) => (
    <Button type="button" variant="outline" className={`size-12 ${place}`} aria-label={d} onClick={() => onMove(d)}>
      {icon}
    </Button>
  );
  return (
    <div className="mx-auto grid w-fit grid-cols-3 gap-1.5 md:hidden">
      {key("up", <ArrowUp />, "col-start-2")}
      {key("left", <ArrowLeft />, "col-start-1 row-start-2")}
      {key("down", <ArrowDown />, "col-start-2 row-start-2")}
      {key("right", <ArrowRight />, "col-start-3 row-start-2")}
    </div>
  );
}

export function GameOver({ title, children, onAgain }: { title: string; children?: ReactNode; onAgain: () => void }) {
  return (
    <div role="status" className="flex flex-wrap items-center justify-center gap-3 rounded-xl border bg-muted/40 px-4 py-3 text-center">
      <div>
        <p className="font-semibold">{title}</p>
        {children ? <p className="text-sm text-muted-foreground">{children}</p> : null}
      </div>
      <Button type="button" onClick={onAgain}>
        <RotateCcw /> Play again
      </Button>
    </div>
  );
}
