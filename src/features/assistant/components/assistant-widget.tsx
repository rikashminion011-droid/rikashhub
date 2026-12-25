"use client";

import {
  Bot,
  Download,
  FileText,
  Loader2,
  RotateCcw,
  SendHorizontal,
  X,
} from "lucide-react";
import Link from "next/link";
import {
  Fragment,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { cn } from "@/lib/utils";
import {
  DEFAULT_POSITION,
  useAssistantChat,
  useAssistantPlace,
  type BotPosition,
  type ChatFile,
  type ChatMessage,
} from "../store";

const BUTTON = 56;
const EDGE = 8;
const SUGGESTIONS = [
  "How much did I spend this month?",
  "What were my biggest expenses last month?",
  "Make an Excel report of this month's transactions",
  "How did I sleep this week?",
  "How do I add a bulk transaction?",
];

/** True on a phone-width window, where the chat fills the lower screen. */
const NARROW = "(max-width: 639px)";
function useNarrow() {
  return useSyncExternalStore(
    (change) => {
      const mq = window.matchMedia(NARROW);
      mq.addEventListener("change", change);
      return () => mq.removeEventListener("change", change);
    },
    () => window.matchMedia(NARROW).matches,
    () => false,
  );
}

const newId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random()}`;

/** Keeps the button fully inside the window. */
/** On a phone the page footer sits at the bottom, so the button keeps above it. */
const footerSpace = () => (window.innerWidth < 768 && document.querySelector("[data-footer-nav]") ? 80 : 0);

function clamp(pos: BotPosition): BotPosition {
  if (typeof window === "undefined") return pos;
  return {
    right: Math.min(
      Math.max(EDGE, pos.right),
      window.innerWidth - BUTTON - EDGE,
    ),
    bottom: Math.min(
      Math.max(EDGE + footerSpace(), pos.bottom),
      window.innerHeight - BUTTON - EDGE,
    ),
  };
}

/**
 * The floating assistant: a round bot button that can be dragged anywhere (it stays where it is left), and a tap opens the
 * chat beside it. Shown or hidden from "Assistant" in the side menu.
 */
export function AssistantWidget({ defaultShown = false }: { /** Settings > General: whether the button shows on a device that has not chosen yet. */ defaultShown?: boolean }) {
  const { shown, open, pos, setShown, setOpen, setPos } = useAssistantPlace();
  const [ready, setReady] = useState(false);
  const drag = useRef<{
    x: number;
    y: number;
    start: BotPosition;
    moved: boolean;
  } | null>(null);
  const [live, setLive] = useState<BotPosition | null>(null);
  const narrow = useNarrow();

  // Read the saved place and conversation once the page has loaded.
  useEffect(() => {
    // A device that never chose follows Settings > General (Assistant off unless turned on there).
    const chose = typeof window !== "undefined" && window.localStorage.getItem("rikash-assistant") !== null;
    void Promise.all([
      useAssistantPlace.persist.rehydrate(),
      useAssistantChat.persist.rehydrate(),
    ]).then(() => {
      if (!chose) useAssistantPlace.getState().setShown(defaultShown);
      setReady(true);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read once, when the page opens
  }, []);

  // A smaller window (a phone turned, a window resized) never leaves the button outside it.
  useEffect(() => {
    const onResize = () => setPos(clamp(useAssistantPlace.getState().pos));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [setPos]);

  if (!ready || !shown) return null;
  const at = live ?? clamp(pos);

  return (
    <>
      {open ? (
        <ChatPanel
          at={at}
          onClose={() => setOpen(false)}
          onHide={() => setShown(false)}
        />
      ) : null}
      {/* On a phone the open chat covers the lower screen and has its own close button, so the bot button steps aside
          instead of sitting on top of the Send button. */}
      {open && narrow ? null : (
        <button
          type="button"
          aria-label={open ? "Close the assistant" : "Open the assistant"}
          aria-expanded={open}
          title="Assistant: tap to chat, drag to move"
          style={{
            right: at.right,
            bottom: at.bottom,
            width: BUTTON,
            height: BUTTON,
          }}
          className={cn(
            "fixed z-[60] flex touch-none items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg ring-4 ring-violet-600/20 outline-none select-none hover:bg-primary/85 focus-visible:ring-violet-400",
            live ? "cursor-grabbing" : "cursor-grab",
          )}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = {
              x: e.clientX,
              y: e.clientY,
              start: at,
              moved: false,
            };
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d) return;
            const dx = e.clientX - d.x;
            const dy = e.clientY - d.y;
            if (!d.moved && Math.hypot(dx, dy) < 6) return; // a tap, not a drag
            d.moved = true;
            setLive(
              clamp({ right: d.start.right - dx, bottom: d.start.bottom - dy }),
            );
          }}
          onPointerUp={() => {
            const d = drag.current;
            drag.current = null;
            if (d?.moved && live) setPos(live);
            else setOpen(!open);
            setLive(null);
          }}
          onPointerCancel={() => {
            drag.current = null;
            setLive(null);
          }}
          onKeyDown={(e) => {
            // Arrow keys move it too, for keyboards.
            const step = e.shiftKey ? 40 : 12;
            const move: Record<string, [number, number]> = {
              ArrowLeft: [step, 0],
              ArrowRight: [-step, 0],
              ArrowUp: [0, step],
              ArrowDown: [0, -step],
            };
            const m = move[e.key];
            if (!m) return;
            e.preventDefault();
            setPos(clamp({ right: at.right + m[0], bottom: at.bottom + m[1] }));
          }}
          onDoubleClick={() => setPos(DEFAULT_POSITION)}
        >
          {open ? (
            <X className="size-6" aria-hidden />
          ) : (
            <Bot className="size-7" aria-hidden />
          )}
        </button>
      )}
    </>
  );
}

/** Where the chat box goes: next to the button, on the side with more room. On a phone it fills the lower part of the screen. */
function panelStyle(at: BotPosition): React.CSSProperties {
  if (typeof window === "undefined" || window.innerWidth < 640) return {};
  const width = 400;
  const height = Math.min(600, window.innerHeight - 2 * EDGE);
  const buttonTop = window.innerHeight - at.bottom - BUTTON;
  const right = Math.min(
    Math.max(EDGE, at.right),
    window.innerWidth - width - EDGE,
  );
  // Above the button when there is room, otherwise below it, otherwise as high as fits.
  const above = buttonTop - 8 - height >= EDGE;
  const below = buttonTop + BUTTON + 8 + height <= window.innerHeight - EDGE;
  const bottom = above
    ? at.bottom + BUTTON + 8
    : below
      ? window.innerHeight - (buttonTop + BUTTON + 8) - height
      : EDGE;
  return { width, height, right, bottom };
}

function ChatPanel({
  at,
  onClose,
  onHide,
}: {
  at: BotPosition;
  onClose: () => void;
  onHide: () => void;
}) {
  const { messages, add, clear } = useAssistantChat();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    input.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  // Keep the newest message in view, also when its answer buttons or a table appear a moment later.
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const toBottom = () => el.scrollTo({ top: el.scrollHeight });
    toBottom();
    const watch = new ResizeObserver(toBottom);
    for (const child of Array.from(el.children)) watch.observe(child);
    return () => watch.disconnect();
  }, [messages.length, busy]);

  async function send(raw: string) {
    const content = raw.trim();
    if (!content || busy) return;
    setText("");
    const mine: ChatMessage = { id: newId(), role: "user", content };
    add(mine);
    setBusy(true);
    // Only the conversation's text goes back (no files, no error notes), newest 30 messages, starting with a question.
    const history = [...useAssistantChat.getState().messages]
      .filter((m) => !m.error)
      .slice(-30);
    while (history.length && history[0]!.role !== "user") history.shift();
    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: history.map((m) => ({
            role: m.role,
            content: m.content.slice(0, 8000),
          })),
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        reply?: string;
        files?: ChatFile[];
        choices?: string[];
        error?: string;
      } | null;
      if (!res.ok || !data?.reply)
        add({
          id: newId(),
          role: "assistant",
          content:
            data?.error ??
            "The assistant couldn't answer just now. Please try again.",
          error: true,
        });
      else
        add({
          id: newId(),
          role: "assistant",
          content: data.reply,
          files: data.files ?? [],
          choices: data.choices ?? [],
        });
    } catch {
      add({
        id: newId(),
        role: "assistant",
        content: "No connection. Check the internet and try again.",
        error: true,
      });
    } finally {
      setBusy(false);
      input.current?.focus();
    }
  }

  const lastQuestion = [...messages]
    .reverse()
    .find((m) => m.role === "user")?.content;

  return (
    <section
      role="dialog"
      aria-label="Assistant"
      style={panelStyle(at)}
      className="fixed inset-x-2 top-16 bottom-2 z-[60] flex flex-col overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-2xl sm:inset-auto"
    >
      <header className="flex items-center gap-2 border-b bg-primary px-3 py-2.5 text-primary-foreground">
        <Bot className="size-5" aria-hidden />
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold">Assistant</h2>
          <p className="truncate text-[11px] opacity-80">
            Ask about your records, reports or any page
          </p>
        </div>
        <button
          type="button"
          onClick={clear}
          disabled={busy || messages.length === 0}
          title="New chat"
          aria-label="Start a new chat"
          className="rounded-md p-1.5 hover:bg-current/15 disabled:opacity-40"
        >
          <RotateCcw className="size-4" aria-hidden />
        </button>
        <button
          type="button"
          onClick={onHide}
          title="Hide the bot button"
          aria-label="Hide the assistant button"
          className="rounded-md px-1.5 py-1 text-[11px] font-medium hover:bg-current/15"
        >
          Hide
        </button>
        <button
          type="button"
          onClick={onClose}
          title="Close"
          aria-label="Close the chat"
          className="rounded-md p-1.5 hover:bg-current/15"
        >
          <X className="size-4" aria-hidden />
        </button>
      </header>

      <div
        ref={list}
        className="flex-1 space-y-3 overflow-y-auto px-3 py-3"
        aria-live="polite"
      >
        {messages.length === 0 ? (
          <div className="space-y-3 py-2">
            <p className="text-sm text-muted-foreground">
              Hi! Ask me about your spending, food, debts, sleep, savings or
              tasks, ask how a page works, or ask for a report as Excel, PDF or
              CSV. If a question is broad, I&apos;ll ask a quick question first,
              with buttons to tap.
            </p>
            <div className="flex flex-wrap gap-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => void send(s)}
                  className="rounded-full border px-3 py-1.5 text-left text-xs hover:bg-muted"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m, i) => (
            <Bubble
              key={m.id}
              m={m}
              onChoose={
                i === messages.length - 1 && !busy
                  ? (c) => void send(c)
                  : undefined
              }
              onRetry={
                m.error && lastQuestion
                  ? () => void send(lastQuestion)
                  : undefined
              }
            />
          ))
        )}
        {busy ? (
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" aria-hidden /> Looking it
            up…
          </p>
        ) : null}
      </div>

      <form
        className="flex items-end gap-2 border-t p-2"
        onSubmit={(e) => {
          e.preventDefault();
          void send(text);
        }}
      >
        <textarea
          ref={input}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              void send(text);
            }
          }}
          rows={1}
          maxLength={4000}
          placeholder="Ask anything…"
          aria-label="Your question"
          className="max-h-32 min-h-10 flex-1 resize-none rounded-xl border border-input bg-background px-3 py-2 text-base outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:text-sm"
        />
        <button
          type="submit"
          disabled={busy || !text.trim()}
          aria-label="Send"
          className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground hover:bg-primary/85 disabled:opacity-40"
        >
          <SendHorizontal className="size-4" aria-hidden />
        </button>
      </form>
    </section>
  );
}

function Bubble({
  m,
  onRetry,
  onChoose,
}: {
  m: ChatMessage;
  onRetry?: () => void;
  /** Set on the latest reply only: its buttons send their words as the answer. */
  onChoose?: (choice: string) => void;
}) {
  const mine = m.role === "user";
  return (
    <div
      className={cn(
        "flex flex-col gap-1.5",
        mine ? "items-end" : "items-start",
      )}
    >
      <div
        className={cn(
          "max-w-[88%] min-w-0 space-y-2 rounded-2xl px-3 py-2 text-sm",
          mine
            ? "rounded-br-md bg-primary text-primary-foreground"
            : m.error
              ? "rounded-bl-md border border-amber-300 dark:border-amber-500/50 bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
              : "rounded-bl-md bg-muted",
        )}
      >
        {mine ? (
          <p className="whitespace-pre-wrap break-words">{m.content}</p>
        ) : (
          <Markdown text={m.content} />
        )}
        {m.files?.map((f) => (
          <FileChip key={f.name} file={f} />
        ))}
        {onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className="text-xs font-medium underline underline-offset-4"
          >
            Try again
          </button>
        ) : null}
      </div>
      {onChoose && m.choices?.length ? (
        <div className="flex max-w-[92%] flex-wrap gap-1.5">
          {m.choices.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => onChoose(c)}
              className="rounded-full border border-violet-300 bg-background px-3 py-1 text-left text-xs font-medium text-violet-700 hover:bg-violet-50 dark:border-violet-700 dark:text-violet-300 dark:hover:bg-violet-950/40"
            >
              {c}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function FileChip({ file }: { file: ChatFile }) {
  const download = () => {
    const bytes = Uint8Array.from(atob(file.base64), (c) => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: file.mime }));
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  const kb = Math.max(1, Math.round((file.base64.length * 3) / 4 / 1024));
  return (
    <div className="flex items-center gap-2 rounded-xl border bg-background p-2 text-foreground">
      <FileText className="size-5 shrink-0 text-violet-600 dark:text-violet-300" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-medium">{file.name}</p>
        <p className="text-[10px] text-muted-foreground">{kb} KB</p>
      </div>
      <button
        type="button"
        onClick={download}
        className="inline-flex items-center gap-1 rounded-lg bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/85"
      >
        <Download className="size-3.5" aria-hidden /> Download
      </button>
    </div>
  );
}

// ───────────────────────── A small, safe Markdown renderer ─────────────────────────
// Only what the replies use: **bold**, `code`, [links](/page) to the app's own pages, headings, bullet and numbered
// lists, and tables. Built from React elements, so nothing in a reply can run as HTML.

/** On a phone the chat covers the page, so following a link closes it. */
const closeOnPhone = () => {
  if (window.matchMedia(NARROW).matches)
    useAssistantPlace.getState().setOpen(false);
};

function inline(text: string): ReactNode[] {
  return text
    .split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(\/[^)\s]*\))/g)
    .map((part, i) => {
      const link = /^\[([^\]]+)\]\((\/[^)\s]*)\)$/.exec(part);
      if (link)
        return (
          <Link
            key={i}
            href={link[2]!}
            onClick={closeOnPhone}
            className="font-medium text-violet-700 underline underline-offset-2 dark:text-violet-300"
          >
            {link[1]}
          </Link>
        );
      return part.startsWith("**") && part.endsWith("**") && part.length > 4 ? (
        <strong key={i}>{part.slice(2, -2)}</strong>
      ) : part.startsWith("`") && part.endsWith("`") && part.length > 2 ? (
        <code key={i} className="rounded bg-background/70 px-1 text-[0.85em]">
          {part.slice(1, -1)}
        </code>
      ) : (
        <Fragment key={i}>{part}</Fragment>
      );
    });
}

function Markdown({ text }: { text: string }) {
  const lines = text.replace(/\r/g, "").split("\n");
  const out: ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (!line.trim()) {
      i++;
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(line)) {
      const rows: string[][] = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i]!)) {
        const cells = lines[i]!.trim()
          .slice(1, -1)
          .split("|")
          .map((c) => c.trim());
        if (!cells.every((c) => /^:?-{2,}:?$/.test(c))) rows.push(cells);
        i++;
      }
      const [head, ...body] = rows;
      out.push(
        <div key={out.length} className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            {head ? (
              <thead>
                <tr>
                  {head.map((c, j) => (
                    <th
                      key={j}
                      className="border-b px-1.5 py-1 text-left font-semibold"
                    >
                      {inline(c)}
                    </th>
                  ))}
                </tr>
              </thead>
            ) : null}
            <tbody>
              {body.map((r, k) => (
                <tr key={k}>
                  {r.map((c, j) => (
                    <td
                      key={j}
                      className="border-b border-border/50 px-1.5 py-1 tabular-nums"
                    >
                      {inline(c)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }
    if (/^\s*([-*•]|\d+[.)])\s+/.test(line)) {
      const numbered = /^\s*\d+[.)]\s+/.test(line);
      const items: string[] = [];
      while (i < lines.length && /^\s*([-*•]|\d+[.)])\s+/.test(lines[i]!)) {
        items.push(lines[i]!.replace(/^\s*([-*•]|\d+[.)])\s+/, ""));
        i++;
      }
      const List = numbered ? "ol" : "ul";
      out.push(
        <List
          key={out.length}
          className={cn(
            "space-y-0.5 pl-5",
            numbered ? "list-decimal" : "list-disc",
          )}
        >
          {items.map((it, k) => (
            <li key={k}>{inline(it)}</li>
          ))}
        </List>,
      );
      continue;
    }
    const heading = /^#{1,4}\s+(.*)$/.exec(line);
    out.push(
      heading ? (
        <p key={out.length} className="font-semibold">
          {inline(heading[1]!)}
        </p>
      ) : (
        <p key={out.length} className="break-words">
          {inline(line)}
        </p>
      ),
    );
    i++;
  }
  return <div className="space-y-2">{out}</div>;
}
