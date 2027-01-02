"use client";

import { Apple, Bike, Cat, Coffee, Leaf, Moon, Music, Sun, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { shuffle } from "./logic";
import { playSound } from "../sound";
import { GameOver, type GameProps } from "./shared";

const PICTURES: { name: string; icon: LucideIcon; color: string }[] = [
  { name: "apple", icon: Apple, color: "text-red-600" },
  { name: "bike", icon: Bike, color: "text-sky-600" },
  { name: "cat", icon: Cat, color: "text-orange-600" },
  { name: "coffee", icon: Coffee, color: "text-amber-800" },
  { name: "leaf", icon: Leaf, color: "text-emerald-600" },
  { name: "moon", icon: Moon, color: "text-indigo-600" },
  { name: "music", icon: Music, color: "text-pink-600" },
  { name: "sun", icon: Sun, color: "text-yellow-600" },
];
const deal = () => ({ cards: shuffle([...PICTURES.keys(), ...PICTURES.keys()], Math.random), open: [] as number[], found: [] as number[], moves: 0 });

export function GameMemory({ onResult }: GameProps) {
  const [game, setGame] = useState(deal);
  const done = game.found.length === PICTURES.length;

  // Two cards that do not match turn back after a moment.
  useEffect(() => {
    if (game.open.length < 2) return;
    const t = setTimeout(() => setGame((g) => ({ ...g, open: [] })), 800);
    return () => clearTimeout(t);
  }, [game.open]);

  function turn(at: number) {
    const picture = game.cards[at]!;
    if (game.open.includes(at) || game.found.includes(picture) || done) return;
    // A third tap turns the last two back at once.
    const first = game.open.length === 1 ? game.open[0]! : null;
    if (first === null) return setGame({ ...game, open: [at] });
    const moves = game.moves + 1;
    if (game.cards[first] !== picture) {
      playSound("bad");
      return setGame({ ...game, open: [first, at], moves });
    }
    playSound(game.found.length + 1 === PICTURES.length ? "win" : "good");
    const found = [...game.found, picture];
    setGame({ ...game, open: [], found, moves });
    if (found.length === PICTURES.length) onResult(moves);
  }

  return (
    <div className="space-y-4">
      <p className="text-center text-sm text-muted-foreground">
        Moves <span className="text-lg font-semibold text-foreground tabular-nums">{game.moves}</span>
      </p>
      <div className="mx-auto grid w-full max-w-[min(var(--board,20rem),75dvh)] grid-cols-4 gap-2">
        {game.cards.map((picture, i) => {
          const { icon: Icon, name, color } = PICTURES[picture]!;
          const found = game.found.includes(picture);
          const shown = found || game.open.includes(i);
          return (
            <button key={i} type="button" aria-label={shown ? `Card ${i + 1}, ${name}${found ? ", found" : ""}` : `Card ${i + 1}, face down`} onClick={() => turn(i)} className={cn("flex aspect-square items-center justify-center rounded-xl border-2 outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50", shown ? "border-border bg-white" : "border-primary bg-primary hover:opacity-90", found && "opacity-60")}>
              {shown ? <Icon className={cn("size-8", color)} aria-hidden /> : null}
            </button>
          );
        })}
      </div>
      {done ? (
        <GameOver title="All pairs found" onAgain={() => setGame(deal())}>
          In {game.moves} moves.
        </GameOver>
      ) : null}
    </div>
  );
}
