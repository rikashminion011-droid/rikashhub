"use client";

import { ArrowLeft, BookA, Brain, Calculator, Eye, Gamepad2, Globe, Hourglass, Maximize, Minimize, Puzzle, RotateCw, Search, Shuffle, Swords, Volume2, VolumeX, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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
import { MoreGame, isWide } from "../games/more/more-game";
import { PAUSE } from "../games/shared";
import type { GameKind } from "../games/more/catalog";
import { GAMES, GAME_INFO, KINDS, applyOutbox, clock, wordOver, wordToday, type BreakData, type GameId, type WordState } from "../model";
import { fillScreen, leaveFullScreen } from "../full-screen";
import { playSound, setSoundOn, soundOn, subscribeSound } from "../sound";
import { adopt, breakText, flushBreak, readLocal, subscribeBreak, updateOutbox } from "../store";

const ICON: Record<GameKind, LucideIcon> = { Numbers: Calculator, Words: BookA, "General knowledge": Globe, "Sharp eyes": Eye, Memory: Brain, Puzzles: Puzzle, "Against the computer": Swords, "Fast hands": Gamepad2 };
/** Their points go up by themselves, so only every tenth is heard. */
const BY_TIME: readonly GameId[] = ["dodge", "hop", "runner", "flip"];
const SAVE_EVERY_MS = 20_000;

/**
 * The Break page. Play as long as you like: after the minutes set in Settings it says so, with a notification or a pop-up that asks
 * whether to stop or play on. Time counts only while a game is open and the page is in view. With `account` it saves there; without (the copy kept for no internet) it waits in this browser.
 */
export function BreakView({ account }: { account: { userId: string; data: BreakData; alert: "NOTIFY" | "POPUP"; save: (raw: unknown) => Promise<LifeResult<{ data: BreakData }>> } | null }) {
  const text = useSyncExternalStore(subscribeBreak, breakText, () => null);
  const [today, setToday] = useState(account?.data.date ?? "");
  const [open, setOpen] = useState<GameId | null>(null);
  /** An open game fills the screen until it is made small. */
  const [full, setFull] = useState(true);
  const sound = useSyncExternalStore(subscribeSound, soundOn, () => true);
  const [find, setFind] = useState("");
  const [kind, setKind] = useState<GameKind | "">("");
  /** The score of a game not finished yet. */
  const live = useRef(0);

  const local = useMemo(() => readLocal(text), [text]);
  // Before this browser's copy is this account's, the figures the page came with are shown.
  const mine = !account || local.userId === account.userId;
  const data = mine ? applyOutbox(local.data, local.outbox, today) : account.data;
  const alertBy = account?.alert ?? "POPUP";
  /** Seconds played since the last time it spoke up, and how many it waits for. */
  const played = useRef(0);
  const [wait, setWait] = useState<number | null>(null);
  const waitSeconds = (wait ?? data.limitMinutes) * 60;
  const [asking, setAsking] = useState(false);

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
  const play = (game: GameId) => {
    playSound("good");
    // The phone's Back button then closes the game instead of leaving the page.
    window.history.pushState(null, "", window.location.href);
    setOpen(game);
    setFull(true);
    void fillScreen(isWide(game));
  };
  const close = () => window.history.back();
  const resize = () => {
    setFull(!full);
    void (full ? leaveFullScreen() : fillScreen(!!open && isWide(open)));
  };
  /** Points already made in an unfinished game still count. */
  const closed = useCallback(() => {
    if (open && live.current > 0) record(open, live.current);
    live.current = 0;
    setOpen(null);
    void leaveFullScreen();
    if (userId && save) void flushBreak(userId, save);
  }, [open, record, save, userId]);
  useEffect(() => {
    if (!open) return;
    // Left with Esc or the browser's own way: the game goes back into the page.
    const change = () => !document.fullscreenElement && setFull(false);
    window.addEventListener("popstate", closed);
    document.addEventListener("fullscreenchange", change);
    return () => {
      window.removeEventListener("popstate", closed);
      document.removeEventListener("fullscreenchange", change);
    };
  }, [open, closed]);
  useEffect(() => {
    const leave = () => void leaveFullScreen();
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      leave();
    };
  }, []);

  // The clock: one second at a time while a game is open. It also notices midnight, when the time starts again.
  useEffect(() => {
    const tick = () => {
      const day = istDateOf(new Date());
      setToday(day);
      if (!open || document.visibilityState !== "visible") return;
      if (asking) return;
      updateOutbox((o) => ({ ...o, seconds: { ...o.seconds, [day]: (o.seconds[day] ?? 0) + 1 } }));
      played.current += 1;
      if (played.current < waitSeconds) return;
      const minutes = Math.round(played.current / 60);
      played.current = 0;
      setWait(null);
      if (alertBy === "POPUP") {
        window.dispatchEvent(new Event(PAUSE));
        return setAsking(true);
      }
      toast(`You have played for ${minutes} minutes.`, { description: "A good time to stop." });
      notify(minutes);
    };
    const first = setTimeout(() => setToday(istDateOf(new Date())), 0);
    const t = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [open, asking, alertBy, waitSeconds]);

  const onResult = useCallback(
    (score: number) => {
      if (!open) return;
      playSound("end");
      record(open, score);
    },
    [open, record],
  );
  const onLive = useCallback(
    (score: number) => {
      const each = open && BY_TIME.includes(open) ? 10 : 1;
      if (Math.floor(score / each) > Math.floor(live.current / each)) playSound("good");
      live.current = score;
    },
    [open],
  );
  function guessed(next: WordState) {
    updateOutbox((o) => ({ ...o, word: next }));
    if (wordOver(next)) record("word", next.streak);
  }

  const word = wordToday(data.word, today);
  const shown = GAMES.filter((g) => (!kind || GAME_INFO[g].kind === kind) && `${GAME_INFO[g].name} ${GAME_INFO[g].blurb}`.toLowerCase().includes(find.trim().toLowerCase()));
  const playOn = (minutes: number) => {
    setWait(minutes);
    setAsking(false);
  };

  return (
    <>
      {/* On a phone an open game gets the whole screen, so its board and buttons fit together. */}
      <div className={cn(open && "hidden md:block")}>
        <PageHeader title="Break" description="A short game instead of scrolling. Play as long as you like." />
      </div>
      <div className={cn("flex items-center gap-3 rounded-xl border bg-card px-3 py-2", open ? "mb-2 md:mb-4" : "mb-4")}>
        <Hourglass className="size-4 shrink-0 text-primary" aria-hidden />
        <p role="timer" className="text-sm font-medium tabular-nums">
          {clock(data.seconds)} <span className="font-normal text-muted-foreground">played today</span>
        </p>
      </div>

      {open ? (
        <section
          ref={intoView}
          aria-label={GAME_INFO[open].name}
          data-full={full || undefined}
          className={cn(
            "group/game",
            full
              ? "fixed inset-0 z-50 flex flex-col overflow-y-auto overscroll-contain bg-background pt-[env(safe-area-inset-top)] pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.5rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))] [--above:8rem] [--board:72rem] landscape:max-lg:[--above:3.75rem]"
              : "scroll-mt-16 rounded-2xl border bg-card p-3 sm:p-5",
          )}
        >
          <div className={cn("flex shrink-0 items-center gap-2", full ? "h-12" : "mb-2 md:mb-3")}>
            <Button variant="ghost" size="sm" className="h-10" onClick={close}>
              <ArrowLeft /> Games
            </Button>
            <h2 className="min-w-0 flex-1 truncate text-center font-semibold">{GAME_INFO[open].name}</h2>
            <span className="min-w-16 text-right text-xs text-muted-foreground tabular-nums">{bestText(data, open)}</span>
            <Button variant="ghost" size="icon" className="size-10" aria-pressed={sound} aria-label={sound ? "Turn the sound off" : "Turn the sound on"} title={sound ? "Sound is on" : "Sound is off"} onClick={() => setSoundOn(!sound)}>
              {sound ? <Volume2 /> : <VolumeX />}
            </Button>
            <Button variant="ghost" size="icon" className="size-10" aria-label={full ? "Leave full screen" : "Full screen"} title={full ? "Leave full screen" : "Full screen"} onClick={resize}>
              {full ? <Minimize /> : <Maximize />}
            </Button>
          </div>
          {isWide(open) ? (
            <p className="mb-2 flex items-center justify-center gap-1.5 text-sm text-muted-foreground pointer-fine:hidden landscape:hidden">
              <RotateCw className="size-4" aria-hidden /> Turn your phone sideways for a bigger picture.
            </p>
          ) : null}
          <div className={cn(full && "my-auto w-full")} onClick={(e) => e.target instanceof Element && e.target.closest("button") && playSound("tap")}>
          {open === "sprout" ? <GameSprout onResult={onResult} onLive={onLive} /> : null}
          {open === "2048" ? <Game2048 onResult={onResult} onLive={onLive} /> : null}
          {open === "memory" ? <GameMemory onResult={onResult} /> : null}
          {open === "snake" ? <GameSnake onResult={onResult} onLive={onLive} /> : null}
          {open === "tictactoe" ? <GameTicTacToe onResult={onResult} /> : null}
          {open === "word" ? <GameWord round={word} onGuess={guessed} /> : null}
          {open === "math" ? <GameMath onResult={onResult} onLive={onLive} /> : null}
          <MoreGame key={open} id={open} onResult={onResult} onLive={onLive} />
          </div>
        </section>
      ) : (
        <div className="space-y-4">
          <div className="flex gap-2">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input type="search" aria-label="Find a game" placeholder={`Find one of ${GAMES.length} games`} value={find} onChange={(e) => setFind(e.target.value)} className="h-11 pl-9" />
            </div>
            <Button type="button" className="h-11" disabled={shown.length === 0} onClick={() => play(shown[Math.floor(Math.random() * shown.length)]!)}>
              <Shuffle /> Any game
            </Button>
          </div>
          <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" role="group" aria-label="Kind of game">
            {(["", ...KINDS] as const).map((k) => (
              <Button key={k} type="button" size="sm" variant={kind === k ? "default" : "outline"} aria-pressed={kind === k} className="h-9 shrink-0 rounded-full" onClick={() => setKind(k)}>
                {k || "All"}
              </Button>
            ))}
          </div>
          {shown.length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground">No game with that name.</p> : null}
          {KINDS.map((k) => {
            const games = shown.filter((g) => GAME_INFO[g].kind === k);
            const Icon = ICON[k];
            return games.length ? (
              <section key={k} aria-label={k}>
                <h2 className="mb-2 flex items-center gap-2 font-semibold">
                  <Icon className="size-4 text-primary" aria-hidden /> {k} <span className="text-sm font-normal text-muted-foreground">{games.length}</span>
                </h2>
                <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                  {games.map((g) => (
                    <li key={g}>
                      <button type="button" onClick={() => play(g)} className="flex h-full w-full flex-col gap-1 rounded-xl border bg-card p-3 text-left outline-none transition-colors hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/50">
                        <span className="text-sm font-semibold">{GAME_INFO[g].name}</span>
                        <span className="flex-1 text-xs text-muted-foreground">{GAME_INFO[g].blurb}</span>
                        <span className="text-xs font-medium tabular-nums">{g === "word" && wordOver(word) ? "Played today" : bestText(data, g) || "Not played yet"}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null;
          })}
        </div>
      )}

      <Dialog open={asking} onOpenChange={(o) => !o && playOn(data.limitMinutes)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Still playing?</DialogTitle>
            <DialogDescription>You have played for {clock(data.seconds)} today. Stop here, or play on for a while?</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-3 gap-2">
            {[5, 10, 15].map((m) => (
              <Button key={m} variant="outline" className="h-11" onClick={() => playOn(m)}>
                {m} min more
              </Button>
            ))}
            <Button
              className="col-span-3 h-11"
              onClick={() => {
                setAsking(false);
                close();
              }}
            >
              Stop playing
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** A phone held sideways shows little: the game goes to the top of the screen. */
const intoView = (el: HTMLElement | null) => el?.scrollIntoView({ block: "start" });

const bestText = (data: BreakData, game: GameId) => {
  const best = data.games[game]?.best;
  return best === null || best === undefined ? "" : `Best: ${GAME_INFO[game].best(best)}`;
};

/** The browser's own notification, where it has been allowed (Settings, Reminders). */
function notify(minutes: number) {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  try {
    new Notification("Break", { body: `You have played for ${minutes} minutes. A good time to stop.`, tag: "break" });
  } catch {
    // Some browsers allow notifications only from a service worker; the message on the page still shows.
  }
}
