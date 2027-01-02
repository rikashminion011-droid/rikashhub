"use client";

import { Bookmark, BookmarkCheck, ChevronLeft, ChevronRight, ListTree, Loader2, Lock, LockOpen, Maximize, MessagesSquare, Minimize, NotebookPen, Pause, Play, Settings2, SkipBack, SkipForward, TimerReset, Trash2, Type, Volume2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { textareaClass } from "@/features/life/components/fields";
import { cn } from "@/lib/utils";
import { addMarkAction, openPageAction, removeMarkAction, saveJournalAction, setRuleAction, tickAction } from "../actions";
import { playAmbient } from "../ambient";
import { FONT_INFO, TICK_SECONDS, chapterAt, chapterTitle, type Book, type Look, type Mark, type ReadData, type ReadingSettings, type Rule } from "../model";
import type { OpenPage } from "../server/service";
import { hush, speak } from "../speech";
import { sentences } from "../text";
import { Choices, lost } from "./bits";
import { CloseDialog, type NextTime } from "./close-dialog";
import { PageText } from "./page-text";
import { PlanDialog } from "./plan-dialog";
import { LookSettings, UnlockSettings, VoiceSettings } from "./settings-parts";
import { Talk } from "./talk";
import { useReadingSettings } from "./use-settings";
import { useCanSpeak } from "./use-voice";
import { WordMenu, type Picked } from "./word-menu";

const PAPER: Record<Look, CSSProperties> = {
  app: { backgroundColor: "var(--background)", color: "var(--foreground)" },
  light: { backgroundColor: "#fffdf8", color: "#26221c" },
  sepia: { backgroundColor: "#f3e9d2", color: "#4a3823" },
  dark: { backgroundColor: "#15141a", color: "#d8d5df" },
};
type PanelName = "talk" | "contents" | "look" | "voice" | "unlock" | null;
type Sleep = { kind: "off" } | { kind: "page" } | { kind: "chapter" } | { kind: "at"; time: number };
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.ceil(s % 60) % 60).padStart(2, "0")}`;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** With no touch, key or scroll for this long (or twice the page's time), you have walked away. */
const AWAY_SECONDS = 90;

/** The book, full screen: one page at a time, the next one opening as the plan says. */
export function Reader({ book, first, marks: known, settings: saved, next, rule: startRule }: { book: Book; first: OpenPage; marks: Mark[]; settings: ReadingSettings; next: NextTime; /** The plan it has, or would start with. */ rule: Rule }) {
  const router = useRouter();
  const { id: bookId, data } = book;
  const [settings, change] = useReadingSettings(saved);
  const [view, setView] = useState(first);
  const [rule, setRule] = useState(startRule);
  const [marks, setMarks] = useState(known);
  const [panel, setPanel] = useState<PanelName>(null);
  const [asking, setAsking] = useState(first.state.rule === null || saved.askAlways);
  const [closing, setClosing] = useState(false);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [quote, setQuote] = useState<{ text: string; n: number }>({ text: "", n: 0 });
  const [writing, setWriting] = useState<{ about: "note"; picked: Picked } | { about: "journal" } | null>(null);
  const [shownMark, setShownMark] = useState<Mark | null>(null);
  const [turning, setTurning] = useState(false);
  const [unlocked, setUnlocked] = useState<number | null>(null);
  const [away, setAway] = useState(false);
  const [full, setFull] = useState(false);
  const [session, setSession] = useState({ seconds: 0, pages: 0 });
  /** Seconds read on this page that the server does not know yet. */
  const [pending, setPending] = useState(0);
  const [atEnd, setAtEnd] = useState(false);

  const page = view.page;
  const done = useMemo(() => new Set(view.state.done), [view.state.done]);
  const isDone = done.has(page);
  const have = (view.state.spent[page] ?? 0) + pending;
  const left = isDone ? 0 : Math.max(0, view.need - have);
  const isLast = page >= data.pages - 1;
  const nextOpen = !isLast && page + 1 <= view.open.to;
  const scroller = useRef<HTMLDivElement>(null);
  const text = view.text;
  const said = useMemo(() => sentences(text), [text]);
  const here = useMemo(() => marks.filter((m) => m.data.page === page), [marks, page]);
  const bookmark = here.find((m) => m.data.type === "bookmark");
  const chapter = chapterTitle(data, page);

  // What the timers and the voice read, always as it is now.
  const now = useRef({ view, settings, pending, atEnd, isDone, nextOpen, left });
  useEffect(() => {
    now.current = { view, settings, pending, atEnd, isDone, nextOpen, left };
  });

  // ───────────────────────── Time read ─────────────────────────
  const sending = useRef<Promise<void> | null>(null);
  const flush = useCallback((): Promise<void> => {
    if (sending.current) return sending.current;
    const { view: v, pending: seconds, atEnd: end, isDone: was } = now.current;
    if (seconds <= 0 && (was || !end)) return Promise.resolve();
    const at = v.page;
    setPending(0);
    now.current.pending = 0;
    const job = tickAction({ bookId, page: at, seconds, atEnd: end })
      .catch(lost)
      .then((r) => {
        // Not saved: the time is sent again with the next report.
        if (!r.ok) return setPending((p) => p + seconds);
        const { tick } = r;
        setView((x) => ({ ...x, state: { ...x.state, done: tick.state.done, spent: tick.state.spent, seconds: tick.state.seconds, finishedAt: tick.state.finishedAt }, open: tick.open }));
        if (!tick.finished) return;
        setSession((s) => ({ ...s, pages: s.pages + 1 }));
        if (tick.bookDone) toast.success(`You finished ${data.title}. Well done!`, { duration: 8000 });
        else if (tick.open.to > v.open.to) setUnlocked(tick.open.to > at + 1 ? -1 : at + 1);
      })
      .finally(() => {
        sending.current = null;
      });
    sending.current = job;
    return job;
  }, [bookId, data.title]);

  const narrating = useRef(false);
  const touched = useRef(0);
  const scrolled = useRef(0);
  const blocked = asking || closing;
  useEffect(() => {
    if (blocked) return;
    touched.current = Date.now();
    let last = Date.now();
    const timer = setInterval(() => {
      const t = Date.now();
      // Timers are slowed down behind another window; the voice may still be reading there.
      const passed = Math.min(65, (t - last) / 1000);
      last = t;
      const height = scroller.current?.clientHeight ?? 800;
      const rushing = scrolled.current > height * 1.5 * Math.max(1, passed);
      scrolled.current = 0;
      const { view: v } = now.current;
      const idle = t - touched.current > Math.max(AWAY_SECONDS, v.need * 2) * 1000;
      const present = !document.hidden && document.hasFocus() && !idle;
      setAway(!present && !narrating.current);
      if ((!present && !narrating.current) || (rushing && !narrating.current)) return;
      const add = narrating.current ? passed : Math.min(passed, 2);
      setPending((p) => p + add);
      setSession((s) => ({ ...s, seconds: s.seconds + add }));
    }, 1000);
    const active = () => {
      touched.current = Date.now();
    };
    const hidden = () => document.hidden && void flush();
    const events = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"] as const;
    for (const e of events) window.addEventListener(e, active, { passive: true });
    document.addEventListener("visibilitychange", hidden);
    return () => {
      clearInterval(timer);
      for (const e of events) window.removeEventListener(e, active);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, [blocked, flush]);
  const ready = !isDone && atEnd && left <= 0;
  const due = pending >= TICK_SECONDS;
  useEffect(() => {
    if (ready || due) void flush();
  }, [ready, due, flush]);
  useEffect(() => () => void flush(), [flush]);

  // Whether the end of the page was seen; a page that fits the screen is seen at once.
  const look = useCallback(() => {
    const box = scroller.current;
    if (box && box.scrollTop + box.clientHeight >= box.scrollHeight - 60) setAtEnd(true);
  }, []);
  useEffect(() => {
    const box = scroller.current;
    if (!box || blocked) return;
    const sizes = new ResizeObserver(look);
    sizes.observe(box);
    const wait = setTimeout(look, 300);
    return () => {
      clearTimeout(wait);
      sizes.disconnect();
    };
  }, [look, page, blocked, settings.size, settings.spacing, settings.width, settings.font]);

  useEffect(() => {
    if (unlocked === null) return;
    const t = setTimeout(() => setUnlocked(null), 2600);
    return () => clearTimeout(t);
  }, [unlocked]);

  // ───────────────────────── Turning pages ─────────────────────────
  const show = useCallback((open: OpenPage) => {
    now.current = { ...now.current, view: open, pending: 0, atEnd: false, isDone: open.state.done.includes(open.page) };
    setPending(0);
    setAtEnd(false);
    setPicked(null);
    setView(open);
    scroller.current?.scrollTo({ top: 0 });
  }, []);
  const goTo = useCallback(
    async (to: number): Promise<OpenPage | null> => {
      setTurning(true);
      await flush();
      const r = await openPageAction({ bookId, page: to }).catch(lost);
      setTurning(false);
      if (!r.ok) {
        toast.error(r.error);
        return null;
      }
      show(r.open);
      return r.open;
    },
    [bookId, flush, show],
  );

  // ───────────────────────── Reading aloud ─────────────────────────
  const [speaking, setSpeaking] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [sleep, setSleep] = useState<Sleep>({ kind: "off" });
  const sleeping = useRef<Sleep>(sleep);
  useEffect(() => {
    sleeping.current = sleep;
  }, [sleep]);
  const run = useRef(0);
  const stop = useCallback(() => {
    run.current++;
    narrating.current = false;
    hush();
    setPlaying(false);
    setWaiting(false);
  }, []);
  useEffect(() => () => {
    run.current++;
    hush();
  }, []);
  const play = useCallback(
    async (from: number) => {
      const mine = ++run.current;
      const mineStill = () => run.current === mine;
      const stopped = () => {
        if (mineStill()) stop();
      };
      hush();
      narrating.current = true;
      setPlaying(true);
      setWaiting(false);
      let words = now.current.view.text;
      let at = from;
      try {
        for (;;) {
          const list = sentences(words);
          for (; at < list.length; at++) {
            const s = sleeping.current;
            if (s.kind === "at" && Date.now() >= s.time) {
              setSleep({ kind: "off" });
              return stopped();
            }
            setSpeaking(at);
            const ok = await speak(words.slice(list[at]!.start, list[at]!.end), now.current.settings);
            if (!mineStill()) return;
            if (!ok) return stopped();
          }
          // Heard to the end: the end was reached.
          setAtEnd(true);
          const { view: v } = now.current;
          const s = sleeping.current;
          const last = v.page >= data.pages - 1;
          if (s.kind === "page" || (s.kind === "chapter" && chapterAt(data, v.page + 1) !== chapterAt(data, v.page))) {
            setSleep({ kind: "off" });
            setSpeaking(null);
            return stopped();
          }
          if (last || !now.current.settings.autoTurn) {
            // The rest of the page's time goes on by itself.
            setSpeaking(null);
            return stopped();
          }
          setWaiting(true);
          for (let i = 0; !now.current.nextOpen && i < 1200; i++) {
            await pause(500);
            if (!mineStill()) return;
            // A portion ends here.
            if (now.current.isDone && !now.current.nextOpen) {
              setSpeaking(null);
              return stopped();
            }
          }
          const opened = await goTo(v.page + 1);
          if (!mineStill()) return;
          if (!opened) return stopped();
          setWaiting(false);
          words = opened.text;
          at = 0;
          await pause(400);
          if (!mineStill()) return;
        }
      } catch (error) {
        if (!mineStill()) return;
        toast.error((error as Error).message);
        stopped();
      }
    },
    [data, goTo, stop],
  );
  const turn = useCallback(
    async (by: 1 | -1) => {
      if (turning) return;
      const { view: v, nextOpen: open, left: rest, atEnd: seen } = now.current;
      if (by < 0 && v.page <= v.open.from) return;
      if (by > 0 && !open) {
        if (v.page >= data.pages - 1) return void toast("This is the last page.");
        if (now.current.isDone) return void toast("Your plan ends here. Change it to open more pages.");
        return void toast(rest > 0 ? `The next page opens after ${clock(rest)} more of reading.` : seen ? "Opening…" : "Read to the end of this page first.");
      }
      const aloud = narrating.current;
      stop();
      setSpeaking(null);
      if ((await goTo(v.page + by)) && aloud) void play(0);
    },
    [data.pages, goTo, play, stop, turning],
  );

  // ───────────────────────── Around the page ─────────────────────────
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (blocked || e.ctrlKey || e.metaKey || e.altKey || t.closest("input,textarea,select,[role=dialog],[role=radiogroup],[role=listbox]")) return;
      if (e.key === "ArrowRight") void turn(1);
      else if (e.key === "ArrowLeft") void turn(-1);
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [blocked, turn]);
  const { ambient } = settings;
  const sound = useRef<ReturnType<typeof playAmbient> | null>(null);
  useEffect(() => {
    if (ambient === "none" || blocked) return;
    const s = playAmbient(ambient, now.current.settings.ambientVolume);
    sound.current = s;
    return () => {
      sound.current = null;
      s.stop();
    };
  }, [ambient, blocked]);
  useEffect(() => sound.current?.setVolume(settings.ambientVolume), [settings.ambientVolume]);
  // The screen stays on while you read.
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let gone = false;
    const keep = async () => {
      if (document.hidden || !("wakeLock" in navigator)) return;
      const l = await navigator.wakeLock.request("screen").catch(() => null);
      if (gone) void l?.release();
      else lock = l;
    };
    void keep();
    document.addEventListener("visibilitychange", keep);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", keep);
      void lock?.release();
    };
  }, []);
  useEffect(() => {
    const changed = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", changed);
    return () => {
      document.removeEventListener("fullscreenchange", changed);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    };
  }, []);
  const swipe = useRef<{ x: number; y: number } | null>(null);

  async function leave() {
    stop();
    await flush();
    router.push("/reading");
  }
  function close() {
    stop();
    void flush();
    if (settings.askNext) setClosing(true);
    else void leave();
  }
  async function mark(m: Partial<ReadData<"read-mark">> & { type: ReadData<"read-mark">["type"] }, told?: string): Promise<boolean> {
    const r = await addMarkAction({ bookId, mark: { page, ...m } }).catch(lost);
    if (!r.ok) {
      toast.error(r.error);
      return false;
    }
    setMarks((x) => [...x, r.mark]);
    if (told) toast.success(told);
    return true;
  }
  async function unmark(m: Mark) {
    const r = await removeMarkAction({ id: m.id }).catch(lost);
    if (!r.ok) return void toast.error(r.error);
    setMarks((x) => x.filter((y) => y.id !== m.id));
  }
  const clear = useCallback(() => {
    window.getSelection()?.removeAllRanges();
    setPicked(null);
  }, []);
  const journal = (entry: Partial<ReadData<"read-journal">>) => saveJournalAction({ entry: { bookId, bookTitle: data.title, page, chapter, ...entry } }).catch(lost);
  const openMark = useCallback((m: Mark) => setShownMark(m), []);
  const fromSentence = useCallback((i: number) => void play(i), [play]);

  const aloudOn = useCanSpeak() && rule.aloud;
  const tool = "flex size-10 shrink-0 items-center justify-center rounded-lg hover:bg-current/10 disabled:opacity-35 [&_svg]:size-5";
  const toggle = (p: PanelName) => setPanel((x) => (x === p ? null : p));
  const ring = Math.min(1, have / view.need);

  return (
    <div className="fixed inset-0 z-[45] flex" style={PAPER[settings.look]}>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-0.5 border-b border-current/10 px-1.5 pt-[env(safe-area-inset-top)] sm:px-3">
          <button type="button" aria-label="Close book" title="Close book" onClick={close} className={tool}>
            <X />
          </button>
          <div className="min-w-0 flex-1 px-1">
            <h1 className="truncate text-sm font-semibold">{data.title}</h1>
            <p className="truncate text-xs opacity-65">{chapter}</p>
          </div>
          <button type="button" aria-label={bookmark ? "Remove the bookmark" : "Bookmark this page"} aria-pressed={!!bookmark} onClick={() => void (bookmark ? unmark(bookmark) : mark({ type: "bookmark", quote: text.slice(0, 120) }, "Bookmarked."))} className={tool}>
            {bookmark ? <BookmarkCheck className="text-primary" /> : <Bookmark />}
          </button>
          <button type="button" aria-label="Contents and marks" onClick={() => toggle("contents")} className={tool}>
            <ListTree />
          </button>
          <button type="button" aria-label="Write in the journal" onClick={() => setWriting({ about: "journal" })} className={tool}>
            <NotebookPen />
          </button>
          <button type="button" aria-label="Letters, colours and sound" onClick={() => toggle("look")} className={tool}>
            <Type />
          </button>
          <button type="button" aria-label="How pages open" onClick={() => toggle("unlock")} className={cn(tool, "max-sm:hidden")}>
            <Settings2 />
          </button>
          <button type="button" aria-label={full ? "Leave full screen" : "Full screen"} onClick={() => void (full ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch(() => undefined)} className={cn(tool, "max-sm:hidden")}>
            {full ? <Minimize /> : <Maximize />}
          </button>
          {rule.companion ? (
            <button type="button" aria-label="AI companion" aria-pressed={panel === "talk"} onClick={() => toggle("talk")} className={cn(tool, panel === "talk" && "bg-current/10")}>
              <MessagesSquare />
            </button>
          ) : null}
        </header>

        <div
          ref={scroller}
          tabIndex={0}
          aria-label={`Page ${page + 1}`}
          onScroll={(e) => {
            const top = e.currentTarget.scrollTop;
            scrolled.current += Math.abs(top - Number(e.currentTarget.dataset.top ?? top));
            e.currentTarget.dataset.top = String(top);
            touched.current = Date.now();
            if (picked) setPicked(null);
            look();
          }}
          onTouchStart={(e) => {
            swipe.current = e.touches.length === 1 ? { x: e.touches[0]!.clientX, y: e.touches[0]!.clientY } : null;
          }}
          onTouchEnd={(e) => {
            const from = swipe.current;
            const t = e.changedTouches[0];
            swipe.current = null;
            if (!from || !t || window.getSelection()?.isCollapsed === false) return;
            const x = t.clientX - from.x;
            if (Math.abs(x) > 80 && Math.abs(t.clientY - from.y) < Math.abs(x) * 0.5) void turn(x < 0 ? 1 : -1);
          }}
          onPointerDown={() => picked && setPicked(null)}
          className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain outline-none"
        >
          <article key={page} className="mx-auto animate-in px-5 py-8 duration-300 fade-in-0 slide-in-from-right-4 motion-reduce:animate-none sm:px-8 sm:py-12" style={{ fontFamily: FONT_INFO[settings.font].css, fontSize: settings.size, lineHeight: settings.spacing, maxWidth: `calc(${settings.width} * 0.52em + 4rem)` }}>
            {data.chapters.some((c) => c.page === page) && chapter ? <h2 className="mb-[1.2em] text-center text-[1.35em] leading-tight font-semibold">{chapter}</h2> : null}
            <PageText text={text} marks={here} speaking={speaking} onPick={setPicked} onMark={openMark} onSentence={aloudOn ? fromSentence : null} />
          </article>
        </div>

        {unlocked !== null ? (
          <div role="status" className="pointer-events-none absolute inset-x-0 bottom-28 z-10 flex justify-center">
            <p className="flex animate-in items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-lg duration-500 fade-in-0 zoom-in-75 slide-in-from-bottom-4">
              <LockOpen className="size-4 animate-in duration-700 spin-in-[-25deg]" aria-hidden /> {unlocked < 0 ? "More pages are open" : `Page ${unlocked + 1} is open`}
            </p>
          </div>
        ) : null}

        <footer className="border-t border-current/10 pb-[env(safe-area-inset-bottom)]">
          <div className="h-1 bg-current/10">
            <div className="h-full bg-primary transition-[width] duration-700" style={{ width: `${Math.round((done.size / data.pages) * 100)}%` }} />
          </div>
          {aloudOn ? (
            <div className="flex items-center justify-center gap-1 pt-1">
              <button type="button" aria-label="The sentence before" disabled={speaking === null} onClick={() => void play(Math.max(0, (speaking ?? 0) - 1))} className={tool}>
                <SkipBack />
              </button>
              <button type="button" aria-label={playing ? "Pause" : speaking === null ? "Read aloud" : "Go on reading aloud"} onClick={() => (playing ? stop() : void play(speaking !== null && speaking < said.length ? speaking : 0))} className="flex size-11 items-center justify-center rounded-full bg-primary text-primary-foreground hover:bg-primary/85">
                {waiting ? <Loader2 className="size-5 animate-spin" /> : playing ? <Pause className="size-5" /> : <Play className="size-5" />}
              </button>
              <button type="button" aria-label="The next sentence" disabled={speaking === null || speaking >= said.length - 1} onClick={() => void play((speaking ?? 0) + 1)} className={tool}>
                <SkipForward />
              </button>
              <button type="button" aria-label="Voice, speed and sleep timer" onClick={() => toggle("voice")} className={tool}>
                {sleep.kind === "off" ? <Volume2 /> : <TimerReset className="text-primary" />}
              </button>
              <span className="w-10 text-xs tabular-nums opacity-65">{settings.rate.toFixed(1)}×</span>
            </div>
          ) : null}
          <div className="flex items-center justify-between gap-2 px-2 py-1">
            <button type="button" aria-label="The page before" disabled={page <= view.open.from || turning} onClick={() => void turn(-1)} className={tool}>
              <ChevronLeft />
            </button>
            <p className="min-w-0 text-center text-xs leading-tight" aria-live="off">
              <span className="font-medium tabular-nums">
                Page {page + 1} of {data.pages}
              </span>
              <span className="block truncate opacity-65">
                {isDone ? (nextOpen || isLast ? "Read" : "The plan ends here") : away ? "Paused: touch the page to go on" : left > 0 ? `${clock(left)} of reading left` : atEnd ? "Opening…" : "Read to the end of the page"}
              </span>
            </p>
            <button type="button" aria-label={nextOpen ? "The next page" : "The next page is locked"} disabled={turning} onClick={() => void turn(1)} className={cn(tool, "relative")}>
              {turning ? <Loader2 className="animate-spin" /> : nextOpen ? <ChevronRight className={cn(isDone && "text-primary")} /> : <Lock className="!size-4 opacity-70" />}
              {nextOpen || isDone ? null : (
                <svg viewBox="0 0 40 40" className="absolute inset-0 !size-10 -rotate-90" aria-hidden>
                  <circle cx="20" cy="20" r="17" fill="none" stroke="currentColor" strokeOpacity="0.15" strokeWidth="3" />
                  <circle cx="20" cy="20" r="17" fill="none" stroke="var(--primary)" strokeWidth="3" strokeLinecap="round" strokeDasharray={`${ring * 106.8} 106.8`} className="transition-[stroke-dasharray] duration-700" />
                </svg>
              )}
            </button>
          </div>
        </footer>
      </div>

      {panel ? (
        <Side title={{ talk: "AI companion", contents: "Contents and marks", look: "The page", voice: "Read aloud", unlock: "How pages open" }[panel]} onClose={() => setPanel(null)}>
          {panel === "talk" ? <Talk key={quote.n} book={{ id: bookId, title: data.title }} settings={settings} change={change} quote={quote.text} place={page} onSpeaking={stop} className="flex-1" /> : null}
          {panel === "contents" ? <Contents book={book} page={page} open={view.open} marks={marks} onGo={(p) => {
            stop();
            setSpeaking(null);
            setPanel(null);
            void goTo(p);
          }} onRemove={(m) => void unmark(m)} /> : null}
          {panel === "look" ? (
            <Inside>
              <LookSettings s={settings} change={change} quiet />
              <Button variant="outline" className="w-full sm:hidden" onClick={() => setPanel("unlock")}>
                How pages open
              </Button>
            </Inside>
          ) : null}
          {panel === "voice" ? (
            <Inside>
              <div className="space-y-1.5">
                <p className="text-sm">Sleep timer: stop reading</p>
                <div className="flex flex-wrap gap-1.5">
                  {([["Off", { kind: "off" }], ["End of page", { kind: "page" }], ["End of chapter", { kind: "chapter" }], ...[5, 15, 30, 60].map((m) => [`${m} min`, m] as const)] as const).map(([label, v]) => {
                    const on = typeof v === "number" ? false : sleep.kind === v.kind;
                    return (
                      <button key={label} type="button" aria-pressed={on} onClick={() => setSleep(typeof v === "number" ? { kind: "at", time: Date.now() + v * 60_000 } : (v as Sleep))} className={cn("h-9 rounded-full border px-3 text-sm", on ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}>
                        {label}
                      </button>
                    );
                  })}
                </div>
                {sleep.kind === "at" ? <p className="text-xs text-muted-foreground">It stops at {new Date(sleep.time).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.</p> : null}
              </div>
              <VoiceSettings s={settings} change={change} />
              <p className="text-xs text-muted-foreground">A change is heard from the next sentence. Double-tap a sentence while it reads to go on from there.</p>
            </Inside>
          ) : null}
          {panel === "unlock" ? (
            <Inside>
              <Button className="w-full" onClick={() => {
                setPanel(null);
                stop();
                setAsking(true);
              }}>
                Change the plan of this book
              </Button>
              <p className="text-xs text-muted-foreground">Below are your settings for all books. The plan above them is what a new book starts with.</p>
              <UnlockSettings s={settings} change={change} />
            </Inside>
          ) : null}
        </Side>
      ) : null}

      {picked ? (
        <WordMenu
          key={`${picked.start}-${picked.end}`}
          picked={picked}
          settings={settings}
          bookTitle={data.title}
          page={page}
          canAsk={rule.companion}
          onClose={clear}
          onAsk={(t) => {
            setQuote((q) => ({ text: t, n: q.n + 1 }));
            setPanel("talk");
            clear();
          }}
          onHighlight={() => {
            void mark({ type: "highlight", start: picked.start, end: picked.end, quote: picked.text.slice(0, 2000) });
            clear();
          }}
          onNote={() => {
            setWriting({ about: "note", picked });
            clear();
          }}
          onQuote={() => {
            void journal({ type: "quote", text: picked.text }).then((r) => (r.ok ? toast.success("Kept in your journal.") : toast.error(r.error)));
            clear();
          }}
        />
      ) : null}
      {writing ? (
        <WriteDialog
          about={writing.about}
          quote={writing.about === "note" ? writing.picked.text : null}
          chapter={chapter}
          onClose={() => setWriting(null)}
          onSave={async (type, words) => {
            if (writing.about === "note") {
              const { start, end, text: t } = writing.picked;
              if (await mark({ type: "note", start, end, quote: t.slice(0, 2000), note: words }, "Note added.")) setWriting(null);
              return null;
            }
            const r = await journal({ type, text: words });
            if (!r.ok) return r.error;
            toast.success("Kept in your journal.");
            setWriting(null);
            return null;
          }}
        />
      ) : null}
      {shownMark ? (
        <Dialog open onOpenChange={(o) => !o && setShownMark(null)}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>{shownMark.data.type === "note" ? "Your note" : "Highlight"}</DialogTitle>
              <DialogDescription className="line-clamp-4">“{shownMark.data.quote}”</DialogDescription>
            </DialogHeader>
            {shownMark.data.note ? <p className="text-sm whitespace-pre-wrap">{shownMark.data.note}</p> : null}
            <DialogFooter>
              <Button variant="destructive" onClick={() => {
                void unmark(shownMark);
                setShownMark(null);
              }}>
                <Trash2 /> Remove
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
      {asking ? (
        <PlanDialog
          title={data.title}
          pages={data.pages}
          rule={rule}
          onClose={() => (view.state.rule === null ? router.push("/reading") : setAsking(false))}
          onSave={async (r) => {
            await flush();
            const done = await setRuleAction({ bookId, rule: r }).catch(lost);
            if (!done.ok) return done.error;
            setRule(r);
            show(done.open);
            if (!r.companion) setPanel((p) => (p === "talk" ? null : p));
            setAsking(false);
            return null;
          }}
        />
      ) : null}
      {closing ? <CloseDialog bookId={bookId} title={data.title} summary={`This time you read for ${Math.max(1, Math.round(session.seconds / 60))} min${session.pages ? ` and finished ${session.pages} page${session.pages === 1 ? "" : "s"}` : ""}.`} next={next} onStay={() => setClosing(false)} onLeave={() => void leave()} /> : null}
    </div>
  );
}

/** Beside the page on a wide screen, over it on a phone. In the app's own colours. */
function Side({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <aside aria-label={title} className="flex w-96 shrink-0 animate-in flex-col border-l bg-background text-foreground duration-200 slide-in-from-right-8 max-lg:absolute max-lg:inset-y-0 max-lg:right-0 max-lg:z-20 max-lg:w-full max-lg:shadow-xl sm:max-lg:w-96">
      <div className="flex h-[calc(2.75rem+env(safe-area-inset-top))] shrink-0 items-center gap-2 border-b px-3 pt-[env(safe-area-inset-top)]">
        <h2 className="flex-1 text-sm font-semibold">{title}</h2>
        <Button size="icon" variant="ghost" aria-label="Close" onClick={onClose}>
          <X />
        </Button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
    </aside>
  );
}
const Inside = ({ children }: { children: ReactNode }) => <div className="space-y-4 overflow-y-auto p-3 pb-8">{children}</div>;

function Contents({ book, page, open, marks, onGo, onRemove }: { book: Book; page: number; open: { from: number; to: number }; marks: Mark[]; onGo: (page: number) => void; onRemove: (m: Mark) => void }) {
  const at = chapterAt(book.data, page);
  const can = (p: number) => p >= open.from && p <= open.to;
  const mine = [...marks].sort((a, b) => a.data.page - b.data.page || a.data.start - b.data.start);
  return (
    <Inside>
      {mine.length ? (
        <section>
          <h3 className="mb-1 text-xs font-medium text-muted-foreground">Your marks</h3>
          <ul className="divide-y rounded-xl border text-sm">
            {mine.map((m) => (
              <li key={m.id} className="flex items-start">
                <button type="button" disabled={!can(m.data.page)} onClick={() => onGo(m.data.page)} className="min-w-0 flex-1 px-3 py-2 text-left hover:bg-muted disabled:opacity-50">
                  <span className="text-xs text-muted-foreground">
                    {m.data.type === "bookmark" ? "Bookmark" : m.data.type === "note" ? "Note" : "Highlight"} · page {m.data.page + 1}
                  </span>
                  <span className="line-clamp-2">{m.data.quote}</span>
                  {m.data.note ? <span className="line-clamp-2 text-muted-foreground">{m.data.note}</span> : null}
                </button>
                <button type="button" aria-label={`Remove the mark on page ${m.data.page + 1}`} onClick={() => onRemove(m)} className="flex size-10 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted">
                  <Trash2 className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section>
        <h3 className="mb-1 text-xs font-medium text-muted-foreground">Chapters</h3>
        <ul className="divide-y rounded-xl border text-sm">
          {book.data.chapters.map((c, i) => (
            <li key={`${c.page}-${i}`}>
              <button type="button" disabled={!can(c.page)} aria-current={i === at ? "true" : undefined} onClick={() => onGo(c.page)} className={cn("flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-muted disabled:opacity-60", i === at && "font-semibold text-primary")}>
                {/* A chapter's name can give the story away, so it shows when it opens. */}
                <span className="min-w-0 flex-1 truncate">{c.page <= open.to ? c.title : `Chapter ${i + 1}`}</span>
                {can(c.page) ? <span className="text-xs text-muted-foreground tabular-nums">{c.page + 1}</span> : <Lock className="size-3.5" aria-label="Locked" />}
              </button>
            </li>
          ))}
        </ul>
      </section>
    </Inside>
  );
}

function WriteDialog({ about, quote, chapter, onClose, onSave }: { about: "note" | "journal"; quote: string | null; chapter: string; onClose: () => void; onSave: (type: "thought" | "reflection", text: string) => Promise<string | null> }) {
  const [type, setType] = useState<"thought" | "reflection">("thought");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!text.trim()) return setError("Write something first.");
            setBusy(true);
            const failed = await onSave(type, text.trim());
            setBusy(false);
            setError(failed);
          }}
        >
          <DialogHeader>
            <DialogTitle>{about === "note" ? "Add a note" : "Write in your journal"}</DialogTitle>
            {quote || chapter ? <DialogDescription className="line-clamp-3">{quote ? `“${quote}”` : chapter}</DialogDescription> : null}
          </DialogHeader>
          {about === "journal" ? <Choices label="Kind" value={type} onChange={setType} options={[{ id: "thought", label: "A thought" }, { id: "reflection", label: "About this chapter" }]} /> : null}
          <textarea autoFocus aria-label="Your words" rows={5} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} className={textareaClass} />
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button type="submit" disabled={busy}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
