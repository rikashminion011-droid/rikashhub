/**
 * The "Others" choice, the same everywhere: when Others is chosen, a box asks for the detail ("Local Vegetable Shop"), the
 * detail is saved with the record, and the record shows "Others – Local Vegetable Shop". An option counts as Others when its
 * name is Others or Other (any case), so a category or bank you named that way works too.
 */

export const OTHERS_DETAIL_MAX = 100;

export const isOthersName = (name: string | null | undefined) => /^\s*others?\s*$/i.test(name ?? "");

/** "Others – Local Vegetable Shop", or just the label when there is no detail. */
export const withOthersDetail = (label: string, detail: string | null | undefined) => (detail && detail.trim() ? `${label} – ${detail.trim()}` : label);

export const cleanOthersDetail = (text: string | null | undefined) => (text ?? "").replace(/\s+/g, " ").trim().slice(0, OTHERS_DETAIL_MAX);

/** The details typed for the Others choices of one transaction. */
export interface OthersDetail {
  category?: string;
  bank?: string;
  creditedBy?: string;
}

const KEYS = ["category", "bank", "creditedBy"] as const;

/** Only the details that were typed, tidied. */
export function cleanOthers(detail: OthersDetail | null | undefined): OthersDetail {
  const out: OthersDetail = {};
  for (const k of KEYS) {
    const v = cleanOthersDetail(detail?.[k]);
    if (v) out[k] = v;
  }
  return out;
}

/** Kept in the transaction's notes as {"others":{…}}; null when there is nothing to keep. */
export function writeOthers(detail: OthersDetail | null | undefined): string | null {
  const clean = cleanOthers(detail);
  return Object.keys(clean).length > 0 ? JSON.stringify({ others: clean }) : null;
}

/** Reads what writeOthers kept. Anything else in the notes reads as no details. */
export function readOthers(notes: string | null | undefined): OthersDetail {
  if (!notes || !notes.startsWith("{")) return {};
  try {
    const parsed = JSON.parse(notes) as { others?: unknown };
    return parsed.others && typeof parsed.others === "object" ? cleanOthers(parsed.others as OthersDetail) : {};
  } catch {
    return {};
  }
}
