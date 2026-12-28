"use client";

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { ChoiceControl } from "@/components/shared/choice-control";
import { formatINR } from "@/lib/finance";
import { cn } from "@/lib/utils";
import { groupItems, owedPaise, type ItemGroup } from "../groups";
import { whenOf } from "../recipient-view";
import type { DebtItem } from "../types";

/** How a person's transactions are listed: by date, or grouped by where they were entered. */
export type ListView = "date" | "category";

const VIEWS = [
  { value: "date", label: "Date wise" },
  { value: "category", label: "Category wise" },
] as const satisfies readonly { value: ListView; label: string }[];

/** Kept in this browser and shared by Monthly Due and Debt Management, so the choice stays from page to page. */
const KEY = "rikash.debt.view";
const listeners = new Set<() => void>();
/** The choice for this visit when the browser's storage is blocked. */
let current: ListView | null = null;

const read = (): ListView => {
  if (current) return current;
  try {
    return window.localStorage.getItem(KEY) === "category" ? "category" : "date";
  } catch {
    return "date";
  }
};
const subscribe = (changed: () => void) => {
  listeners.add(changed);
  return () => {
    listeners.delete(changed);
  };
};
const choose = (view: ListView) => {
  current = view;
  try {
    window.localStorage.setItem(KEY, view);
  } catch {
    /* storage is blocked: the choice lasts until the page is reloaded */
  }
  for (const changed of listeners) changed();
};

export function useListView(): [ListView, (view: ListView) => void] {
  return [useSyncExternalStore(subscribe, read, () => "date"), choose];
}

export function ListViewSwitch({ className }: { className?: string }) {
  const [view, setView] = useListView();
  return <ChoiceControl choices={VIEWS} value={view} onChange={setView} label="List" size="sm" className={className} />;
}

export const signedINR = (paise: number) => (paise < 0 ? `−${formatINR(-paise)}` : formatINR(paise));

/** Transactions grouped by where they were entered, each group with its amount; press one to see what is in it. */
export function GroupedItems({ items, action }: { items: readonly DebtItem[]; /** A button at the end of a transaction, such as edit. */ action?: (item: DebtItem) => ReactNode }) {
  const groups = groupItems(items);
  return (
    <div className="overflow-hidden rounded-xl border bg-card text-sm">
      <ul className="divide-y">
        {groups.map((g) => (
          <Group key={g.key} group={g} action={action} />
        ))}
      </ul>
      <p className="flex justify-between gap-4 border-t bg-muted/40 px-3 py-2.5 font-semibold tabular-nums">
        <span>Total</span>
        <span>{signedINR(groups.reduce((s, g) => s + g.totalPaise, 0))}</span>
      </p>
    </div>
  );
}

function Group({ group: g, action }: { group: ItemGroup; action?: (item: DebtItem) => ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <li>
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex min-h-11 w-full items-center justify-between gap-3 px-3 py-2 text-left font-semibold outline-none hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset">
        <span className="flex min-w-0 items-center gap-1.5">
          <ChevronDown className={cn("size-4 shrink-0 transition-transform", !open && "-rotate-90")} aria-hidden />
          <span className="min-w-0 break-words">
            {g.title} <span className="text-xs font-normal text-muted-foreground tabular-nums">({g.items.length})</span>
          </span>
        </span>
        <span className={cn("shrink-0 tabular-nums", g.totalPaise < 0 && "text-success")}>{signedINR(g.totalPaise)}</span>
      </button>
      {open ? (
        <ul className="ml-3 divide-y border-t border-l sm:ml-5">
          {g.parts.length > 0
            ? g.parts.map((p) => <Group key={p.key} group={p} action={action} />)
            : g.items.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-3 px-3 py-2">
                  <span className="min-w-0 break-words">
                    {i.href ? (
                      <Link href={i.href} className="underline-offset-4 hover:underline">
                        {i.reason || "Open"}
                      </Link>
                    ) : (
                      i.reason || "—"
                    )}
                    <span className="block text-xs text-muted-foreground">{[whenOf(i.occurredAt), i.category, i.related === g.title ? "" : i.related].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1">
                    <span className={cn("font-medium tabular-nums", owedPaise(i) < 0 && "text-success")}>{signedINR(owedPaise(i))}</span>
                    {action?.(i)}
                  </span>
                </li>
              ))}
        </ul>
      ) : null}
    </li>
  );
}
