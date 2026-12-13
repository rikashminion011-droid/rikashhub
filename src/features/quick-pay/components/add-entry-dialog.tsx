"use client";

import { Loader2, Plus } from "lucide-react";
import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { QuickAddActions, QuickPayActions } from "../actions";
import type { QuickPayOptions } from "../types";
import { QuickEntryForm } from "./quick-entry-form";
import { TOOL_BUTTON } from "./tool-button";

/**
 * Add on Transaction History: the Quick Entry form in a pop-up, so adding a transaction never leaves the page. It uses Quick
 * Entry's own settings (fetched each time it opens, so it always matches the Quick Entry page), and closes once an entry is
 * saved; the list behind it refreshes.
 */
export function AddEntryDialog({ actions }: { actions: QuickPayActions & QuickAddActions }) {
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<QuickPayOptions | null>(null);
  const [error, setError] = useState<string | null>(null);
  // A fresh form each time the pop-up opens.
  const [round, setRound] = useState(0);

  async function load() {
    setError(null);
    const result = await actions.getOptions().catch(() => ({ ok: false as const, error: "Could not reach the server. Check your connection and try again." }));
    if (result.ok) setOptions(result.options);
    else setError(result.error);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setRound((r) => r + 1);
          void load();
        }
      }}
    >
      <DialogTrigger render={<button type="button" title="Add Transaction" aria-label="Add Transaction" className={cn(TOOL_BUTTON, "border-primary bg-primary px-3 text-primary-foreground hover:bg-primary/90")} />}>
        <Plus strokeWidth={2.6} aria-hidden />
        <span className="pr-0.5">Add Transaction</span>
      </DialogTrigger>
      <DialogContent className="max-h-[92dvh] overflow-y-auto p-4 sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Add transaction</DialogTitle>
          <DialogDescription className="sr-only">The Quick Entry form. Save to add it to Transaction History.</DialogDescription>
        </DialogHeader>
        {options ? (
          <QuickEntryForm key={round} initialOptions={options} initialEntry={null} actions={actions} onSaved={() => setOpen(false)} />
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
