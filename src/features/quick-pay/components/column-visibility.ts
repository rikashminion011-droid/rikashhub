"use client";

import { useCallback, useSyncExternalStore } from "react";

/** The Transaction History columns that can be hidden (Date & Time and the ⋮ menu always show). */
export const TX_COLUMNS = [
  { id: "reason", label: "Reason" },
  { id: "category", label: "Category" },
  { id: "through", label: "Through" },
  { id: "debit", label: "Debit" },
  { id: "credit", label: "Credit" },
  { id: "balances", label: "Balances" },
  { id: "split", label: "Split" },
  { id: "creditedBy", label: "Credited By" },
] as const;

export type TxColumn = (typeof TX_COLUMNS)[number]["id"];

const KEY = "tx-history-hidden-columns";
const EVENT = "tx-history-columns";
const NONE = "[]";

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

const read = () => {
  try {
    return window.localStorage.getItem(KEY) ?? NONE;
  } catch {
    return NONE;
  }
};

/**
 * The columns hidden with the Columns menu, kept on this device. The menu (in the filter bar) and the table share it, so a
 * change in one shows in the other straight away.
 */
export function useHiddenColumns(): { hidden: ReadonlySet<TxColumn>; toggle: (id: TxColumn) => void; showAll: () => void } {
  const raw = useSyncExternalStore(subscribe, read, () => NONE);
  let list: TxColumn[] = [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) list = parsed.filter((x): x is TxColumn => TX_COLUMNS.some((c) => c.id === x));
  } catch {
    list = [];
  }
  const hidden = new Set(list);

  const save = useCallback((next: TxColumn[]) => {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // Private mode: the choice lasts until the page reloads.
    }
    window.dispatchEvent(new Event(EVENT));
  }, []);

  return {
    hidden,
    toggle: (id) => save(hidden.has(id) ? list.filter((x) => x !== id) : [...list, id]),
    showAll: () => save([]),
  };
}
