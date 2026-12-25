"use client";

import { Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { newSum, type Sum } from "./logic";
import { GameOver, type GameProps } from "./shared";

const SECONDS = 60;

/** The next sum comes the moment the answer is right. */
export function GameMath({ onResult, onLive }: GameProps) {
  const [phase, setPhase] = useState<"ready" | "going" | "over">("ready");
  const [left, setLeft] = useState(SECONDS);
  const [right, setRight] = useState(0);
  const [sum, setSum] = useState<Sum | null>(null);
  const [text, setText] = useState("");
  const input = useRef<HTMLInputElement>(null);
  /** The same count for the clock, which must not restart (or miss one) when an answer comes in. */
  const count = useRef(0);

  useEffect(() => {
    if (phase !== "going") return;
    input.current?.focus();
    const t = setTimeout(() => {
      if (left > 1) return setLeft(left - 1);
      setLeft(0);
      setPhase("over");
      onResult(count.current);
    }, 1000);
    return () => clearTimeout(t);
  }, [phase, left, onResult]);

  function start() {
    setLeft(SECONDS);
    setRight(0);
    count.current = 0;
    setText("");
    setSum(newSum(0, Math.random));
    setPhase("going");
  }
  function type(v: string) {
    const digits = v.replace(/\D/g, "").slice(0, 5);
    if (!sum || digits === "" || Number(digits) !== sum.answer) return setText(digits);
    setText("");
    count.current = right + 1;
    setRight(right + 1);
    onLive?.(right + 1);
    setSum(newSum(right + 1, Math.random));
  }

  if (phase === "ready")
    return (
      <div className="py-8 text-center">
        <Button size="lg" onClick={start}>
          <Play /> Start the 60 seconds
        </Button>
      </div>
    );
  if (phase === "over")
    return (
      <GameOver title="Time!" onAgain={start}>
        {right} right in {SECONDS} seconds.
      </GameOver>
    );
  return (
    <div className="mx-auto max-w-72 space-y-4 text-center">
      <p className="flex justify-between text-sm text-muted-foreground tabular-nums">
        <span>{left}s left</span>
        <span>{right} right</span>
      </p>
      <p className="text-4xl font-bold tabular-nums" aria-live="polite">
        {sum?.text}
      </p>
      <Input ref={input} inputMode="numeric" autoComplete="off" aria-label="Your answer" value={text} onChange={(e) => type(e.target.value)} className="h-14 text-center text-2xl font-semibold tabular-nums" />
      <Button
        variant="ghost"
        size="sm"
        onClick={() => {
          setText("");
          setSum(newSum(right, Math.random));
          input.current?.focus();
        }}
      >
        Skip this one
      </Button>
    </div>
  );
}
