"use client";

import { ArrowLeft, ArrowRight, ArrowUp, Droplet, Leaf, Play, RotateCcw, Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { PAUSE, type GameProps } from "./shared";
import { GARDEN_NAMES, LEAVES, ROWS, STEP, enterGarden, step, type Happening, type Keys, type Run } from "./sprout";
import { cameraFor, draw } from "./sprout-art";

const KEYS: Record<string, keyof Keys> = { ArrowLeft: "left", a: "left", A: "left", ArrowRight: "right", d: "right", D: "right", ArrowUp: "jump", w: "jump", W: "jump", " ": "jump" };
/** Each sound: notes (Hz) one after another, and how long each lasts. */
const SOUND: Partial<Record<Happening, readonly [readonly number[], number]>> = { jump: [[330, 440], 0.05], drop: [[1180, 1570], 0.05], spring: [[260, 390, 620], 0.06], hurt: [[240, 160], 0.11], lantern: [[523, 659], 0.1], goal: [[440, 554, 659, 880], 0.11], over: [[330, 262, 196], 0.16] };

type Phase = "ready" | "playing" | "paused" | "goal" | "over" | "finished";

/**
 * Garden Run: run and jump through five gardens (the rules are in sprout.ts, the drawing in sprout-art.ts). On a phone
 * there are buttons to hold: under the picture when it is upright, on both sides of it when it is held sideways.
 */
export function GameSprout({ onResult, onLive }: GameProps) {
  const [phase, setPhase] = useState<Phase>("ready");
  const [hud, setHud] = useState({ level: 0, score: 0, leaves: LEAVES });
  const [sound, setSound] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const run = useRef<Run | null>(null);
  const keys = useRef<Keys>({ left: false, right: false, jump: false });
  const audio = useRef<AudioContext | null>(null);

  useEffect(() => {
    const el = canvas.current;
    const c = el?.getContext("2d");
    if (!el || !c) return;
    run.current ??= enterGarden(0);
    const view = { cols: 12, tile: 30, camera: 0, time: 0 };
    const paint = () => {
      if (!run.current) return;
      view.camera = cameraFor(run.current, view.cols);
      draw(c, run.current, view);
    };
    // As sharp as the screen, and always ten tiles high.
    const size = new ResizeObserver(() => {
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      el.width = Math.round(el.clientWidth * ratio);
      el.height = Math.round(el.clientHeight * ratio);
      view.tile = el.height / ROWS;
      view.cols = el.width / view.tile;
      paint();
    });
    size.observe(el);
    if (phase !== "playing") return () => size.disconnect();

    const play = (what: Happening) => {
      const notes = SOUND[what];
      const ctx = audio.current;
      if (!sound || !ctx || !notes) return;
      notes[0].forEach((hz, i) => {
        const at = ctx.currentTime + i * notes[1];
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = "triangle";
        o.frequency.value = hz;
        g.gain.setValueAtTime(0.12, at);
        g.gain.exponentialRampToValueAtTime(0.0001, at + notes[1] * 1.6);
        o.connect(g).connect(ctx.destination);
        o.start(at);
        o.stop(at + notes[1] * 1.7);
      });
    };

    let frame = 0;
    let last = performance.now();
    let behind = 0;
    const loop = (now: number) => {
      const r = run.current!;
      // Steps of the same length on every screen; after a hiccup it carries on from where it was.
      behind += Math.min(0.1, (now - last) / 1000);
      last = now;
      const happened: Happening[] = [];
      for (; behind >= STEP; behind -= STEP) {
        happened.push(...step(r, keys.current));
        view.time += STEP;
      }
      paint();
      if (happened.length > 0) {
        happened.forEach(play);
        setHud({ level: r.level, score: r.score, leaves: r.leaves });
        onLive?.(r.score);
        if (r.status !== "playing") {
          const finished = r.status === "goal" && r.level === GARDEN_NAMES.length - 1;
          setPhase(finished ? "finished" : r.status);
          if (finished || r.status === "over") onResult(r.score);
          return;
        }
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);

    const release = () => {
      keys.current = { left: false, right: false, jump: false };
    };
    const onKey = (e: KeyboardEvent) => {
      const key = KEYS[e.key];
      if (!key || e.ctrlKey || e.metaKey || e.altKey) return;
      // Also stops Space from pressing the button that has the focus.
      e.preventDefault();
      keys.current[key] = e.type === "keydown";
    };
    const pause = () => {
      release();
      setPhase("paused");
    };
    const hidden = () => document.visibilityState === "hidden" && pause();
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    window.addEventListener("blur", pause);
    window.addEventListener(PAUSE, pause);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      cancelAnimationFrame(frame);
      size.disconnect();
      release();
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      window.removeEventListener("blur", pause);
      window.removeEventListener(PAUSE, pause);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, [phase, sound, onResult, onLive]);

  useEffect(() => () => void audio.current?.close(), []);

  function begin() {
    const r = run.current;
    if (phase === "goal" && r) run.current = enterGarden(r.level + 1, { score: r.score, leaves: Math.min(LEAVES, r.leaves + 1) });
    else if (phase !== "paused") run.current = enterGarden(0);
    const now = run.current!;
    setHud({ level: now.level, score: now.score, leaves: now.leaves });
    setPhase("playing");
    canvas.current?.scrollIntoView({ block: "center" });
  }
  function toggleSound() {
    // Browsers only allow sound after a press, so it starts here.
    if (!sound) audio.current ??= new AudioContext();
    setSound(!sound);
  }

  const hold = (key: keyof Keys) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      keys.current[key] = true;
    },
    onPointerUp: () => {
      keys.current[key] = false;
    },
    onPointerCancel: () => {
      keys.current[key] = false;
    },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });
  const pad = "flex size-16 touch-none items-center justify-center rounded-2xl border-2 bg-muted text-foreground select-none active:bg-primary active:text-primary-foreground [-webkit-touch-callout:none] [&_svg]:size-7";

  const message = {
    ready: { title: "Garden Run", text: "Help Pip gather the dewdrops, mind the embers and brambles, and reach the glasshouse. Jump again in the air to go higher.", button: "Start" },
    paused: { title: "Paused", text: GARDEN_NAMES[hud.level]!, button: "Carry on" },
    goal: { title: `${GARDEN_NAMES[hud.level]} done`, text: `${hud.score} points. Next: ${GARDEN_NAMES[hud.level + 1] ?? ""}.`, button: "Next garden" },
    over: { title: "Out of leaves", text: `${hud.score} points. You reached garden ${hud.level + 1} of ${GARDEN_NAMES.length}.`, button: "Play again" },
    finished: { title: "All five gardens done!", text: `${hud.score} points.`, button: "Play again" },
    playing: null,
  }[phase];

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3 text-sm tabular-nums">
        <span className="flex gap-0.5" role="img" aria-label={`${hud.leaves} of ${LEAVES} leaves left`}>
          {Array.from({ length: LEAVES }, (_, i) => (
            <Leaf key={i} className={cn("size-5", i < hud.leaves ? "fill-emerald-500 text-emerald-700" : "text-muted-foreground/40")} aria-hidden />
          ))}
        </span>
        <span className="flex items-center gap-1 font-semibold">
          <Droplet className="size-4 fill-sky-500 text-sky-600" aria-hidden /> {hud.score}
        </span>
        <span className="min-w-0 flex-1 truncate text-right text-muted-foreground">
          {hud.level + 1}/{GARDEN_NAMES.length} {GARDEN_NAMES[hud.level]}
        </span>
        <Button type="button" variant="ghost" className="size-10" aria-pressed={sound} aria-label={sound ? "Turn the sound off" : "Turn the sound on"} onClick={toggleSound}>
          {sound ? <Volume2 /> : <VolumeX />}
        </Button>
      </div>

      <div className="grid grid-cols-2 items-end gap-3 pointer-coarse:landscape:grid-cols-[auto_minmax(0,1fr)_auto]">
        <div className="relative col-span-2 mx-auto w-full max-w-[min(48rem,115dvh)] overflow-hidden rounded-xl border pointer-coarse:landscape:col-span-1 pointer-coarse:landscape:col-start-2 pointer-coarse:landscape:row-start-1">
          <canvas ref={canvas} role="img" aria-label="Garden Run" className="block aspect-[6/5] w-full touch-none select-none sm:aspect-[8/5]" />
          {message ? (
            <div role="status" className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/45 p-4 text-center text-white">
              <p className="text-xl font-bold">{message.title}</p>
              <p className="max-w-sm text-sm">{message.text}</p>
              <Button type="button" size="lg" className="mt-1 h-11 px-5" onClick={begin}>
                {phase === "over" || phase === "finished" ? <RotateCcw /> : <Play />} {message.button}
              </Button>
            </div>
          ) : null}
        </div>
        <div className="flex gap-3 pointer-fine:hidden pointer-coarse:landscape:col-start-1 pointer-coarse:landscape:row-start-1 pointer-coarse:landscape:flex-col-reverse">
          <button type="button" aria-label="Left" className={pad} {...hold("left")}>
            <ArrowLeft />
          </button>
          <button type="button" aria-label="Right" className={pad} {...hold("right")}>
            <ArrowRight />
          </button>
        </div>
        <button type="button" aria-label="Jump" className={cn(pad, "w-24 justify-self-end pointer-fine:hidden pointer-coarse:landscape:col-start-3 pointer-coarse:landscape:row-start-1 pointer-coarse:landscape:h-24 pointer-coarse:landscape:w-16")} {...hold("jump")}>
          <ArrowUp />
        </button>
      </div>
      <p className="text-center text-xs text-muted-foreground pointer-coarse:hidden">Arrow keys or A and D to run. Space or the up arrow to jump, and again in the air.</p>
    </div>
  );
}
