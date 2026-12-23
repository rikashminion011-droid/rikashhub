import { divideEvenly } from "@/lib/finance";

/** Who each part of a purchase is for. The same rules as Debt Management: an item is split evenly between its recipients, and an item with none is shared by the purchase's own recipients. */

export interface PersonTotal {
  id: string;
  paise: number;
  /** How many items this person has a part in. */
  items: number;
}

export function recipientTotals(lines: readonly { totalPaise: number; recipientIds: readonly string[] }[], fallback: readonly string[]): { people: PersonTotal[]; unassignedPaise: number } {
  const totals = new Map<string, PersonTotal>();
  let unassignedPaise = 0;
  for (const l of lines) {
    if (l.totalPaise === 0) continue;
    const ids = l.recipientIds.length > 0 ? l.recipientIds : fallback;
    if (ids.length === 0) unassignedPaise += l.totalPaise;
    for (const s of divideEvenly(l.totalPaise, ids)) {
      const now = totals.get(s.id) ?? { id: s.id, paise: 0, items: 0 };
      totals.set(s.id, { ...now, paise: now.paise + s.paise, items: now.items + 1 });
    }
  }
  return { people: [...totals.values()].sort((a, b) => b.paise - a.paise), unassignedPaise };
}
