"use client";

import { ArrowLeft, Brain, CircleCheck, Grid3x3, Hash, Hourglass, LayoutGrid, SpellCheck, Sprout, Worm, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import type { LifeResult } from "@/features/life/result";
import { istDateOf } from "@/features/quick-pay/datetime";
import { cn } from "@/lib/utils";
import { Game2048 } from "../games/game-2048";
import { GameMath } from "../games/game-math";
import { GameMemory } from "../games/game-memory";
import { GameSnake } from "../games/game-snake";
import { GameSprout } from "../games/game-sprout";
import { GameTicTacToe } from "../games/game-tictactoe";
import { GameWord } from "../games/game-word";
import { GAMES, GAME_INFO, applyOutbox, clock, wordOver, wordToday, type BreakData, type GameId, type WordState } from "../model";
import { adopt, breakText, flushBreak, readLocal, subscribeBreak, updateOutbox } from "../store";

const ICON: Record<GameId, LucideIcon> = { sprout: Sprout, "2048": LayoutGrid, memory: Brain, snake: Worm, tictactoe: Grid3x3, word: SpellCheck, math: Hash };
const SAVE_EVERY_MS = 20_000;

/**
 * The Break page. The day's time runs only while a game is open and the page is in view; when it is used up the game closes and
 * your open tasks are shown. With `account` it saves there; without (the copy kept for no internet) it waits in this browser.
 */
export function BreakView({ account }: { account: { userId: string; data: BreakData; tasks: string[]; save: (raw: unknown) => Promise<LifeResult<{ data: BreakData }>> } | null }) {
  const text = useSyncExternalStore(subscribeBreak, breakText, () => null);
  const [today, setToday] = useState(account?.data.date ?? "");
  const [open, setOpen] = useState<GameId | null>(null);
  /** The score of a game not finished yet. */
  const live = useRef(0);

  const local = useMemo(() => readLocal(text), [text]);
  // Before this browser's copy is this account's, the figures the page came with are shown.
  const mine = !account || local.userId === account.userId;
  const data = mine ? applyOutbox(local.data, local.outbox, today) : account.data;
  const left = data.limitMinutes * 60 - data.seconds;
  const timeUp = left <= 0;

  const userId = account?.userId;
  const save = account?.save;
  const initial = account?.data;
  useEffect(() => {
    if (!userId || !save || !initial) return;
    adopt(userId, initial);
    const flush = () => void flushBreak(userId, save);
    flush();
    const t = setInterval(flush, SAVE_EVERY_MS);
    const leaving = () => document.visibilityState === "hidden" && flush();
    window.addEventListener("online", flush);
    document.addEventListener("visibilitychange", leaving);
    // Keeps the no-internet copy of the games up to date.
    void navigator.serviceWorker?.ready.then((r) => r.active?.postMessage("keep-games")).catch(() => {});
    return () => {
      clearInterval(t);
      window.removeEventListener("online", flush);
      document.removeEventListener("visibilitychange", leaving);
      flush();
    };
  }, [userId, save, initial]);

  const record = useCallback((game: GameId, score: number) => {
    live.current = 0;
    updateOutbox((o) => ({ ...o, results: [...o.results, { game, score }].slice(-500) }));
  }, []);
  /** Closes the game; points already made in an unfinished one still count. */
  const close = useCallback(() => {
    if (open && live.current > 0) record(open, live.current);
    live.current = 0;
    setOpen(null);
    if (userId && save) void flushBreak(userId, save);
  }, [open, record, save, userId]);

  // The clock: one second at a time while a game is open. It also notices midnight, when the time starts again.
  useEffect(() => {
    const tick = () => {
      const day = istDateOf(new Date());
      setToday(day);
      if (!open || document.visibilityState !== "visible") return;
      if (timeUp) return close();
      updateOutbox((o) => ({ ...o, seconds: { ...o.seconds, [day]: (o.seconds[day] ?? 0) + 1 } }));
    };
    const first = setTimeout(() => setToday(istDateOf(new Date())), 0);
    const t = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [open, timeUp, close]);

  const onResult = useCallback((score: number) => open && record(open, score), [open, record]);
  const onLive = useCallback((score: number) => {
    live.current = score;
  }, []);
  function guessed(next: WordState) {
    updateOutbox((o) => ({ ...o, word: next }));
    if (wordOver(next)) record("word", next.streak);
  }

  const word = wordToday(data.word, today);
  const used = Math.min(100, (data.seconds / (data.limitMinutes * 60)) * 100);

  return (
    <>
      {/* On a phone an open game gets the whole screen, so its board and buttons fit together. */}
      <div className={cn(open && !timeUp && "hidden md:block")}>
        <PageHeader title="Break" description="A short game instead of scrolling. The clock runs only while a game is open." />
      </div>
      <div className={cn("flex items-center gap-3 rounded-xl border bg-card px-3 py-2", open ? "mb-2 md:mb-4" : "mb-4")}>
        <Hourglass className={cn("size-4 shrink-0", timeUp ? "text-red-600" : "text-primary")} aria-hidden />
        <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-muted">
          <div className={cn("h-full rounded-full", timeUp ? "bg-red-500" : used > 80 ? "bg-amber-500" : "bg-emerald-500")} style={{ width: `${used}%` }} />
        </div>
        <p role="timer" className="shrink-0 text-sm font-medium tabular-nums">
          {timeUp ? "Time is up" : `${clock(left)} left`}
          <span className="hidden text-muted-foreground sm:inline"> of {data.limitMinutes} min today</span>
        </p>
      </div>

      {timeUp ? (
        <TimeUp tasks={account?.tasks ?? null} online={!!account} />
      ) : open ? (
        <section aria-label={GAME_INFO[open].name} className="rounded-2xl border bg-card p-3 sm:p-5">
          <div className="mb-2 flex items-center gap-2 md:mb-3">
            <Button variant="ghost" size="sm" className="h-10" onClick={close}>
              <ArrowLeft /> Games
            </Button>
            <h2 className="min-w-0 flex-1 truncate text-center font-semibold">{GAME_INFO[open].name}</h2>
            <span className="min-w-16 text-right text-xs text-muted-foreground tabular-nums">{bestText(data, open)}</span>
          </div>
          {open === "sprout" ? <GameSprout onResult={onResult} onLive={onLive} /> : null}
          {open === "2048" ? <Game2048 onResult={onResult} onLive={onLive} /> : null}
          {open === "memory" ? <GameMemory onResult={onResult} /> : null}
          {open === "snake" ? <GameSnake onResult={onResult} onLive={onLive} /> : null}
          {open === "tictactoe" ? <GameTicTacToe onResult={onResult} /> : null}
          {open === "word" ? <GameWord round={word} onGuess={guessed} /> : null}
          {open === "math" ? <GameMath onResult={onResult} onLive={onLive} /> : null}
        </section>
      ) : (
        <ul className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          {GAMES.map((g) => {
            const Icon = ICON[g];
            const done = g === "word" && wordOver(word);
            return (
              <li key={g}>
                <button type="button" onClick={() => setOpen(g)} className="flex h-full w-full flex-col gap-2 rounded-2xl border bg-card p-3 text-left outline-none transition-colors hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/50 sm:p-4">
                  <span className="flex size-10 items-center justify-center rounded-xl bg-primary/15 text-primary">
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <span className="font-semibold">{GAME_INFO[g].name}</span>
                  <span className="flex-1 text-xs text-muted-foreground">{GAME_INFO[g].blurb}</span>
                  <span className="text-xs font-medium tabular-nums">{done ? "Played today" : bestText(data, g) || "Not played yet"}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

const bestText = (data: BreakData, game: GameId) => {
  const best = data.games[game]?.best;
  return best === null || best === undefined ? "" : `Best: ${GAME_INFO[game].best(best)}`;
};

function TimeUp({ tasks, online }: { tasks: string[] | null; online: boolean }) {
  return (
    <section role="status" className="rounded-2xl border bg-card p-6 text-center">
      <CircleCheck className="mx-auto size-10 text-emerald-600" aria-hidden />
      <h2 className="mt-2 text-lg font-semibold">Break is over for today</h2>
      <p className="text-sm text-muted-foreground">Your scores are saved. Back to your day.</p>
      {tasks && tasks.length > 0 ? (
        <ul className="mx-auto mt-4 max-w-sm space-y-1.5 text-left text-sm" aria-label="Tasks still open today">
          {tasks.map((t, i) => (
            <li key={i} className="truncate rounded-lg border px-3 py-2">
              {t}
            </li>
          ))}
        </ul>
      ) : null}
      {online ? (
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <Button nativeButton={false} render={<Link href="/todo" />}>
            Go to my tasks
          </Button>
          <Button nativeButton={false} variant="outline" render={<Link href="/planner" />}>
            Open the planner
          </Button>
        </div>
      ) : null}
    </section>
  );
}
