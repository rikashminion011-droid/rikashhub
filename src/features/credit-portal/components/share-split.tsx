"use client";

import { useRef, useState } from "react";
import { formatINR } from "@/lib/finance";
import { cn } from "@/lib/utils";
import { resolveTyped, type TypedShares } from "../model";

/**
 * How an amount for several people is shared: equally, or with an amount typed for each. Typing in a box switches to custom
 * amounts. The boxes left alone share what remains, so with two people the second amount fills itself in.
 */
export function ShareSplit({
  amountPaise,
  people,
  typed,
  onChange,
}: {
  /** Null while no amount has been typed yet. */
  amountPaise: number | null;
  people: readonly { id: string; name: string }[];
  typed: TypedShares;
  onChange: (next: TypedShares) => void;
}) {
  const [custom, setCustom] = useState(Object.keys(typed).length > 0);
  // The boxes typed in since this opened: typing in another box never changes those.
  const [touched, setTouched] = useState<readonly string[]>([]);
  const root = useRef<HTMLDivElement>(null);
  if (people.length < 2) return null;
  if (!amountPaise) return <p className="text-xs text-muted-foreground">Type the amount first, then share it here.</p>;

  const { parts, error } = resolveTyped(amountPaise, people, typed);

  function type(id: string, text: string) {
    // With two people the other one always takes the rest, whichever box was typed in first.
    const mine = people.length === 2 ? [id] : [...new Set([...touched, id])];
    const next: Record<string, string> = { ...typed, [id]: text };
    if (people.every((p) => p.id in next)) {
      const free = people.findLast((p) => !mine.includes(p.id));
      if (free) delete next[free.id];
    }
    setTouched(mine);
    setCustom(true);
    onChange(next);
  }

  function choose(own: boolean) {
    setCustom(own);
    if (own) return root.current?.querySelector("input")?.focus();
    setTouched([]);
    onChange({});
  }

  return (
    <div
      ref={root}
      role="group"
      aria-label="How it is shared"
      className="space-y-1.5"
    >
      <div role="radiogroup" aria-label="Share" className="grid grid-cols-2 gap-0.5 rounded-lg bg-muted p-0.5 text-xs font-semibold">
        {([[false, "Split equally"], [true, "Custom amounts"]] as const).map(([own, label]) => (
          <button key={label} type="button" role="radio" aria-checked={custom === own} onClick={() => choose(own)} className={cn("h-7 rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50", custom === own ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground")}>
            {label}
          </button>
        ))}
      </div>
      <ul className="max-h-44 space-y-1 overflow-y-auto p-0.5">
        {people.map((p, i) => (
          <li key={p.id} className="flex items-center gap-2 pl-1.5">
            <span className="min-w-0 flex-1 truncate text-sm" title={p.name}>{p.name}</span>
            <span className="relative w-28 shrink-0">
              <span aria-hidden className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-xs text-muted-foreground">₹</span>
              <input
                aria-label={`${p.name}: amount`}
                aria-invalid={error && typed[p.id] ? true : undefined}
                inputMode="decimal"
                autoComplete="off"
                value={typed[p.id] ?? (parts[i]!.paise / 100).toFixed(2)}
                onFocus={(e) => e.target.select()}
                onChange={(e) => type(p.id, e.target.value)}
                onBlur={() => {
                  // An emptied box goes back to sharing what is left.
                  if (typed[p.id] === undefined || typed[p.id]!.trim()) return;
                  onChange(Object.fromEntries(Object.entries(typed).filter(([id]) => id !== p.id)));
                }}
                className="h-8 w-full rounded-md border border-input bg-background pr-2 pl-5 text-right text-base tabular-nums outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 sm:text-sm"
              />
            </span>
          </li>
        ))}
      </ul>
      {error ? (
        <p role="alert" className="px-1.5 text-xs text-destructive">{error}</p>
      ) : (
        <p className="px-1.5 text-right text-xs text-muted-foreground tabular-nums">Total {formatINR(amountPaise)}</p>
      )}
    </div>
  );
}
