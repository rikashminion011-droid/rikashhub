"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { addTile, newBoard, slide, stuck, type Direction } from "./logic";
import { ArrowPad, GameOver, useDirections, type GameProps } from "./shared";

/** Warmer and deeper as the numbers grow. */
const TILE: Record<number, string> = {
  2: "bg-amber-50 text-stone-700",
  4: "bg-amber-100 text-stone-700",
  8: "bg-orange-300 text-stone-900",
  16: "bg-orange-400 text-stone-900",
  32: "bg-orange-500 text-white",
  64: "bg-red-500 text-white",
  128: "bg-yellow-300 text-stone-900",
  256: "bg-yellow-400 text-stone-900",
  512: "bg-lime-500 text-stone-900",
  1024: "bg-emerald-600 text-white",
  2048: "bg-violet-600 text-white",
};

export function Game2048({ onResult, onLive }: GameProps) {
  const [game, setGame] = useState(() => ({ board: newBoard(Math.random), score: 0, over: false }));

  function move(direction: Direction) {
    if (game.over) return;
    const next = slide(game.board, direction);
    if (!next.moved) return;
    const board = addTile(next.board, Math.random);
    const score = game.score + next.gained;
    const over = stuck(board);
    setGame({ board, score, over });
    if (over) onResult(score);
    else onLive?.(score);
  }
  const touch = useDirections(move);

  return (
    <div className="space-y-4">
      <p className="text-center text-sm text-muted-foreground">
        Score <span className="text-lg font-semibold text-foreground tabular-nums">{game.score}</span>
      </p>
      <div {...touch} role="img" aria-label={`Board: ${[0, 1, 2, 3].map((r) => game.board.slice(r * 4, r * 4 + 4).map((v) => v || "empty").join(", ")).join("; ")}`} className="mx-auto grid aspect-square w-full max-w-[min(var(--board,20rem),75dvh)] touch-none grid-cols-4 grid-rows-4 gap-2 rounded-2xl bg-stone-300 p-2 select-none dark:bg-stone-700">
        {game.board.map((v, i) => (
          <div key={i} className={cn("flex items-center justify-center rounded-lg font-bold tabular-nums", v === 0 ? "bg-stone-200/60 dark:bg-stone-600/50" : (TILE[v] ?? "bg-violet-900 text-white"), v >= 1024 ? "text-xl md:group-data-full/game:text-4xl" : "text-2xl md:group-data-full/game:text-5xl")}>
            {v || ""}
          </div>
        ))}
      </div>
      {game.over ? (
        <GameOver title="No moves left" onAgain={() => setGame({ board: newBoard(Math.random), score: 0, over: false })}>
          {game.score} points, highest tile {Math.max(...game.board)}.
        </GameOver>
      ) : (
        <>
          <ArrowPad onMove={move} />
          <p className="text-center text-xs text-muted-foreground">Swipe the board, or use the arrow keys.</p>
        </>
      )}
    </div>
  );
}
