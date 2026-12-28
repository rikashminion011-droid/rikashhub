"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { MOODS } from "../tracking";
import { Stars } from "./sleep-tracking";

const FACE: Record<(typeof MOODS)[number], string> = { Great: "😄", Good: "🙂", Okay: "😐", Tired: "🥱", Bad: "😞" };

/** How the night felt, asked once after the final wake-up: quality, energy, mood and a note. Every part can be left empty. */
export function SleepMorningSheet({ date, onSave, onClose }: { date: string; onSave: (checkin: unknown) => Promise<boolean>; onClose: () => void }) {
  const [quality, setQuality] = useState<number | null>(null);
  const [energy, setEnergy] = useState<number | null>(null);
  const [mood, setMood] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const empty = quality === null && energy === null && mood === null && !notes.trim();
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="bottom" className="mx-auto max-h-[90dvh] w-full max-w-lg gap-0 overflow-y-auto rounded-t-3xl border-x">
        <div aria-hidden className="h-2 shrink-0" style={{ background: "linear-gradient(90deg,#f6a27a,#ffcf9a,#f6a27a)" }} />
        <form
          className="space-y-4 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]"
          onSubmit={async (e) => {
            e.preventDefault();
            setSaving(true);
            if (await onSave({ date, quality, energy, mood, notes: notes.trim() || null })) return onClose();
            setSaving(false);
          }}
        >
          <div className="pr-8">
            <SheetTitle className="text-lg font-semibold">Good morning. How did you sleep?</SheetTitle>
            <SheetDescription>Fill in only what you like.</SheetDescription>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Stars label="Sleep quality" value={quality} onChange={setQuality} />
            <Stars label="Energy now" value={energy} onChange={setEnergy} />
          </div>
          <div className="space-y-1.5">
            <p className="text-xs text-muted-foreground">Mood</p>
            <div className="grid grid-cols-5 gap-1.5">
              {MOODS.map((m) => (
                <button key={m} type="button" aria-pressed={mood === m} onClick={() => setMood(mood === m ? null : m)} className={cn("flex h-16 flex-col items-center justify-center gap-0.5 rounded-xl border text-xs font-medium transition-colors", mood === m ? "border-primary bg-primary/10 ring-1 ring-primary" : "hover:bg-muted")}>
                  <span aria-hidden className="text-2xl leading-none">{FACE[m]}</span>
                  {m}
                </button>
              ))}
            </div>
          </div>
          <Input aria-label="Notes" placeholder="Notes (dreams, noise, late coffee…)" value={notes} maxLength={2000} onChange={(e) => setNotes(e.target.value)} className="h-11 text-base sm:text-sm" />
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" className="h-11" onClick={onClose}>
              Skip
            </Button>
            <Button type="submit" className="h-11" disabled={saving || empty}>
              Save
            </Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
