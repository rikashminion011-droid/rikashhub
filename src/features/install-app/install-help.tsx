"use client";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { INSTALL_STEPS, deviceOf } from "./install";

/** How to add the app by hand, for browsers that have no install window of their own (an iPhone, for one). */
export function InstallHelp({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const steps = open ? INSTALL_STEPS[deviceOf(navigator.userAgent, navigator.maxTouchPoints)] : [];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Install My Hub</DialogTitle>
          <DialogDescription>It gets its own icon and opens full screen, like any other app.</DialogDescription>
        </DialogHeader>
        <ol className="list-decimal space-y-2 pl-5 text-sm">
          {steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </DialogContent>
    </Dialog>
  );
}
