"use client";

import { Circle, X } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { computerMove, winningLine, type Mark } from "./logic";
import { playSound } from "../sound";
import { GameOver, type GameProps } from "./shared";

const EMPTY: Mark[] = Array<Mark>(9).fill(null);
const PLACE = ["top left", "top", "top right", "left", "middle", "right", "bottom left", "bottom", "bottom right"];

export function GameTicTacToe({ onResult }: GameProps) {
  const [board, setBoard] = useState<Mark[]>(EMPTY);
  const [first, setFirst] = useState<"X" | "O">("X");
  const line = winningLine(board);
  const full = board.every((m) => m !== null);
  const played = board.filter((m) => m !== null).length;
  const yours = !line && !full && (played % 2 === 0) === (first === "X");

  function put(at: number, mark: "X" | "O") {
    const next = board.map((m, i) => (i === at ? mark : m));
    setBoard(next);
    const won = winningLine(next);
    playSound(won ? (mark === "X" ? "win" : "lose") : mark === "X" ? "tap" : "move");
    if (won || next.every((m) => m !== null)) onResult(won && mark === "X" ? 1 : 0);
  }

  // The computer waits a moment, so its move can be seen.
  useEffect(() => {
    if (yours || line || full) return;
    const t = setTimeout(() => put(computerMove(board, Math.random), "O"), 450);
    return () => clearTimeout(t);
  });

  return (
    <div className="space-y-4">
      <p className="text-center text-sm text-muted-foreground">{line || full ? "\u00a0" : yours ? "Your turn. You are X." : "The computer is thinking…"}</p>
      <div className="mx-auto grid w-full max-w-[min(var(--board,18rem),75dvh)] grid-cols-3 gap-2">
        {board.map((m, i) => (
          <button key={i} type="button" disabled={!yours || m !== null} aria-label={`${PLACE[i]}: ${m ?? "empty"}`} onClick={() => put(i, "X")} className={cn("flex aspect-square items-center justify-center rounded-xl border-2 bg-card outline-none focus-visible:ring-3 focus-visible:ring-ring/50 enabled:hover:bg-muted", line?.includes(i) && "border-emerald-500 bg-emerald-500/15")}>
            {m === "X" ? <X className="size-12 text-primary" strokeWidth={3} aria-hidden /> : m === "O" ? <Circle className="size-10 text-orange-500" strokeWidth={3.5} aria-hidden /> : null}
          </button>
        ))}
      </div>
      {line || full ? (
        <GameOver
          title={!line ? "A draw" : board[line[0]!] === "X" ? "You win!" : "The computer wins"}
          onAgain={() => {
            setBoard(EMPTY);
            setFirst(first === "X" ? "O" : "X");
          }}
        >
          {first === "X" ? "The computer starts the next one." : "You start the next one."}
        </GameOver>
      ) : null}
    </div>
  );
}
