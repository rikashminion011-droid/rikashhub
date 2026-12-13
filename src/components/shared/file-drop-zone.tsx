"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

/** True when the file fits an `accept` list such as "image/*" or ".pdf,application/pdf". An empty list accepts anything. */
export function fileMatchesAccept(file: File, accept?: string): boolean {
  const tokens = (accept ?? "")
    .split(",")
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  if (tokens.length === 0) return true;
  const name = file.name.toLowerCase();
  const type = (file.type || "").toLowerCase();
  return tokens.some((t) => {
    if (t.startsWith(".")) return name.endsWith(t);
    if (t.endsWith("/*")) return type.startsWith(t.slice(0, -1));
    return type === t;
  });
}

const hasFiles = (e: React.DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");

/**
 * While any drop zone is on screen, a file dropped beside it (not on it) is ignored, instead of the browser leaving the app to
 * open that file in the tab.
 */
let guards = 0;
const stop = (e: DragEvent) => {
  if (Array.from(e.dataTransfer?.types ?? []).includes("Files")) e.preventDefault();
};
function useWindowDropGuard() {
  useEffect(() => {
    if (guards++ === 0) {
      window.addEventListener("dragover", stop);
      window.addEventListener("drop", stop);
    }
    return () => {
      if (--guards === 0) {
        window.removeEventListener("dragover", stop);
        window.removeEventListener("drop", stop);
      }
    };
  }, []);
}

export interface FileDropZoneApi {
  /** A file is being dragged over the zone. */
  dragging: boolean;
}

interface FileDropZoneProps {
  /** Called with the chosen or dropped files that fit `accept` (only the first one unless `multiple`). */
  onFiles: (files: File[]) => void;
  accept?: string;
  multiple?: boolean;
  disabled?: boolean;
  /** Click (or Enter/Space) on the zone opens the file picker. Turn off when the zone holds its own buttons. */
  clickable?: boolean;
  /** Shown when a dropped file does not fit `accept`. */
  rejectMessage?: string;
  /** Accessible name of the zone and its file input. */
  label: string;
  className?: string;
  /** Extra classes while a file is dragged over the zone. */
  activeClassName?: string;
  children: ReactNode | ((api: FileDropZoneApi) => ReactNode);
}

/**
 * The one place files come into the app: drag files onto the zone, or click it to browse. Every upload uses it, so they all
 * look and behave the same: a dashed border that lights up while a file is held over it.
 */
export function FileDropZone({ onFiles, accept, multiple = false, disabled = false, clickable = true, rejectMessage, label, className, activeClassName, children }: FileDropZoneProps) {
  const input = useRef<HTMLInputElement>(null);
  const depth = useRef(0);
  const [dragging, setDragging] = useState(false);
  useWindowDropGuard();

  const open = () => {
    if (!disabled) input.current?.click();
  };

  function take(list: FileList | File[] | null | undefined) {
    const all = Array.from(list ?? []);
    if (all.length === 0) return;
    const fit = all.filter((f) => fileMatchesAccept(f, accept));
    if (fit.length < all.length) toast.error(rejectMessage ?? (all.length === 1 ? "That file type can't be used here." : `${all.length - fit.length} file${all.length - fit.length === 1 ? "" : "s"} skipped: wrong type.`));
    const files = multiple ? fit : fit.slice(0, 1);
    if (files.length > 0) onFiles(files);
  }

  return (
    <div
      role={clickable ? "button" : undefined}
      tabIndex={clickable && !disabled ? 0 : undefined}
      aria-label={clickable ? label : undefined}
      aria-disabled={clickable ? disabled : undefined}
      onClick={clickable ? open : undefined}
      onKeyDown={
        clickable
          ? (e) => {
              if (e.target !== e.currentTarget) return;
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                open();
              }
            }
          : undefined
      }
      onDragEnter={(e) => {
        if (disabled || !hasFiles(e)) return;
        e.preventDefault();
        depth.current += 1;
        setDragging(true);
      }}
      onDragOver={(e) => {
        if (disabled || !hasFiles(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
      }}
      onDragLeave={() => {
        depth.current = Math.max(0, depth.current - 1);
        if (depth.current === 0) setDragging(false);
      }}
      onDrop={(e) => {
        if (disabled || !hasFiles(e)) return;
        e.preventDefault();
        e.stopPropagation();
        depth.current = 0;
        setDragging(false);
        take(e.dataTransfer.files);
      }}
      className={cn(
        "relative rounded-xl border-2 border-dashed transition-colors outline-none",
        clickable && "cursor-pointer hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/50",
        disabled && "pointer-events-none opacity-60",
        className,
        dragging && (activeClassName ?? "border-amber-400 bg-amber-50 dark:bg-amber-950/30"),
      )}
    >
      <input
        ref={input}
        type="file"
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        className="sr-only"
        tabIndex={-1}
        aria-label={label}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          take(e.target.files);
          e.target.value = "";
        }}
      />
      {typeof children === "function" ? children({ dragging }) : children}
    </div>
  );
}
