"use client";

import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { QuickAddActions, QuickPayActions } from "../actions";
import type { QuickPayOptions } from "../types";
import { QuickEntryForm, type EntryPrefill } from "./quick-entry-form";

/**
 * The Quick Entry form in a pop-up with some of it filled in already (Food Entry's "Add this to the transactions": the food notes
 * as the Reason and the meal's amount). The rest is chosen here, and Save adds it to the transactions. Open while `prefill` is set.
 */
export function PrefilledEntryDialog({ actions, prefill, title, onClose }: { actions: QuickPayActions & QuickAddActions; prefill: EntryPrefill | null; title: string; onClose: () => void }) {
  const [options, setOptions] = useState<QuickPayOptions | null>(null);
  const [error, setError] = useState<string | null>(null);
  const open = prefill !== null;

  async function load() {
    setError(null);
    const result = await actions.getOptions().catch(() => ({ ok: false as const, error: "Could not reach the server. Check your connection and try again." }));
    if (result.ok) setOptions(result.options);
    else setError(result.error);
  }
  // Quick Entry's settings, read each time it opens so they match the Quick Entry page.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void actions
      .getOptions()
      .catch(() => ({ ok: false as const, error: "Could not reach the server. Check your connection and try again." }))
      .then((result) => {
        if (cancelled) return;
        if (result.ok) {
          setOptions(result.options);
          setError(null);
        } else setError(result.error);
      });
    return () => {
      cancelled = true;
    };
  }, [open, actions]);

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto p-4 sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>Reason and amount are filled in from the meal. Choose the rest and press Save.</DialogDescription>
        </DialogHeader>
        {options && prefill ? (
          <QuickEntryForm key={`${prefill.reason}|${prefill.amountPaise}|${prefill.date}`} initialOptions={options} initialEntry={null} prefill={prefill} actions={actions} onSaved={onClose} />
        ) : error ? (
          <div className="space-y-2 py-6 text-center text-sm">
            <p role="alert" className="text-destructive">{error}</p>
            <button type="button" onClick={() => void load()} className="font-medium text-primary underline-offset-4 hover:underline">
              Try again
            </button>
          </div>
        ) : (
          <p className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden /> Loading Quick Entry…
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
