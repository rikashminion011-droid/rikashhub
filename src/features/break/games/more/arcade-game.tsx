"use client";

import { Play as PlayIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { playSound } from "../../sound";
import { GameOver, PAUSE, type GameProps } from "../shared";
import { ARCADE, H, W, WIDE, begin, type ArcadeDef, type ArcadeId, type Input, type Play } from "./arcade";

/** Runs a moving game: a finger, the mouse or the keyboard, and a picture drawn about 60 times a second. */
export function ArcadeGame({ id, onResult, onLive }: GameProps & { id: ArcadeId }) {
  const def: ArcadeDef = ARCADE[id];
  const w = def.wide ? WIDE : W;
  const canvas = useRef<HTMLCanvasElement>(null);
  const play = useRef<Play | null>(null);
  const input = useRef<Input>({ x: W / 2, y: H / 2, down: false, tap: false });
  const [phase, setPhase] = useState<"ready" | "going" | "paused" | "over">("ready");
  const [score, setScore] = useState(0);

  const paint = useCallback(() => {
    const g = canvas.current?.getContext("2d");
    if (!g || !play.current) return;
    g.setTransform(2, 0, 0, 2, 0, 0);
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = def.sky;
    g.fillRect(0, 0, w, H);
    def.draw(g, play.current);
  }, [def, w]);
  useEffect(() => {
    play.current = begin(def, Math.random);
    paint();
  }, [def, paint]);

  useEffect(() => {
    if (phase !== "going") return;
    let frame = 0;
    let last = performance.now();
    let shown = play.current!.score;
    let lives = play.current!.lives;
    const turn = (now: number) => {
      const s = play.current!;
      // After a hiccup it goes on from where it was, never in one big jump.
      const dt = Math.min(0.033, Math.max(0, (now - last) / 1000));
      last = now;
      s.time += dt;
      if (input.current.tap) playSound(def.wide ? "jump" : "tap");
      const fell = (s.me.vy ?? 0) > 0;
      def.step(s, dt, input.current, Math.random);
      if (id === "hop" && fell && s.me.vy! < 0) playSound("jump");
      if (s.lives < lives) playSound("bad");
      lives = s.lives;
      input.current.tap = false;
      paint();
      if (s.score !== shown) {
        shown = s.score;
        setScore(shown);
        onLive?.(shown);
      }
      if (s.over) {
        setPhase("over");
        onResult(s.score);
      } else frame = requestAnimationFrame(turn);
    };
    frame = requestAnimationFrame(turn);
    return () => cancelAnimationFrame(frame);
  }, [phase, id, def, paint, onResult, onLive]);

  useEffect(() => {
    const stop = () => setPhase((p) => (p === "going" ? "paused" : p));
    const hide = () => document.visibilityState === "hidden" && stop();
    const held = new Set<string>();
    const key = (e: KeyboardEvent) => {
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", " "].includes(e.key) || (e.target instanceof HTMLElement && e.target.closest("button, input, [role=dialog]"))) return;
      e.preventDefault();
      if (e.type === "keyup") held.delete(e.key);
      else held.add(e.key);
      const press = held.has(" ") || held.has("ArrowUp");
      if (e.type === "keydown" && !e.repeat && press) input.current.tap = true;
      input.current.down = press;
    };
    const glide = setInterval(() => {
      const way = (held.has("ArrowRight") ? 1 : 0) - (held.has("ArrowLeft") ? 1 : 0);
      if (way) input.current.x = Math.max(0, Math.min(w, input.current.x + way * 9));
    }, 16);
    window.addEventListener(PAUSE, stop);
    window.addEventListener("keydown", key);
    window.addEventListener("keyup", key);
    document.addEventListener("visibilitychange", hide);
    return () => {
      clearInterval(glide);
      window.removeEventListener(PAUSE, stop);
      window.removeEventListener("keydown", key);
      window.removeEventListener("keyup", key);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [w]);

  function point(e: React.PointerEvent<HTMLCanvasElement>, press?: boolean) {
    const b = e.currentTarget.getBoundingClientRect();
    input.current.x = ((e.clientX - b.left) / b.width) * w;
    input.current.y = ((e.clientY - b.top) / b.height) * H;
    if (press === undefined) return;
    input.current.down = press;
    if (press) {
      input.current.tap = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
  }
  function start() {
    play.current = begin(def, Math.random);
    input.current = { x: W / 2, y: H / 2, down: false, tap: false };
    setScore(0);
    setPhase("going");
  }

  return (
    <div className="space-y-3">
      <p className={cn("mx-auto max-w-md text-center text-sm text-muted-foreground", def.wide && "landscape:max-lg:hidden")}>
        {def.how} <span className="font-semibold text-foreground tabular-nums">{score}</span>
      </p>
      <div className="relative mx-auto" style={{ width: def.wide ? `min(var(--board, 44rem), 100%, calc((100dvh - var(--above, 8rem)) * ${w / H}))` : `min(var(--board, 22rem), 100%, calc(72dvh * ${w / H}))` }}>
        <canvas ref={canvas} width={w * 2} height={H * 2} role="img" aria-label={`Game, ${score} points`} className="w-full touch-none rounded-2xl border-2 select-none" onPointerDown={(e) => point(e, true)} onPointerMove={(e) => point(e)} onPointerUp={(e) => point(e, false)} onPointerCancel={(e) => point(e, false)} />
        {/* A phone on its side has no room above the picture. */}
        {def.wide ? <span className="pointer-events-none absolute top-2 left-3 hidden rounded-full bg-black/50 px-2.5 py-0.5 text-sm font-semibold text-white tabular-nums landscape:max-lg:block">{score}</span> : null}
        {phase === "ready" || phase === "paused" ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
            {def.wide ? <p className="hidden max-w-sm rounded-lg bg-black/60 px-3 py-1.5 text-center text-sm text-white landscape:max-lg:block">{def.how}</p> : null}
            <Button type="button" size="lg" className="shadow-lg" onClick={phase === "ready" ? start : () => setPhase("going")}>
              <PlayIcon /> {phase === "ready" ? "Start" : "Play on"}
            </Button>
          </div>
        ) : null}
        {phase === "over" ? (
          <div className="absolute inset-x-2 top-1/3 rounded-xl bg-background shadow-lg">
            <GameOver title="Game over" onAgain={start}>
              {score} points.
            </GameOver>
          </div>
        ) : null}
      </div>
    </div>
  );
}
