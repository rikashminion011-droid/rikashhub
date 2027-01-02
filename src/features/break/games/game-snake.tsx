"use client";

import { Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { SNAKE_SIZE, newSnake, stepSnake, type Direction } from "./logic";
import { PAUSE, ArrowPad, GameOver, useDirections, type GameProps } from "./shared";

export function GameSnake({ onResult, onLive }: GameProps) {
  const [game, setGame] = useState(() => newSnake(Math.random));
  const [running, setRunning] = useState(false);
  /** Turns asked for since the last step (at most two), so two quick turns both count. */
  const turns = useRef<Direction[]>([]);
  const speed = Math.max(90, 190 - game.eaten * 4);

  useEffect(() => {
    if (!running || game.over) return;
    const t = setTimeout(() => {
      const next = stepSnake(game, turns.current.shift() ?? game.direction, Math.random);
      setGame(next);
      if (next.over) onResult(next.eaten);
      else if (next.eaten > game.eaten) onLive?.(next.eaten);
    }, speed);
    return () => clearTimeout(t);
  }, [game, running, speed, onResult, onLive]);

  // Leaving the tab, or the "Still playing?" pop-up, pauses it.
  useEffect(() => {
    const pause = () => document.visibilityState === "hidden" && setRunning(false);
    const stop = () => setRunning(false);
    document.addEventListener("visibilitychange", pause);
    window.addEventListener(PAUSE, stop);
    return () => {
      document.removeEventListener("visibilitychange", pause);
      window.removeEventListener(PAUSE, stop);
    };
  }, []);

  function turn(d: Direction) {
    if (game.over) return;
    if (turns.current.length < 2) turns.current.push(d);
    setRunning(true);
  }
  const touch = useDirections(turn);
  const body = new Set(game.body);

  return (
    <div className="space-y-4">
      <p className="text-center text-sm text-muted-foreground">
        Eaten <span className="text-lg font-semibold text-foreground tabular-nums">{game.eaten}</span>
      </p>
      <div className="relative mx-auto w-full max-w-[min(var(--board,20rem),75dvh)]">
        <div {...touch} role="img" aria-label={`Snake board, ${game.eaten} eaten`} className="grid aspect-square w-full touch-none overflow-hidden rounded-2xl border-2 bg-emerald-50 p-1 select-none dark:bg-emerald-950/40" style={{ gridTemplateColumns: `repeat(${SNAKE_SIZE}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${SNAKE_SIZE}, minmax(0, 1fr))` }}>
          {Array.from({ length: SNAKE_SIZE * SNAKE_SIZE }, (_, c) => (
            <div key={c} className={cn("m-px", c === game.body[0] ? "rounded-sm bg-emerald-800 dark:bg-emerald-300" : body.has(c) ? "rounded-sm bg-emerald-600 dark:bg-emerald-500" : c === game.food && "rounded-full bg-red-500")} />
          ))}
        </div>
        {!running && !game.over ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <Button type="button" className="pointer-events-auto shadow-lg" onClick={() => setRunning(true)}>
              <Play /> {game.eaten > 0 ? "Carry on" : "Start"}
            </Button>
          </div>
        ) : null}
      </div>
      {game.over ? (
        <GameOver
          title="Bumped!"
          onAgain={() => {
            turns.current = [];
            setGame(newSnake(Math.random));
            setRunning(true);
          }}
        >
          {game.eaten} eaten.
        </GameOver>
      ) : (
        <>
          <ArrowPad onMove={turn} />
          <p className="text-center text-xs text-muted-foreground">Swipe the board, or use the arrow keys.</p>
        </>
      )}
    </div>
  );
}
