"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { QuickAddActions, QuickPayActions } from "../actions";
import type { QuickPayOptions } from "../types";
import { QuickEntryForm } from "./quick-entry-form";
import { TOOL_BUTTON } from "./tool-button";

/**
 * Add on Transaction History: the Quick Entry form in a pop-up, so adding a transaction never leaves the page. It uses Quick
 * Entry's own settings, and closes once an entry is saved; the list behind it refreshes. The form opens at once with the options
 * that came with the page, and the latest are read behind it, so it always matches the Quick Entry page.
 */
export function AddEntryDialog({ initialOptions, actions }: { /** Quick Entry's options as the page loaded them. */ initialOptions: QuickPayOptions; actions: QuickPayActions & QuickAddActions }) {
  const [open, setOpen] = useState(false);
  const [latest, setLatest] = useState<QuickPayOptions | null>(null);
  const options = latest ?? initialOptions;
  // A fresh form each time the pop-up opens.
  const [round, setRound] = useState(0);

  async function load() {
    // If this fails the form still works with the options it has; saving says so if the server cannot be reached.
    const result = await actions.getOptions().catch(() => null);
    if (result?.ok) setLatest(result.options);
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
        <QuickEntryForm key={round} initialOptions={options} initialEntry={null} actions={actions} onSaved={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
