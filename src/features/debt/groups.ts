import type { DebtItem, DebtSource } from "./types";

/**
 * The category wise view of a person's transactions: grouped by where they were entered. Quick Entry; Credit Portal, with each
 * portal's statement and unbilled apart; Shopping Records, with each purchase apart ("DMart 1", "DMart 2"); debts added by hand;
 * and the payments received, which take away. Every transaction is in exactly one group, so the groups add up to the person's total.
 * Pure, so Monthly Due, Debt Management and the tests agree.
 */

export type GroupableItem = Pick<DebtItem, "id" | "source" | "related" | "amountPaise" | "purchase">;

export interface ItemGroup<T extends GroupableItem = DebtItem> {
  key: string;
  title: string;
  /** What the group adds to what is owed; minus for payments and refunds. */
  totalPaise: number;
  /** Every transaction of the group, in the order given. */
  items: T[];
  /** The parts of Credit Portal and Shopping Records; empty for the rest. */
  parts: ItemGroup<T>[];
}

const GROUPS: { key: string; title: string; sources: DebtSource[]; partOf?: (i: GroupableItem) => { key: string; title: string } }[] = [
  { key: "quick", title: "Quick Entry", sources: ["SPLIT", "DEBT"] },
  { key: "portal", title: "Credit Portal", sources: ["CREDIT_PORTAL"], partOf: (i) => ({ key: i.related, title: i.related }) },
  { key: "shopping", title: "Shopping Records", sources: ["SHOPPING"], partOf: (i) => ({ key: i.id.split(":")[1] ?? i.id, title: i.purchase || i.related }) },
  { key: "manual", title: "Added debt", sources: ["MANUAL"] },
  { key: "paid", title: "Payments received", sources: ["PAYMENT"] },
];

/** What an item adds to what is owed. A payment takes away, whichever sign it comes with. */
export const owedPaise = (i: Pick<DebtItem, "source" | "amountPaise">) => (i.source === "PAYMENT" ? -Math.abs(i.amountPaise) : i.amountPaise);
const sum = (items: readonly GroupableItem[]) => items.reduce((s, i) => s + owedPaise(i), 0);

/** The groups that have something in them, in a fixed order; transactions and parts keep the order they come in. */
export function groupItems<T extends GroupableItem>(items: readonly T[]): ItemGroup<T>[] {
  return GROUPS.flatMap(({ key, title, sources, partOf }) => {
    const own = items.filter((i) => sources.includes(i.source));
    if (own.length === 0) return [];
    const parts = new Map<string, ItemGroup<T>>();
    if (partOf) {
      for (const i of own) {
        const p = partOf(i);
        const part = parts.get(p.key);
        if (part) part.items.push(i);
        else parts.set(p.key, { key: `${key}:${p.key}`, title: p.title, totalPaise: 0, items: [i], parts: [] });
      }
      for (const part of parts.values()) part.totalPaise = sum(part.items);
    }
    return [{ key, title, totalPaise: sum(own), items: own, parts: [...parts.values()] }];
  });
}
