"use client";

import { Loader2, Mic, NotebookPen, Send, Square, Trash2, Volume2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/option-dialogs";
import { SearchSelect } from "@/components/shared/search-select";
import { Button } from "@/components/ui/button";
import { selectClass, textareaClass } from "@/features/life/components/fields";
import { cn } from "@/lib/utils";
import { clearTalkAction, sayAction, saveJournalAction, talkAction } from "../actions";
import { MODES, MODE_INFO, type Mode, type ReadingSettings, type Talk as Message } from "../model";
import type { Conversation } from "../server/companion";
import { hush, listen, speakAll } from "../speech";
import { lost } from "./bits";
import type { ChangeSettings } from "./use-settings";
import { useCanListen, useCanSpeak } from "./use-voice";

const STARTS = ["Summarise so far", "Explain this page", "What do you think of it?"];

/** The conversation about one book, by text or voice. `quote` is a passage to ask about. */
export function Talk({ book, settings, change, quote, place, onSpeaking, className }: { book: { id: string; title: string }; settings: ReadingSettings; change: ChangeSettings; quote?: string; /** Changes when another page is reached, so what it knows is read again. */ place?: number; /** Told before it uses the voice, so the book stops reading aloud. */ onSpeaking?: () => void; className?: string }) {
  const [about, setAbout] = useState<Conversation | null>(null);
  const [text, setText] = useState(quote ? `“${quote}”\nWhat does this mean here?` : "");
  const [sending, setSending] = useState<string | null>(null);
  const [hearing, setHearing] = useState<{ stop: () => void } | null>(null);
  const [saying, setSaying] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const alive = useRef(true);
  const voiced = useCanSpeak();
  const listens = useCanListen();
  const { mode } = settings;
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    let gone = false;
    void talkAction({ bookId: book.id, mode })
      .catch(lost)
      .then((r) => {
        if (gone) return;
        if (r.ok) setAbout({ talk: r.talk, opening: r.opening, page: r.page, knows: r.knows, smart: r.smart });
        else toast.error(r.error);
      });
    return () => {
      gone = true;
    };
  }, [book.id, mode, place]);
  const count = about?.talk.length ?? 0;
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [count, sending]);

  async function say(key: string, words: string) {
    if (saying === key) {
      hush();
      return setSaying(null);
    }
    onSpeaking?.();
    setSaying(key);
    try {
      await speakAll(words, { ...settings, style: "NATURAL" });
    } catch (error) {
      toast.error((error as Error).message);
    }
    if (alive.current) setSaying((s) => (s === key ? null : s));
  }
  async function send(words: string) {
    const message = words.trim();
    if (!message || sending) return;
    setSending(message);
    setText("");
    const r = await sayAction({ bookId: book.id, text: message, mode }).catch(lost);
    if (!alive.current) return;
    setSending(null);
    if (!r.ok) {
      setText(message);
      return void toast.error(r.error);
    }
    setAbout((a) => a && { ...a, smart: r.smart, talk: [...a.talk, ...r.talk] });
    if (settings.speakReplies) void say(r.talk.at(-1)!.id, r.talk.at(-1)!.data.text);
  }
  async function hear() {
    if (hearing) return hearing.stop();
    onSpeaking?.();
    hush();
    const l = listen((w) => alive.current && setText(w));
    setHearing(l);
    try {
      const words = await l.words;
      if (!alive.current) return;
      setHearing(null);
      if (words) {
        setText(words);
        await send(words);
      }
    } catch (error) {
      if (!alive.current) return;
      setHearing(null);
      toast.error((error as Error).message);
    }
  }
  async function keep(m: Message) {
    const r = await saveJournalAction({ entry: { type: "talk", text: m.data.text, bookId: book.id, bookTitle: book.title, page: m.data.page } }).catch(lost);
    if (r.ok) toast.success("Kept in your journal.");
    else toast.error(r.error);
  }

  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      <div className="flex items-center gap-2 border-b p-2">
        <SearchSelect aria-label="Kind of conversation" value={mode} onChange={(e) => change({ mode: e.target.value as Mode })} className={cn(selectClass, "max-w-44")}>
          {MODES.map((m) => (
            <option key={m} value={m}>
              {MODE_INFO[m].label}
            </option>
          ))}
        </SearchSelect>
        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{about ? `Up to page ${about.knows + 1}` : ""}</span>
        {voiced ? (
          <Button size="icon" variant={settings.speakReplies ? "default" : "ghost"} aria-pressed={settings.speakReplies} aria-label="Say its answers aloud" title="Say its answers aloud" onClick={() => change({ speakReplies: !settings.speakReplies })}>
            <Volume2 />
          </Button>
        ) : null}
        {count ? (
          <Button size="icon" variant="ghost" aria-label="Delete this conversation" onClick={() => setClearing(true)}>
            <Trash2 />
          </Button>
        ) : null}
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3" aria-live="polite">
        {!about ? <Loader2 className="mx-auto size-5 animate-spin" aria-label="Opening the conversation" /> : null}
        {about && !about.smart ? <p className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">This is the free companion. It answers with lines from your book and simple rules, so it cannot truly debate. Real AI conversation needs a paid Claude key on this site.</p> : null}
        {about?.talk.map((m) => {
          const mine = m.data.role === "user";
          return (
            <div key={m.id} className={cn("flex flex-col", mine ? "items-end" : "items-start")}>
              <div className={cn("max-w-[88%] rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap", mine ? "rounded-br-sm bg-primary text-primary-foreground" : "rounded-bl-sm bg-muted")}>{m.data.text}</div>
              {mine ? null : (
                <div className="flex">
                  {voiced ? (
                    <button type="button" aria-label={saying === m.id ? "Stop" : "Hear this answer"} onClick={() => void say(m.id, m.data.text)} className="flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted">
                      {saying === m.id ? <Square className="size-3.5" /> : <Volume2 className="size-3.5" />}
                    </button>
                  ) : null}
                  <button type="button" aria-label="Keep this answer in the journal" onClick={() => void keep(m)} className="flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted">
                    <NotebookPen className="size-3.5" />
                  </button>
                </div>
              )}
              {m.data.fixes.length ? (
                <div className="mt-1 max-w-[88%] space-y-1 rounded-xl border border-emerald-600/30 bg-emerald-500/10 px-3 py-2 text-xs">
                  <p className="font-medium">A better way to say it</p>
                  {m.data.fixes.map((f) => (
                    <p key={f.said}>
                      <s className="text-muted-foreground">{f.said}</s> → <b>{f.better}</b>
                      <span className="block text-muted-foreground">{f.why}</span>
                    </p>
                  ))}
                </div>
              ) : null}
            </div>
          );
        })}
        {about && !sending && about.talk.at(-1)?.data.page !== about.page ? <p className="max-w-[88%] rounded-2xl rounded-bl-sm border border-dashed px-3 py-2 text-sm">{about.opening}</p> : null}
        {sending ? (
          <>
            <div className="ml-auto w-fit max-w-[88%] rounded-2xl rounded-br-sm bg-primary px-3 py-2 text-sm whitespace-pre-wrap text-primary-foreground opacity-70">{sending}</div>
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Thinking…
            </p>
          </>
        ) : null}
        <div ref={end} />
      </div>
      <div className="space-y-2 border-t p-2">
        <div className="flex flex-wrap gap-1.5">
          {STARTS.map((s) => (
            <button key={s} type="button" disabled={!!sending} onClick={() => void send(s)} className="h-8 shrink-0 rounded-full border px-3 text-xs hover:bg-muted">
              {s}
            </button>
          ))}
        </div>
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void send(text);
          }}
        >
          <textarea aria-label="Your message" rows={2} maxLength={4000} placeholder={hearing ? "Listening…" : "Say what you think…"} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            void send(text);
          }} className={cn(textareaClass, "min-h-11 flex-1 resize-none")} />
          {listens ? (
            <Button type="button" size="icon-lg" variant={hearing ? "destructive" : "outline"} aria-label={hearing ? "Stop listening" : "Talk"} disabled={!!sending} onClick={() => void hear()}>
              {hearing ? <Square /> : <Mic />}
            </Button>
          ) : null}
          <Button type="submit" size="icon-lg" aria-label="Send" disabled={!text.trim() || !!sending}>
            <Send />
          </Button>
        </form>
      </div>
      {clearing ? (
        <ConfirmDialog open onOpenChange={setClearing} title="Delete this conversation?" description="Everything you and the companion said about this book is removed. What you kept in the journal stays." confirmLabel="Delete" onConfirm={async () => {
          const r = await clearTalkAction({ bookId: book.id }).catch(lost);
          if (!r.ok) return r.error;
          setAbout((a) => a && { ...a, talk: [] });
          return null;
        }} />
      ) : null}
    </div>
  );
}
