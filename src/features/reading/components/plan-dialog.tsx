"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/features/life/components/fields";
import { SettingCheck } from "@/features/life/components/label-list-editor";
import { UNLOCKS, UNLOCK_INFO, type Rule } from "../model";
import { Choices } from "./bits";

/** "How do you want to read?": which pages are open, and whether reading aloud and the companion are on. */
export function PlanDialog({ title, pages, rule, onClose, onSave }: { title: string; pages: number; rule: Rule; onClose: () => void; onSave: (rule: Rule) => Promise<string | null> }) {
  const [r, setR] = useState(rule);
  const [from, setFrom] = useState(String(rule.from + 1));
  const [to, setTo] = useState(String(rule.to + 1));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const [a, b] = [Number(from), Number(to)];
            if (r.unlock === "PORTION" && !(Number.isInteger(a) && Number.isInteger(b) && a >= 1 && a <= b && b <= pages)) return setError(`Choose pages from 1 to ${pages}, the first before the last.`);
            setBusy(true);
            const failed = await onSave(r.unlock === "PORTION" ? { ...r, from: a - 1, to: b - 1 } : r);
            setBusy(false);
            setError(failed);
          }}
        >
          <DialogHeader>
            <DialogTitle>How do you want to read?</DialogTitle>
            <DialogDescription className="line-clamp-2">{title}</DialogDescription>
          </DialogHeader>
          <Choices label="Which pages are open" value={r.unlock} onChange={(unlock) => setR({ ...r, unlock })} options={UNLOCKS.map((id) => ({ id, ...UNLOCK_INFO[id] }))} />
          {r.unlock === "PORTION" ? (
            <div className="grid grid-cols-2 gap-3">
              <Field label="From page">
                <Input inputMode="numeric" value={from} onChange={(e) => setFrom(e.target.value)} className="h-10 text-base" />
              </Field>
              <Field label={`To page (of ${pages})`}>
                <Input inputMode="numeric" value={to} onChange={(e) => setTo(e.target.value)} className="h-10 text-base" />
              </Field>
            </div>
          ) : null}
          <div className="space-y-2.5 rounded-xl border p-3">
            <SettingCheck checked={r.aloud} onChange={(aloud) => setR({ ...r, aloud })}>
              Turn on read aloud
            </SettingCheck>
            <SettingCheck checked={r.companion} onChange={(companion) => setR({ ...r, companion })}>
              Turn on the AI companion
            </SettingCheck>
          </div>
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              Start reading
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
