"use client";

import { BookmarkPlus, Check, Highlighter, Loader2, MessagesSquare, Quote, StickyNote, Volume2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { lookUpAction, saveWordAction } from "../actions";
import type { ReadingSettings } from "../model";
import type { Meaning } from "../server/lookup";
import { speak } from "../speech";
import { lost } from "./bits";
import { useCanSpeak } from "./use-voice";

export interface Picked {
  text: string;
  /** Its place in the page's text. */
  start: number;
  end: number;
  /** Where it is on the screen. */
  box: { left: number; top: number; bottom: number; width: number };
}

/** What floats beside selected words: their meaning, Tamil, sound and examples, and what can be done with them. */
export function WordMenu({ picked, settings, bookTitle, page, canAsk, onAsk, onHighlight, onNote, onQuote, onClose }: { picked: Picked; settings: ReadingSettings; bookTitle: string; page: number; canAsk: boolean; onAsk: (text: string) => void; onHighlight: () => void; onNote: () => void; onQuote: () => void; onClose: () => void }) {
  const [found, setFound] = useState<Meaning | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const voiced = useCanSpeak();
  const { text } = picked;
  useEffect(() => {
    let gone = false;
    // The selection may still be growing under the finger.
    const wait = setTimeout(() => {
      void lookUpAction({ text })
        .catch(() => ({ ok: false as const, error: "No connection. Try again." }))
        .then((r) => {
          if (gone) return;
          if (r.ok) setFound(r.meaning);
          else setError(r.error);
        });
    }, 350);
    return () => {
      gone = true;
      clearTimeout(wait);
    };
  }, [text]);

  const width = Math.min(340, window.innerWidth - 16);
  const left = Math.min(window.innerWidth - width - 8, Math.max(8, picked.box.left + picked.box.width / 2 - width / 2));
  // Below the words where there is room: the phone's own copy bar sits above them.
  const below = window.innerHeight - picked.box.bottom > 260 || picked.box.top < 260;
  const room = Math.max(180, (below ? window.innerHeight - picked.box.bottom : picked.box.top) - 24);
  const tool = "flex h-10 min-w-10 flex-1 flex-col items-center justify-center rounded-lg text-[10px] hover:bg-muted [&_svg]:size-4";
  async function save() {
    if (!found) return;
    const r = await saveWordAction({ word: { word: found.word || found.text, meaning: found.meanings.map((m) => (m.part ? `(${m.part}) ${m.text}` : m.text)).join("\n").slice(0, 1000), simple: found.simple, tamil: found.tamil, phonetic: found.phonetic, synonyms: found.synonyms, antonyms: found.antonyms, examples: found.examples, bookTitle, page } }).catch(lost);
    if (!r.ok) return void toast.error(r.error);
    setSaved(true);
  }
  return (
    <div role="dialog" aria-label={`About “${text.slice(0, 60)}”`} data-word-menu className="fixed z-[46] flex flex-col overflow-hidden rounded-xl border bg-popover text-sm text-popover-foreground shadow-xl animate-in fade-in-0 zoom-in-95" style={{ width, left, maxHeight: Math.min(room, 440), ...(below ? { top: picked.box.bottom + 12 } : { bottom: window.innerHeight - picked.box.top + 12 }) }}>
      <div className="flex items-center gap-1 border-b px-3 py-1.5">
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{text}{found?.word && found.word.toLowerCase() !== text.toLowerCase() ? <span className="font-normal text-muted-foreground"> · {found.word}</span> : null}</p>
          {found?.phonetic ? <p className="text-xs text-muted-foreground">{found.phonetic}</p> : null}
        </div>
        {voiced ? (
          <button type="button" aria-label="Hear it" onClick={() => void speak(text, { ...settings, rate: 0.85, style: "NATURAL" }).catch((e: Error) => toast.error(e.message))} className="flex size-9 items-center justify-center rounded-lg text-primary hover:bg-muted">
            <Volume2 className="size-5" />
          </button>
        ) : null}
        <button type="button" aria-label="Close" onClick={onClose} className="flex size-9 items-center justify-center rounded-lg hover:bg-muted">
          <X className="size-4" />
        </button>
      </div>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-2">
        {error ? <p className="text-muted-foreground">{error}</p> : !found ? <Loader2 className="size-5 animate-spin" aria-label="Looking it up" /> : (
          <>
            {found.tamil ? <p lang="ta" className="text-base font-medium">{found.tamil}</p> : <p className="text-muted-foreground">No Tamil translation was found just now.</p>}
            {found.simple ? (
              <p>
                <span className="text-xs text-muted-foreground">In simple words: </span>
                {found.simple}
              </p>
            ) : found.isWord ? <p className="text-muted-foreground">It is not in the dictionary. It may be a name.</p> : canAsk ? <p className="text-xs text-muted-foreground">For what the sentence means here, press Ask AI.</p> : null}
            {found.meanings.length > 1 ? (
              <ol className="list-decimal space-y-0.5 pl-4 text-xs">
                {found.meanings.map((m) => (
                  <li key={m.text}>
                    {m.part ? <i className="text-muted-foreground">{m.part} </i> : null}
                    {m.text}
                  </li>
                ))}
              </ol>
            ) : null}
            {found.synonyms.length ? <p className="text-xs"><span className="text-muted-foreground">Same: </span>{found.synonyms.join(", ")}</p> : null}
            {found.antonyms.length ? <p className="text-xs"><span className="text-muted-foreground">Opposite: </span>{found.antonyms.join(", ")}</p> : null}
            {found.examples.map((e) => (
              <p key={e} className="border-l-2 pl-2 text-xs italic">{e}</p>
            ))}
          </>
        )}
      </div>
      <div className="flex border-t p-1">
        <button type="button" disabled={!found || saved} onClick={() => void save()} className={tool}>
          {saved ? <Check /> : <BookmarkPlus />} {saved ? "Saved" : "Save"}
        </button>
        {canAsk ? (
          <button type="button" onClick={() => onAsk(text)} className={tool}>
            <MessagesSquare /> Ask AI
          </button>
        ) : null}
        <button type="button" onClick={onHighlight} className={tool}>
          <Highlighter /> Highlight
        </button>
        <button type="button" onClick={onNote} className={tool}>
          <StickyNote /> Note
        </button>
        <button type="button" onClick={onQuote} className={tool}>
          <Quote /> Quote
        </button>
      </div>
    </div>
  );
}
