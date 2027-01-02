"use client";

import { Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { playSound } from "../../sound";
import { GameOver, PAUSE, type GameProps } from "../shared";
import { QUIZZES, type Question, type QuizId } from "./quiz";

const SECONDS = 60;
/** What a wrong answer costs, so guessing does not pay. */
const PENALTY = 3;

export function QuizGame({ id, onResult, onLive }: GameProps & { id: QuizId }) {
  const [phase, setPhase] = useState<"ready" | "going" | "paused" | "over">("ready");
  const [left, setLeft] = useState(SECONDS);
  const [right, setRight] = useState(0);
  const [question, setQuestion] = useState<Question | null>(null);
  const [wrong, setWrong] = useState<number | null>(null);
  const count = useRef(0);

  useEffect(() => {
    if (phase !== "going") return;
    const t = setTimeout(() => {
      if (left > 1) return setLeft(left - 1);
      setLeft(0);
      setPhase("over");
      onResult(count.current);
    }, 1000);
    return () => clearTimeout(t);
  }, [phase, left, onResult]);
  useEffect(() => {
    const pause = () => setPhase((p) => (p === "going" ? "paused" : p));
    window.addEventListener(PAUSE, pause);
    return () => window.removeEventListener(PAUSE, pause);
  }, []);

  const ask = (n: number) => {
    setWrong(null);
    setQuestion(QUIZZES[id](Math.floor(n / 6), Math.random));
  };
  function start() {
    count.current = 0;
    setRight(0);
    setLeft(SECONDS);
    ask(0);
    setPhase("going");
  }
  function answer(i: number) {
    if (phase !== "going" || !question) return;
    if (i !== question.right) {
      playSound("bad");
      if (wrong !== i) setLeft((s) => Math.max(1, s - PENALTY));
      return setWrong(i);
    }
    count.current += 1;
    setRight(count.current);
    onLive?.(count.current);
    ask(count.current);
  }

  if (phase === "ready" || phase === "paused")
    return (
      <div className="space-y-2 py-8 text-center">
        <Button size="lg" onClick={phase === "ready" ? start : () => setPhase("going")}>
          <Play /> {phase === "ready" ? `Start the ${SECONDS} seconds` : "Play on"}
        </Button>
        <p className="text-xs text-muted-foreground">A wrong answer costs {PENALTY} seconds.</p>
      </div>
    );
  if (phase === "over" || !question)
    return (
      <GameOver title="Time!" onAgain={start}>
        {right} right.
      </GameOver>
    );
  return (
    <div className="mx-auto max-w-md space-y-4 text-center landscape:max-md:max-w-2xl md:group-data-full/game:max-w-2xl">
      <p className="flex justify-between text-sm text-muted-foreground tabular-nums">
        <span>{left}s left</span>
        <span>{right} right</span>
      </p>
      <div className="flex min-h-24 flex-col justify-center gap-1 landscape:max-md:min-h-14">
        {question.hint ? <p className="text-sm text-muted-foreground">{question.hint}</p> : null}
        <p aria-live="polite" className={cn("font-bold break-words", question.ask.length > 16 ? "text-2xl" : "text-4xl")} style={{ color: question.color }}>
          {question.ask}
        </p>
      </div>
      <div className={cn("grid gap-2", question.choices.length === 9 || question.choices.length === 3 ? "grid-cols-3" : "grid-cols-2")}>
        {question.choices.map((c, i) => (
          <button key={i} type="button" onClick={() => answer(i)} className={cn("min-h-14 rounded-xl border-2 bg-card px-2 py-2 text-lg font-semibold break-words outline-none select-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[.98]", wrong === i && "border-red-500 bg-red-500/10")}>
            {c}
          </button>
        ))}
      </div>
    </div>
  );
}
