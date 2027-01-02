"use client";

import { Delete } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { MAX_GUESSES, addGuess, wordOf, wordOver, type WordState } from "../model";
import { playSound } from "../sound";
import { gradeGuess, type LetterMark } from "./logic";

const COLOR: Record<LetterMark, string> = { right: "border-emerald-600 bg-emerald-600 text-white", elsewhere: "border-amber-500 bg-amber-500 text-stone-900", no: "border-stone-500 bg-stone-500 text-white" };
const SAID: Record<LetterMark, string> = { right: "right place", elsewhere: "another place", no: "not in the word" };
const ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"];

/** One word a day. The round is kept as it goes, so it carries on after closing the page. */
export function GameWord({ round, onGuess }: { round: WordState; onGuess: (next: WordState) => void }) {
  const [text, setText] = useState("");
  const word = wordOf(round.date);
  const over = wordOver(round);

  const press = useCallback(
    (key: string) => {
      if (over) return;
      playSound("tap");
      if (key === "back") return setText(text.slice(0, -1));
      if (key !== "enter") return setText((text + key).slice(0, 5));
      if (text.length < 5) return;
      setText("");
      const next = addGuess(round, text);
      playSound(next.solved ? "win" : wordOver(next) ? "lose" : "good");
      onGuess(next);
    },
    [over, text, round, onGuess],
  );
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target instanceof HTMLElement && e.target.closest("input, textarea, select, [role=dialog]"))) return;
      const key = e.key === "Enter" ? "enter" : e.key === "Backspace" ? "back" : /^[a-z]$/i.test(e.key) ? e.key.toLowerCase() : null;
      if (!key) return;
      // Enter must not also press the button that has the focus.
      e.preventDefault();
      press(key);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [press]);

  const known = new Map<string, LetterMark>();
  for (const g of round.guesses)
    gradeGuess(g, word).forEach((m, i) => {
      const c = g[i]!;
      if (m === "right" || !known.has(c) || (m === "elsewhere" && known.get(c) === "no")) known.set(c, m);
    });

  return (
    <div className="space-y-4">
      <ul className="mx-auto grid w-fit gap-1.5" aria-label="Your guesses">
        {Array.from({ length: MAX_GUESSES }, (_, r) => {
          const guess = round.guesses[r];
          const marks = guess ? gradeGuess(guess, word) : null;
          const letters = guess ?? (r === round.guesses.length && !over ? text : "");
          return (
            <li key={r} className="flex gap-1.5">
              {Array.from({ length: 5 }, (_, i) => (
                <span key={i} aria-label={marks ? `${letters[i]}, ${SAID[marks[i]!]}` : letters[i] || "empty"} className={cn("flex size-10 items-center justify-center rounded-lg border-2 text-xl sm:size-12 font-bold uppercase", marks ? COLOR[marks[i]!] : letters[i] && "border-foreground/50")}>
                  {letters[i] ?? ""}
                </span>
              ))}
            </li>
          );
        })}
      </ul>
      {over ? (
        <div role="status" className="rounded-xl border bg-muted/40 px-4 py-3 text-center">
          <p className="font-semibold">{round.solved ? `Solved in ${round.guesses.length}` : `The word was ${word.toUpperCase()}`}</p>
          <p className="text-sm text-muted-foreground">
            {round.solved ? `${round.streak}-day streak. ` : ""}The next word comes tomorrow.
          </p>
        </div>
      ) : (
        <>
          <div className="mx-auto max-w-md space-y-1.5">
            {ROWS.map((row, r) => (
              <div key={row} className="flex justify-center gap-1">
                {r === 2 ? <Key label="Enter" onPress={() => press("enter")} wide /> : null}
                {[...row].map((c) => (
                  <Key key={c} label={c} mark={known.get(c)} onPress={() => press(c)} />
                ))}
                {r === 2 ? <Key label="Delete a letter" icon={<Delete className="size-5" aria-hidden />} onPress={() => press("back")} wide /> : null}
              </div>
            ))}
          </div>
          <p className="text-center text-xs text-muted-foreground">Green: right place. Yellow: in the word, another place. Any five letters can be a guess.</p>
        </>
      )}
    </div>
  );
}

function Key({ label, mark, icon, wide, onPress }: { label: string; mark?: LetterMark; icon?: React.ReactNode; wide?: boolean; onPress: () => void }) {
  return (
    <button type="button" aria-label={mark ? `${label}, ${SAID[mark]}` : label} onClick={onPress} className={cn("flex h-11 min-w-0 items-center justify-center rounded-md border text-sm font-semibold uppercase outline-none focus-visible:ring-3 focus-visible:ring-ring/50", wide ? "flex-[1.6] text-xs" : "flex-1", mark ? COLOR[mark] : "bg-muted hover:bg-muted/70")}>
      {icon ?? label}
    </button>
  );
}
