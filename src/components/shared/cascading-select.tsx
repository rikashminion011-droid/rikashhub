"use client";

import { Popover } from "@base-ui/react/popover";
import { Check, ChevronRight, ChevronsUpDown, Search, X } from "lucide-react";
import { useId, useMemo, useRef, useState, type ReactNode } from "react";
import { flattenGroups, type CascadeGroup } from "@/features/quick-pay/cascade";
import { cn } from "@/lib/utils";

/**
 * A dropdown that shows main names; the ones with sub names open underneath them (GPay › HDFC, IDFC, DBS). Typing in the search
 * box switches to a flat list of matches. The list is a pop-up that stays inside the screen: it opens upwards when there is no
 * room below, and scrolls when it is long, so it is never cut off by the table or page it sits in.
 */
export function CascadingSelect({
  groups,
  value,
  onChange,
  placeholder = "Select…",
  searchPlaceholder = "Search…",
  emptyText = "Nothing found.",
  ariaLabel,
  id,
  invalid = false,
  clearable = false,
  footer,
  className,
  triggerClassName,
  compact = false,
  bare = false,
}: {
  /** No box around it until hovered or focused (for spreadsheet-style rows). */
  bare?: boolean;
  groups: readonly CascadeGroup[];
  value: string | null;
  onChange: (value: string | null) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  ariaLabel: string;
  id?: string;
  invalid?: boolean;
  clearable?: boolean;
  footer?: ReactNode;
  className?: string;
  /** Extra classes for the box itself (for example a smaller height on a phone). */
  triggerClassName?: string;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const listId = useId();

  const flat = useMemo(() => flattenGroups(groups), [groups]);
  const selected = flat.find((o) => o.value === value) ?? null;
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? flat.filter((o) => o.label.toLowerCase().includes(q)) : [];
  }, [flat, query]);
  const searching = query.trim() !== "";

  function openPanel() {
    setQuery("");
    // Start with the group of the current choice open.
    setOpenGroup(groups.find((g) => g.children.some((c) => c.value === value))?.name ?? null);
    setOpen(true);
  }

  function choose(next: string) {
    onChange(next);
    setOpen(false);
  }

  /**
   * Arrow keys inside the open list: Up and Down move through the options (Down from the search box goes to the first one), Right
   * opens the sub names of the option you are on and moves into them, Left comes back out. Enter chooses.
   */
  function onListKeys(e: React.KeyboardEvent<HTMLDivElement>) {
    const keys = ["ArrowDown", "ArrowUp", "ArrowRight", "ArrowLeft"];
    if (!keys.includes(e.key) || e.altKey || e.ctrlKey || e.metaKey) return;
    const active = document.activeElement as HTMLElement | null;
    const popup = e.currentTarget;
    const top = popup.querySelector<HTMLElement>(`ul[id="${CSS.escape(listId)}"]`);
    if (!top) return;
    const buttonsOf = (ul: Element | null) => (ul ? [...ul.querySelectorAll<HTMLElement>(":scope > li > button[role=menuitem]")] : []);
    const inSub = active?.closest("ul") !== top && active?.closest("ul") !== null && top.contains(active);
    const here = inSub ? active!.closest("ul")! : top;
    const list = buttonsOf(here);
    const at = active ? list.indexOf(active) : -1;
    const isInput = active instanceof HTMLInputElement;

    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (isInput) {
        if (e.key === "ArrowDown") buttonsOf(top)[0]?.focus();
        return;
      }
      if (at < 0) return;
      if (e.key === "ArrowDown") list[Math.min(at + 1, list.length - 1)]?.focus();
      else if (at === 0 && !inSub) popup.querySelector<HTMLInputElement>("input")?.focus();
      else list[Math.max(at - 1, 0)]?.focus();
      return;
    }
    if (e.key === "ArrowRight" && !isInput && active?.getAttribute("aria-haspopup") === "menu") {
      e.preventDefault();
      const name = active.textContent?.trim() ?? "";
      setOpenGroup(name);
      // The sub names appear after this key press is handled; then the first one is focused.
      window.setTimeout(() => active.parentElement?.querySelector<HTMLElement>(":scope > ul button[role=menuitem]")?.focus(), 0);
      return;
    }
    if (e.key === "ArrowLeft" && inSub) {
      e.preventDefault();
      here.parentElement?.querySelector<HTMLElement>(":scope > button[role=menuitem]")?.focus();
    }
  }

  const row = "flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-sm outline-none hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent";

  return (
    <div ref={root} className={cn("relative", className)}>
      <Popover.Root open={open} onOpenChange={(next) => (next ? openPanel() : setOpen(false))}>
        <Popover.Trigger
          type="button"
          id={id}
          role="combobox"
          aria-label={ariaLabel}
          aria-expanded={open}
          aria-controls={listId}
          aria-invalid={invalid || undefined}
          onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
          className={cn(
            "flex w-full items-center justify-between gap-2 rounded-lg border border-input bg-transparent px-2.5 text-left text-sm transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive",
            compact ? "h-8" : "h-10",
            bare && "border-transparent bg-transparent shadow-none hover:bg-muted/60 focus-visible:bg-background dark:bg-transparent",
            triggerClassName,
          )}
        >
          <span className={cn("truncate", !selected && "text-muted-foreground")}>{selected ? selected.label.replace(/ → /g, " › ") : placeholder}</span>
          <span className="flex shrink-0 items-center gap-1 text-muted-foreground">
            {clearable && selected ? (
              <span
                role="button"
                tabIndex={-1}
                aria-label={`Clear ${ariaLabel}`}
                className="rounded p-0.5 hover:bg-muted hover:text-foreground"
                onClick={(e) => {
                  e.stopPropagation();
                  onChange(null);
                }}
              >
                <X className="size-3.5" />
              </span>
            ) : null}
            <ChevronsUpDown className="size-3.5" aria-hidden />
          </span>
        </Popover.Trigger>

        <Popover.Portal>
          {/* Placed under the box when there is room, above it when there is not, and never wider or taller than the screen */}
          <Popover.Positioner anchor={() => root.current} side="bottom" align="start" sideOffset={4} collisionPadding={8} className="isolate z-[70]">
            <Popover.Popup
              data-popup=""
              onKeyDown={onListKeys}
              className="flex max-h-[min(var(--available-height),24rem)] w-[max(var(--anchor-width),15rem)] max-w-[calc(100vw-1rem)] flex-col overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-lg outline-none"
            >
              <div className="flex shrink-0 items-center gap-2 border-b px-2.5">
                <Search className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                <input
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setOpen(false);
                    if (e.key === "Enter") {
                      e.preventDefault();
                      if (matches[0]) choose(matches[0].value);
                    }
                  }}
                  placeholder={searchPlaceholder}
                  aria-label={`Search ${ariaLabel}`}
                  className="h-10 w-full bg-transparent text-base outline-none placeholder:text-muted-foreground sm:h-9 sm:text-sm"
                />
              </div>

              <ul id={listId} role="menu" aria-label={ariaLabel} className="min-h-0 flex-1 overflow-y-auto p-1">
                {searching ? (
                  matches.length === 0 ? (
                    <li className="px-2.5 py-3 text-center text-xs text-muted-foreground">{emptyText}</li>
                  ) : (
                    matches.map((m) => (
                      <li key={m.value} role="none">
                        <button type="button" role="menuitem" className={row} onClick={() => choose(m.value)}>
                          <span className="truncate">{m.label.replace(/ → /g, " › ")}</span>
                          {m.value === value ? <Check className="size-3.5 shrink-0" aria-hidden /> : null}
                        </button>
                      </li>
                    ))
                  )
                ) : groups.length === 0 ? (
                  <li className="px-2.5 py-3 text-center text-xs text-muted-foreground">{emptyText}</li>
                ) : (
                  groups.map((group) => {
                    const hasChildren = group.children.length > 0;
                    const expanded = openGroup === group.name;
                    return (
                      <li key={group.name} role="none">
                        <button
                          type="button"
                          role="menuitem"
                          aria-haspopup={hasChildren ? "menu" : undefined}
                          aria-expanded={hasChildren ? expanded : undefined}
                          className={cn(row, expanded && "bg-accent")}
                          onClick={() => (hasChildren ? setOpenGroup(expanded ? null : group.name) : group.value && choose(group.value))}
                        >
                          <span className="truncate">{group.name}</span>
                          {hasChildren ? <ChevronRight className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform", expanded && "rotate-90")} aria-hidden /> : group.value === value ? <Check className="size-3.5 shrink-0" aria-hidden /> : null}
                        </button>

                        {hasChildren && expanded ? (
                          <ul role="menu" aria-label={`${group.name} options`} className="ml-3 border-l p-1">
                            {group.value ? (
                              <li role="none">
                                <button type="button" role="menuitem" className={cn(row, "font-medium")} onClick={() => choose(group.value!)}>
                                  <span className="truncate">{group.name}</span>
                                  {group.value === value ? <Check className="size-3.5 shrink-0" aria-hidden /> : null}
                                </button>
                              </li>
                            ) : null}
                            {group.children.map((child) => (
                              <li key={child.value} role="none">
                                <button type="button" role="menuitem" className={row} onClick={() => choose(child.value)}>
                                  <span className="truncate">{child.name}</span>
                                  {child.value === value ? <Check className="size-3.5 shrink-0" aria-hidden /> : null}
                                </button>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </li>
                    );
                  })
                )}
              </ul>
              {footer ? <div className="shrink-0 border-t p-1">{footer}</div> : null}
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );
}
