"use client";

import { Popover } from "@base-ui/react/popover";
import type { ReactNode, RefObject } from "react";

/**
 * The list of suggestions under a box you type in. It floats over the page, so the table, card or pop-up the box sits in never cuts
 * it off, and it opens upwards when there is no room below. The box keeps the focus, so typing goes on while it is open.
 */
export function SuggestionPopup({
  open,
  onClose,
  anchor,
  children,
}: {
  open: boolean;
  /** Called on Escape or a press outside the box and the list. */
  onClose: () => void;
  /** The box the list belongs to: the list is as wide as it. */
  anchor: RefObject<HTMLElement | null>;
  children: ReactNode;
}) {
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next, details) => {
        if (next || anchor.current?.contains(details.event.target as Node | null)) {
          // A press in the box itself keeps the list; Escape there closes it.
          if (details.reason !== "escape-key") return;
        }
        onClose();
      }}
    >
      <Popover.Portal>
        <Popover.Positioner anchor={anchor} side="bottom" align="start" sideOffset={4} collisionPadding={8} className="isolate z-[70]">
          <Popover.Popup
            data-popup=""
            initialFocus={false}
            finalFocus={false}
            // Pressing the list must not blur the box first, or the list would vanish before the tap lands.
            onMouseDown={(e) => e.preventDefault()}
            className="max-h-[min(var(--available-height),14rem)] w-(--anchor-width) overflow-y-auto rounded-lg border bg-popover text-popover-foreground shadow-lg outline-none"
          >
            {children}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
