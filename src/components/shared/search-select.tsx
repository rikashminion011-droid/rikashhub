"use client";

import { Popover } from "@base-ui/react/popover";
import { Check, ChevronDown, Search } from "lucide-react";
import { Children, isValidElement, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactElement, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** What a change hands back: the same shape a native select's change event has, so `e.target.value` keeps working. */
export interface SearchSelectChange {
  target: { value: string; name?: string };
  currentTarget: { value: string; name?: string };
}

interface Opt {
  value: string;
  label: string;
  disabled: boolean;
  group: string | null;
}

const textOf = (node: ReactNode): string => {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement(node)) return textOf((node.props as { children?: ReactNode }).children);
  return "";
};

/** The <option>s (and <optgroup>s) written inside, read the way a browser reads them. */
function readOptions(children: ReactNode, group: string | null = null, out: Opt[] = []): Opt[] {
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return;
    const el = child as ReactElement<{ value?: string | number; children?: ReactNode; disabled?: boolean; label?: string; hidden?: boolean }>;
    if (el.type === "option") {
      const label = textOf(el.props.children).trim();
      if (el.props.hidden) return;
      out.push({ value: el.props.value === undefined ? label : String(el.props.value), label, disabled: !!el.props.disabled, group });
    } else if (el.type === "optgroup") {
      readOptions(el.props.children, el.props.label ?? null, out);
    } else if (el.props.children) {
      readOptions(el.props.children, group, out);
    }
  });
  return out;
}

/**
 * A dropdown with a search box: written like a native <select> (the same <option>s, value and onChange with e.target.value),
 * but it opens a list you can type into to find an option. Every dropdown in the app uses it.
 */
export function SearchSelect({
  value,
  defaultValue,
  onChange,
  children,
  className,
  id,
  name,
  disabled,
  required,
  title,
  onKeyDown,
  "aria-label": ariaLabel,
  "aria-invalid": ariaInvalid,
  "aria-describedby": ariaDescribedBy,
}: {
  value?: string | number;
  defaultValue?: string | number;
  onChange?: (e: SearchSelectChange) => void;
  children?: ReactNode;
  className?: string;
  id?: string;
  name?: string;
  disabled?: boolean;
  required?: boolean;
  title?: string;
  onKeyDown?: (e: KeyboardEvent<HTMLButtonElement>) => void;
  "aria-label"?: string;
  "aria-invalid"?: boolean | "true" | "false";
  "aria-describedby"?: string;
}) {
  const options = useMemo(() => readOptions(children), [children]);
  const [own, setOwn] = useState(defaultValue === undefined ? undefined : String(defaultValue));
  const current = value !== undefined ? String(value) : (own ?? options.find((o) => !o.disabled)?.value ?? "");
  const selected = options.find((o) => o.value === current) ?? null;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();
  const listRef = useRef<HTMLUListElement>(null);

  const needle = query.trim().toLowerCase();
  const shown = needle ? options.filter((o) => `${o.label} ${o.group ?? ""}`.toLowerCase().includes(needle)) : options;
  const pickable = shown.filter((o) => !o.disabled);

  function choose(v: string) {
    setOpen(false);
    if (v === current) return;
    if (value === undefined) setOwn(v);
    onChange?.({ target: { value: v, name }, currentTarget: { value: v, name } });
  }
  function openList(next: boolean) {
    setOpen(next);
    if (next) {
      setQuery("");
      setActive(Math.max(0, options.filter((o) => !o.disabled).findIndex((o) => o.value === current)));
    }
  }
  function onSearchKeys(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const n = pickable.length;
      if (n === 0) return;
      const next = (active + (e.key === "ArrowDown" ? 1 : -1) + n) % n;
      setActive(next);
      listRef.current?.querySelector(`[data-index="${next}"]`)?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter") {
      e.preventDefault();
      const pick = pickable[active] ?? pickable[0];
      if (pick) choose(pick.value);
    } else if (e.key === "Escape") setOpen(false);
  }

  return (
    <Popover.Root open={open} onOpenChange={openList}>
      <Popover.Trigger
        type="button"
        id={id}
        disabled={disabled}
        title={title}
        role="combobox"
        aria-label={ariaLabel}
        aria-invalid={ariaInvalid}
        aria-describedby={ariaDescribedBy}
        aria-required={required || undefined}
        aria-expanded={open}
        aria-controls={listId}
        onKeyDown={onKeyDown}
        className={cn("inline-flex h-9 items-center justify-between gap-1.5 rounded-lg border border-input bg-background px-2 text-left text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive", className)}
      >
        <span className={cn("min-w-0 flex-1 truncate", !selected && "text-muted-foreground")}>{selected?.label ?? ""}</span>
        <ChevronDown className="size-3.5 shrink-0 opacity-60" aria-hidden />
      </Popover.Trigger>
      {name ? <input type="hidden" name={name} value={current} /> : null}
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={4} collisionPadding={8} className="isolate z-[70]">
          <Popover.Popup className="flex max-h-[min(var(--available-height),22rem)] w-[max(var(--anchor-width),12rem)] max-w-[calc(100vw-1rem)] flex-col overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-lg outline-none">
            <div className="flex shrink-0 items-center gap-2 border-b px-2.5">
              <Search className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
              <input
                autoFocus
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActive(0);
                }}
                onKeyDown={onSearchKeys}
                placeholder="Search…"
                aria-label={`Search ${ariaLabel ?? "options"}`}
                aria-controls={listId}
                className="h-10 w-full bg-transparent text-base outline-none placeholder:text-muted-foreground sm:h-9 sm:text-sm"
              />
            </div>
            <ul ref={listRef} id={listId} role="listbox" aria-label={ariaLabel} className="min-h-0 flex-1 overflow-y-auto p-1">
              {shown.length === 0 ? <li className="px-2.5 py-3 text-center text-xs text-muted-foreground">No match</li> : null}
              {shown.map((o, i) => {
                const heading = o.group && o.group !== (shown[i - 1]?.group ?? null) ? o.group : null;
                const index = pickable.indexOf(o);
                return (
                  <li key={`${o.group ?? ""}:${o.value}`} role="none">
                    {heading ? <p className="px-2.5 pt-2 pb-1 text-[11px] font-semibold text-muted-foreground uppercase">{heading}</p> : null}
                    <button
                      type="button"
                      role="option"
                      aria-selected={o.value === current}
                      disabled={o.disabled}
                      data-index={index}
                      onMouseEnter={() => index >= 0 && setActive(index)}
                      onClick={() => choose(o.value)}
                      className={cn("flex min-h-9 w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-sm outline-none disabled:opacity-50", index === active && "bg-accent text-accent-foreground")}
                    >
                      <span className="min-w-0 break-words">{o.label}</span>
                      {o.value === current ? <Check className="size-3.5 shrink-0" aria-hidden /> : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
