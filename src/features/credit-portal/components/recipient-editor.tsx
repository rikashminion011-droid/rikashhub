"use client";

import { useEffect, useRef, useState } from "react";
import type { AddResult } from "@/features/quick-pay/components/inline-add";
import { PeoplePicker } from "@/features/quick-pay/components/people-picker";
import { cn } from "@/lib/utils";
import { resolveTyped, shareText, typedFrom, type CustomShares, type TypedShares } from "../model";
import { ShareSplit } from "./share-split";

const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((id) => b.includes(id));

/**
 * Choosing the recipients of a saved line. People are ticked in the list as many as needed and nothing is saved while the
 * list is open; it is saved once, when you press Done (or click away, or press Escape). That way the page does not refresh
 * under your hand between ticks, and the line shows what you picked straight away. With several people the list also asks how the
 * amount is shared, and it stays open until the amounts add up.
 */
export function RecipientEditor({
  ariaLabel,
  people,
  value,
  amountPaise,
  customShares,
  onSave,
  onAddPerson,
}: {
  ariaLabel: string;
  people: readonly { id: string; name: string }[];
  /** The recipients as last saved. */
  value: readonly string[];
  /** The amount of the line. */
  amountPaise: number;
  /** Each person's amount as last saved, when typed by hand; null when shared evenly. */
  customShares: CustomShares | null;
  /** Saves the new recipients and how the amount is shared. Should resolve once the save is done. */
  onSave: (ids: string[], customShares: CustomShares | null) => Promise<void>;
  onAddPerson: (name: string) => Promise<AddResult>;
}) {
  const [ids, setIds] = useState<string[]>([...value]);
  // Read when the list closes: the latest choice, even if the click that closed it came in the same moment as the last tick.
  const latest = useRef<string[]>([...value]);
  const [typed, setTyped] = useState<TypedShares>(() => typedFrom(customShares));
  const latestTyped = useRef<TypedShares>(typed);
  const [saving, setSaving] = useState(false);

  // When the saved value changes from outside (after a refresh, or a change in another tab), show it.
  const key = [...value].sort().map((id) => `${id}:${customShares?.[id] ?? ""}`).join(",");
  const [seen, setSeen] = useState(key);
  if (key !== seen) {
    setSeen(key);
    setIds([...value]);
    setTyped(typedFrom(customShares));
  }
  useEffect(() => {
    latest.current = ids;
    latestTyped.current = typed;
  }, [ids, typed]);

  const named = (list: readonly string[]) => list.map((id) => ({ id, name: people.find((p) => p.id === id)?.name ?? "Person" }));
  const now = resolveTyped(amountPaise, named(ids), typed);
  const note = now.error ? "" : shareText(amountPaise, named(ids), now.custom);

  return (
    <div className={cn("min-w-44 transition-opacity", saving && "opacity-60")} aria-busy={saving || undefined}>
      <PeoplePicker
        compact
        bare
        ariaLabel={ariaLabel}
        people={people}
        selected={ids}
        onChange={(next) => {
          latest.current = next;
          setIds(next);
        }}
        onAddPerson={onAddPerson}
        onClose={() => {
          const chosen = latest.current;
          const result = resolveTyped(amountPaise, named(chosen), latestTyped.current);
          if (result.error) return false;
          if (sameSet(chosen, value) && chosen.every((id) => result.custom?.[id] === customShares?.[id])) return;
          setSaving(true);
          void onSave(chosen, result.custom).finally(() => setSaving(false));
        }}
        footer={
          ids.length > 1 ? (
            <ShareSplit
              amountPaise={amountPaise}
              people={named(ids)}
              typed={typed}
              onChange={(next) => {
                latestTyped.current = next;
                setTyped(next);
              }}
            />
          ) : null
        }
      />
      {note ? <p className="px-2.5 pb-1 text-xs break-words text-muted-foreground tabular-nums">{note}</p> : null}
    </div>
  );
}
