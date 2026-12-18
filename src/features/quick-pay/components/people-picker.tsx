"use client";

import { ChevronsUpDown, Search } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import type { PersonOption } from "../types";
import { InlineAdd, type AddResult } from "./inline-add";

/**
 * A dropdown where any number of people can be ticked. The list stays open while you tick, and a new person can be added
 * at the bottom without leaving the page (they are ticked straight away).
 */
export function PeoplePicker({
  people,
  selected,
  onChange,
  onAddPerson,
  invalid = false,
  ariaLabel,
  bare = false,
  compact = false,
  single = false,
  emptyLabel,
  onClose,
  footer,
}: {
  /**
   * Called when the list closes (Done, a press outside, Escape, or choosing in single mode). Use it to save once, after
   * everyone has been ticked, instead of on every tick. When given, the list also shows a Done button.
   * Return false to keep the list open (something in it still has to be put right).
   */
  onClose?: () => boolean | void;
  /** Shown under the people, inside the list. Enter in one of its boxes closes the list, as Done does. */
  footer?: ReactNode;
  /** What shows when nobody is chosen (for example Others). */
  emptyLabel?: string;
  /** Only one person can be chosen: choosing another replaces the first. */
  single?: boolean;
  bare?: boolean;
  compact?: boolean;
  people: readonly PersonOption[];
  selected: readonly string[];
  onChange: (ids: string[]) => void;
  onAddPerson: (name: string) => Promise<AddResult>;
  invalid?: boolean;
  ariaLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  /** Closes the list and lets the caller know, so it can save what was chosen. */
  const closePicker = useCallback(() => {
    if (onCloseRef.current?.() === false) return;
    setOpen(false);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (root.current && !root.current.contains(event.target as Node)) closePicker();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closePicker();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, closePicker]);

  // Near the bottom of the screen, scrolls just enough to show the whole list with its Done button.
  const hasDone = onClose !== undefined;
  const hasFooter = Boolean(footer);
  useEffect(() => {
    if (open && hasDone) popup.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [open, hasDone, hasFooter]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? people.filter((p) => p.name.toLowerCase().includes(q)) : people;
  }, [people, query]);
  const names = selected.map((id) => people.find((p) => p.id === id)?.name).filter((n): n is string => !!n);

  const toggle = (id: string, on: boolean) => {
    if (single) {
      onChange(on ? [id] : []);
      if (on) closePicker();
      return;
    }
    onChange(on ? [...new Set([...selected, id])] : selected.filter((x) => x !== id));
  };

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        data-grid-control=""
        aria-expanded={open}
        data-invalid={invalid || undefined}
        onClick={() => {
          setQuery("");
          if (open) closePicker();
          else setOpen(true);
        }}
        className={cn("flex w-full items-center justify-between gap-2 rounded-lg border border-input bg-background px-2.5 text-left text-base transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 data-invalid:border-destructive sm:text-sm", compact ? "h-8" : "h-10", bare && "border-transparent bg-transparent shadow-none hover:bg-muted/60 focus-visible:bg-background")}
      >
        <span className={cn("truncate", names.length === 0 && "text-muted-foreground")}>{names.length > 0 ? names.join(", ") : (emptyLabel ?? (bare ? "Person" : "Choose people"))}</span>
        <span className="flex shrink-0 items-center gap-1.5 text-muted-foreground">
          {names.length > 1 ? <span className="rounded-full bg-muted px-1.5 text-xs font-medium text-foreground">{names.length}</span> : null}
          <ChevronsUpDown className="size-3.5" aria-hidden />
        </span>
      </button>

      {open ? (
        <div
          ref={popup}
          data-popup=""
          onKeyDown={(e) => {
            // Up and Down move through the people (Down from the search box goes to the first); Space ticks.
            if ((e.key !== "ArrowDown" && e.key !== "ArrowUp") || e.altKey || e.ctrlKey || e.metaKey) return;
            const boxes = [...e.currentTarget.querySelectorAll<HTMLElement>("[role=option] [role=checkbox]")];
            const at = boxes.indexOf(document.activeElement as HTMLElement);
            e.preventDefault();
            if (at < 0) {
              if (e.key === "ArrowDown") boxes[0]?.focus();
              return;
            }
            if (e.key === "ArrowUp" && at === 0) return void e.currentTarget.querySelector<HTMLInputElement>("input")?.focus();
            boxes[Math.max(0, Math.min(boxes.length - 1, at + (e.key === "ArrowDown" ? 1 : -1)))]?.focus();
          }}
          className="absolute left-0 z-50 mt-1 w-full min-w-60 scroll-mb-4 max-md:scroll-mb-24 max-w-[calc(100vw-2rem)] overflow-hidden rounded-lg border bg-popover text-popover-foreground shadow-lg">
          <div className="flex items-center gap-2 border-b px-2.5">
            <Search className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.preventDefault();
              }}
              placeholder="Search people…"
              aria-label="Search people"
              className="h-9 w-full bg-transparent text-base outline-none placeholder:text-muted-foreground sm:text-sm"
            />
          </div>
          <ul role="listbox" aria-multiselectable={single ? undefined : "true"} aria-label={ariaLabel} className="max-h-56 overflow-y-auto p-1">
            {filtered.length === 0 ? (
              <li className="px-2.5 py-3 text-center text-xs text-muted-foreground">{people.length === 0 ? "No people yet. Add one below." : "No one found."}</li>
            ) : (
              filtered.map((person) => (
                <li key={person.id} role="option" aria-selected={selected.includes(person.id)}>
                  <label className="flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground">
                    <Checkbox checked={selected.includes(person.id)} onCheckedChange={(next) => toggle(person.id, next === true)} />
                    <span className="min-w-0 flex-1 truncate">{person.name}</span>
                  </label>
                </li>
              ))
            )}
          </ul>
          <div className="border-t">
            <InlineAdd
              label="New person"
              placeholder="Add a person…"
              onAdd={async (name) => {
                const result = await onAddPerson(name);
                if (result.ok) onChange([...new Set([...selected, result.id])]);
                return result;
              }}
            />
          </div>
          {footer ? (
            <div
              className="border-t p-1.5"
              onKeyDown={(e) => {
                // The arrow keys stay in the boxes here instead of moving through the people.
                if (e.key === "ArrowUp" || e.key === "ArrowDown") e.stopPropagation();
                if (e.key !== "Enter" || !(e.target instanceof HTMLInputElement)) return;
                e.preventDefault();
                closePicker();
              }}
            >
              {footer}
            </div>
          ) : null}
          {onClose ? (
            <div className="border-t p-1.5">
              <button type="button" onClick={closePicker} className="h-9 w-full rounded-md bg-primary text-sm font-semibold text-primary-foreground outline-none hover:bg-primary/90 focus-visible:ring-3 focus-visible:ring-ring/50">
                Done
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
