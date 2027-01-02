"use client";

import { Play, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { playSound } from "../../sound";
import { ArrowPad, GameOver, PAUSE, useDirections, type GameProps } from "../shared";
import type { AnyBoard, Cell, Tone } from "./board";

const TONE: Record<Tone, string> = {
  red: "bg-red-500 text-white",
  blue: "bg-blue-600 text-white",
  green: "bg-emerald-600 text-white",
  yellow: "bg-amber-400 text-black",
  purple: "bg-violet-600 text-white",
  orange: "bg-orange-500 text-black",
  dark: "bg-slate-700 text-white dark:bg-slate-500",
  wall: "bg-muted text-foreground",
  good: "bg-emerald-200 text-black dark:bg-emerald-800 dark:text-white",
  bad: "bg-red-200 text-red-900 dark:bg-red-900 dark:text-red-50",
  plain: "border bg-card text-foreground",
  gone: "text-foreground",
};

/** Any game made of squares: the rules come from `def`, this draws them, keeps the score and goes on to the next board. */
export function BoardGame({ def, onResult, onLive }: GameProps & { def: AnyBoard }) {
  const [level, setLevel] = useState(0);
  const [first, setFirst] = useState(() => def.start(0, Math.random));
  const [s, setS] = useState(first);
  const [paused, setPaused] = useState(false);
  const status = def.status(s);
  const solved = level + (status === "won" ? 1 : 0);
  const score = def.score ? def.score(s) : solved;
  const over = status === "lost" || (status === "won" && !!def.score);

  const told = useRef(false);
  useEffect(() => {
    if (over && !told.current) {
      told.current = true;
      onResult(score);
    } else if (!over && score > 0) onLive?.(score);
  }, [over, score, onResult, onLive]);

  useEffect(() => {
    if (status !== "going") playSound(status === "won" ? "win" : status === "lost" ? (def.score ? "end" : "lose") : "bad");
  }, [status, def]);

  const ms = status === "going" && !paused ? (def.ms?.(s) ?? null) : null;
  useEffect(() => {
    if (ms === null || !def.beat) return;
    const t = setInterval(() => setS((now: unknown) => (def.status(now) === "going" ? def.beat!(now, Math.random) : now)), ms);
    return () => clearInterval(t);
  }, [ms, def]);
  useEffect(() => {
    if (!def.ms) return;
    const stop = () => setPaused(true);
    const hide = () => document.visibilityState === "hidden" && stop();
    window.addEventListener(PAUSE, stop);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener(PAUSE, stop);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [def]);

  function open(at: number) {
    const next = def.start(at, Math.random);
    setLevel(at);
    setFirst(next);
    setS(next);
    setPaused(false);
  }
  const act = (change: (now: unknown) => unknown) => status === "going" && !paused && setS(change);
  const swipe = (d: Parameters<NonNullable<AnyBoard["swipe"]>>[1]) => def.swipe && act((now) => def.swipe!(now, d, Math.random));
  const touch = useDirections(swipe);

  const cells = def.cells(s);
  const cols = def.cols(s);
  const rows = Math.ceil(cells.length / cols);
  const options = def.options?.(s) ?? [];
  // As wide as the phone, and never taller than what is left of the screen when it is turned sideways.
  const width = cols === 1 ? "14rem" : `min(var(--board, 24rem), 100%, calc(70dvh * ${def.tall ? cols / (rows * 2) : cols / rows}))`;

  return (
    <div className="space-y-3">
      {def.text ? <p className="mx-auto max-w-md text-center text-sm text-muted-foreground">{def.text(s)}</p> : null}
      <div className="flex flex-col items-center justify-center gap-4 landscape:max-lg:flex-row landscape:max-lg:items-start">
        <div {...(def.swipe ? touch : {})} className={cn("relative mx-auto shrink-0 landscape:max-lg:mx-0", def.swipe && "touch-none")} style={{ width }}>
          <div className={cn("grid w-full select-none", cols > 8 ? "gap-px" : "gap-1")} style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
            {cells.map((c, i) =>
              def.tap ? (
                <button key={i} type="button" aria-label={`Square ${i + 1}${c.t ? `, ${c.t}` : c.tone ? `, ${c.tone}` : ""}`} aria-pressed={c.on} onClick={() => act((now) => def.tap!(now, i, Math.random))} className={cn(look(c, cols, def.tall), "outline-none focus-visible:ring-3 focus-visible:ring-ring/50")} style={{ background: c.bg }}>
                  <Inside c={c} />
                </button>
              ) : (
                <div key={i} className={look(c, cols, def.tall)} style={{ background: c.bg }}>
                  <Inside c={c} />
                </div>
              ),
            )}
          </div>
          {paused ? (
            <div className="absolute inset-0 flex items-center justify-center rounded-lg bg-background">
              <Button type="button" onClick={() => setPaused(false)}>
                <Play /> Play on
              </Button>
            </div>
          ) : null}
        </div>
        <div className="w-full max-w-sm space-y-3">
          {options.length && status === "going" ? (
            <div className="flex flex-wrap justify-center gap-1.5">
              {options.map((o, i) => (
                <button key={i} type="button" aria-label={o.t || o.tone} aria-pressed={o.on} onClick={() => act((now) => def.pick!(now, i, Math.random))} className={cn("h-11 min-w-11 rounded-lg px-3 font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50", options.length > 12 && "h-10 min-w-9 px-1.5", TONE[o.tone ?? "plain"], o.on && "ring-3 ring-primary")}>
                  {o.t}
                </button>
              ))}
            </div>
          ) : null}
          {over ? (
            <GameOver
              title={status === "won" ? "All found!" : "Finished"}
              onAgain={() => {
                told.current = false;
                open(0);
              }}
            >
              {def.end?.(s)} {def.score ? "" : `${level} solved.`}
            </GameOver>
          ) : status === "going" ? (
            <>
              {def.swipe ? <ArrowPad onMove={swipe} /> : null}
              {def.ms || def.score ? null : (
                <p className="text-center">
                  <Button type="button" variant="ghost" size="sm" onClick={() => setS(first)}>
                    <RotateCcw /> Start this one again
                  </Button>
                </p>
              )}
            </>
          ) : (
            <div role="status" className="flex flex-wrap items-center justify-center gap-3 rounded-xl border bg-muted/40 px-4 py-3 text-center">
              <p className="font-semibold">{status === "won" ? `Well done! ${solved} solved` : status === "draw" ? "A draw" : "No more moves"}</p>
              <Button type="button" onClick={() => (status === "won" ? open(level + 1) : status === "draw" ? open(level) : setS(first))}>
                {status === "won" ? "Next one" : "Try again"}
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const look = (c: Cell, cols: number, tall?: boolean) => cn("relative flex items-center justify-center overflow-hidden rounded-md leading-none font-bold", tall ? "aspect-[1/2] border-2 border-t-0 bg-card" : "aspect-square", c.bg ? "" : tall ? "" : TONE[c.tone ?? "gone"], c.small ? "text-xs sm:text-sm" : cols === 1 ? "text-5xl" : cols < 4 ? "text-3xl" : cols < 7 ? "text-2xl" : "text-base md:group-data-full/game:text-2xl", c.on && "ring-3 ring-primary");

function Inside({ c }: { c: Cell }) {
  if (c.stack)
    return (
      <span className="absolute inset-x-1 bottom-1 flex h-[92%] flex-col-reverse items-center gap-0.5">
        {c.stack.map((p, i) => (
          <span key={i} className={cn("rounded-sm", TONE[p.tone], p.w ? "h-[12%]" : "h-[24%]")} style={{ width: `${(p.w ?? 1) * 100}%` }} />
        ))}
      </span>
    );
  if (c.pipe)
    return (
      <svg viewBox="0 0 20 20" className="size-full text-primary" aria-hidden>
        {[[10, 0], [20, 10], [10, 20], [0, 10]].map(([x, y], k) => (c.pipe! & (1 << k) ? <line key={k} x1={10} y1={10} x2={x} y2={y} stroke="currentColor" strokeWidth={5} /> : null))}
        <circle cx={10} cy={10} r={3.5} fill="currentColor" />
      </svg>
    );
  return <>{c.t}</>;
}
