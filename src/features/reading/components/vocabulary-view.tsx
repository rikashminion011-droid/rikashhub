"use client";

import { Check, Search, Trash2, Volume2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/option-dialogs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Empty } from "@/features/life/components/fields";
import { cn } from "@/lib/utils";
import { knowWordAction, removeWordAction } from "../actions";
import type { ReadingSettings, Word } from "../model";
import { speak } from "../speech";
import { lost } from "./bits";
import { useCanSpeak } from "./use-voice";

/** The words saved while reading. */
export function VocabularyView({ initial, settings }: { initial: Word[]; settings: ReadingSettings }) {
  const [words, setWords] = useState(initial);
  const [find, setFind] = useState("");
  const [show, setShow] = useState<"all" | "learning" | "known">("all");
  const [deleting, setDeleting] = useState<Word | null>(null);
  const voiced = useCanSpeak();
  const q = find.trim().toLowerCase();
  const shown = words.filter((w) => (show === "all" || w.data.known === (show === "known")) && (!q || `${w.data.word} ${w.data.tamil} ${w.data.meaning} ${w.data.bookTitle}`.toLowerCase().includes(q)));
  async function know(w: Word) {
    const known = !w.data.known;
    const put = (v: boolean) => setWords((x) => x.map((y) => (y.id === w.id ? { ...y, data: { ...y.data, known: v } } : y)));
    put(known);
    const r = await knowWordAction({ id: w.id, known }).catch(lost);
    if (r.ok) return;
    put(!known);
    toast.error(r.error);
  }
  if (!words.length) return <Empty>No words yet. While reading, select a word and press Save.</Empty>;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-44 flex-1 sm:max-w-xs">
          <Search className="absolute top-2.5 left-2.5 size-4 text-muted-foreground" aria-hidden />
          <Input aria-label="Find a word" placeholder="Find a word" value={find} onChange={(e) => setFind(e.target.value)} className="h-9 pl-8 text-base sm:text-sm" />
        </div>
        <div role="group" aria-label="Show" className="flex rounded-lg border p-0.5 text-sm">
          {(["all", "learning", "known"] as const).map((s) => (
            <button key={s} type="button" aria-pressed={show === s} onClick={() => setShow(s)} className={cn("h-8 rounded-md px-3", show === s ? "bg-primary text-primary-foreground" : "hover:bg-muted")}>
              {{ all: "All", learning: "Learning", known: "Known" }[s]}
            </button>
          ))}
        </div>
      </div>
      {shown.length ? null : <Empty>No word matches.</Empty>}
      <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {shown.map((w) => {
          const d = w.data;
          return (
            <li key={w.id} className="flex flex-col gap-1.5 rounded-2xl border bg-card p-4 text-sm">
              <div className="flex items-start gap-1">
                <div className="min-w-0 flex-1">
                  <h2 className="text-base font-semibold break-words">{d.word}</h2>
                  {d.phonetic ? <p className="text-xs text-muted-foreground">{d.phonetic}</p> : null}
                </div>
                {voiced ? (
                  <Button size="icon" variant="ghost" aria-label={`Hear ${d.word}`} onClick={() => void speak(d.word, { ...settings, rate: 0.85, style: "NATURAL" }).catch((e: Error) => toast.error(e.message))}>
                    <Volume2 />
                  </Button>
                ) : null}
                <Button size="icon" variant="ghost" aria-label={`Delete ${d.word}`} onClick={() => setDeleting(w)}>
                  <Trash2 />
                </Button>
              </div>
              {d.tamil ? <p lang="ta" className="font-medium">{d.tamil}</p> : null}
              {d.simple || d.meaning ? <p>{d.simple || d.meaning}</p> : null}
              {d.synonyms.length ? <p className="text-xs"><span className="text-muted-foreground">Same: </span>{d.synonyms.join(", ")}</p> : null}
              {d.antonyms.length ? <p className="text-xs"><span className="text-muted-foreground">Opposite: </span>{d.antonyms.join(", ")}</p> : null}
              {d.examples[0] ? <p className="border-l-2 pl-2 text-xs italic">{d.examples[0]}</p> : null}
              <div className="mt-auto flex items-center gap-2 pt-1">
                <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{d.bookTitle ? `${d.bookTitle}${d.page !== null ? `, page ${d.page + 1}` : ""}` : ""}</span>
                <Button size="sm" variant={d.known ? "default" : "outline"} aria-pressed={d.known} onClick={() => void know(w)}>
                  <Check /> {d.known ? "Known" : "I know it"}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      {deleting ? (
        <ConfirmDialog open onOpenChange={(o) => !o && setDeleting(null)} title={`Delete ${deleting.data.word}?`} description="It is removed from your vocabulary." confirmLabel="Delete" onConfirm={async () => {
          const r = await removeWordAction({ id: deleting.id }).catch(lost);
          if (!r.ok) return r.error;
          setWords((x) => x.filter((y) => y.id !== deleting.id));
          return null;
        }} />
      ) : null}
    </div>
  );
}
