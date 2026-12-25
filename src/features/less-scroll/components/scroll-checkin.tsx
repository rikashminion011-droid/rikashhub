"use client";

import { AlarmClock, Check, Shuffle, Smartphone, Sprout } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Label } from "@/features/life/labels";
import { MORE_MINUTES, pickSwap, type CheckinAnswer } from "../model";

/** What the check-in pop-up shows. "Do something else" suggests one of your own alternatives; tapping it is the win. */
export function ScrollCheckin({ title, swaps, busy, onAnswer }: { title: string; swaps: readonly Label[]; busy: boolean; onAnswer: (answer: CheckinAnswer, swap: string | null) => void }) {
  const [suggested, setSuggested] = useState<Label | null>(null);
  const on = swaps.filter((s) => s.enabled);
  const another = () => {
    const next = pickSwap(swaps, suggested?.id ?? null, Math.random());
    if (next) setSuggested(next);
    // Every alternative was turned off: it still counts.
    else onAnswer("SWAP", "Something else");
  };
  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2 pr-7">
          <Smartphone className="size-5 text-primary" /> {title}
        </DialogTitle>
        <DialogDescription>{suggested ? "How about this instead? Tap it and it counts as a win." : "If it is done, put the phone down."}</DialogDescription>
      </DialogHeader>
      {suggested ? (
        <>
          <Button size="lg" className="h-auto min-h-14 w-full text-base whitespace-normal" disabled={busy} onClick={() => onAnswer("SWAP", suggested.name)}>
            <Sprout /> {suggested.name}
          </Button>
          <DialogFooter>
            <Button variant="ghost" disabled={busy} onClick={() => setSuggested(null)}>
              Back
            </Button>
            {on.length > 1 ? (
              <Button variant="outline" disabled={busy} onClick={another}>
                <Shuffle /> Another idea
              </Button>
            ) : null}
          </DialogFooter>
        </>
      ) : (
        <div className="grid gap-2">
          <Button size="lg" disabled={busy} onClick={() => onAnswer("DONE", null)}>
            <Check /> Done
          </Button>
          <Button size="lg" variant="outline" disabled={busy} onClick={another}>
            <Sprout /> Do something else
          </Button>
          <Button size="lg" variant="ghost" disabled={busy} onClick={() => onAnswer("MORE", null)}>
            <AlarmClock /> {MORE_MINUTES} more minutes
          </Button>
        </div>
      )}
    </>
  );
}
