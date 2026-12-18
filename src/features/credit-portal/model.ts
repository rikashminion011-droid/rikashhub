import { istDateOf, istInstant, istTimeOf } from "@/features/quick-pay/datetime";
import { shiftMonth } from "@/lib/date-range";
import { divideEvenly, formatINR, parseAmountInput } from "@/lib/finance";

/**
 * Credit Portal rules that need no database: reading an HDFC credit card statement, matching statement lines to unbilled
 * transactions, the utilization bar and how recipients are shown. All money is in integer paise.
 */

export interface StatementLine {
  /** The moment of the transaction (India time, as printed on the statement). */
  occurredAt: Date;
  /** What the statement says (merchant and city, or the charge). */
  details: string;
  debitPaise: number;
  creditPaise: number;
  /** Stops the same line being imported twice (the same line twice in one file is told apart by its position). */
  key: string;
}

export interface StatementSummary {
  totalCreditPaise: number | null;
  availableCreditPaise: number | null;
  totalDuePaise: number | null;
  statementDate: string | null;
  period: { from: string; to: string } | null;
}

const MONTHS: Record<string, string> = { Jan: "01", Feb: "02", Mar: "03", Apr: "04", May: "05", Jun: "06", Jul: "07", Aug: "08", Sep: "09", Oct: "10", Nov: "11", Dec: "12" };

/** "2,363.00" gives 236300. */
export function paiseOfText(text: string): number | null {
  const m = /^(\d{1,3}(?:,\d{2,3})*|\d+)(?:\.(\d{1,2}))?$/.exec(text.trim());
  if (!m) return null;
  const rupees = Number(m[1]!.replace(/,/g, ""));
  const paise = m[2] ? Number(m[2].padEnd(2, "0")) : 0;
  const total = rupees * 100 + paise;
  return Number.isSafeInteger(total) ? total : null;
}

// A transaction line: "17/09/2026| 20:18 AVENUE SUPERMARTS LIMITCHENNAI C 2,363.00 l". The rupee sign prints as "C"; a "+" in front
// of it is how the statement marks a credit (shown in green), everything else is a debit (black).
// After the amount comes the "l" bullet and sometimes a note the bank prints on that row, glued on with no space, for example
// "14/11/2026| 17:47 PAYTM RECHARGESNOIDA C 914.91 lOffers on your card". That note is words only (no digits), so the amount is
// still the last number on the line, and the note is ignored.
const LINE = /^(\d{2})\/(\d{2})\/(\d{4})\s*\|\s*(\d{2}):(\d{2})\s+(.+?)\s+(\+\s*)?C\s*([\d,]+(?:\.\d{1,2})?)\s*l?(?:\s*[A-Za-z][A-Za-z ]*)?\s*$/;

const normal = (text: string) => text.replace(/\s+/g, " ").trim();

/** Reads the transactions and the summary of an HDFC Bank credit card statement, from the text of each page. */
export function parseHdfcStatement(pages: readonly string[]): { lines: StatementLine[]; summary: StatementSummary; skipped: string[] } {
  const lines: StatementLine[] = [];
  const skipped: string[] = [];
  const seen = new Map<string, number>();

  for (const page of pages) {
    for (const raw of page.split(/\r?\n/)) {
      const text = normal(raw);
      if (!/^\d{2}\/\d{2}\/\d{4}/.test(text)) continue;
      const m = LINE.exec(text);
      if (!m) {
        skipped.push(text);
        continue;
      }
      const [, dd, mm, yyyy, hh, min, details, plus, amount] = m;
      const paise = paiseOfText(amount!);
      if (paise === null || paise <= 0) {
        skipped.push(text);
        continue;
      }
      let occurredAt: Date;
      try {
        occurredAt = istInstant(`${yyyy}-${mm}-${dd}`, `${hh}:${min}`);
      } catch {
        skipped.push(text);
        continue;
      }
      const credit = Boolean(plus);
      const base = `${yyyy}${mm}${dd}${hh}${min}|${credit ? "C" : "D"}|${paise}|${normal(details!).toLowerCase()}`;
      const n = (seen.get(base) ?? 0) + 1;
      seen.set(base, n);
      lines.push({ occurredAt, details: normal(details!), debitPaise: credit ? 0 : paise, creditPaise: credit ? paise : 0, key: `${base}|${n}` });
    }
  }

  const whole = pages.join("\n");
  const money = (re: RegExp) => {
    const m = re.exec(whole);
    return m ? paiseOfText(m[1]!) : null;
  };
  const limit = /TOTAL CREDIT LIMIT[\s\S]{0,80}?AVAILABLE CASH LIMIT\s*C\s*([\d,]+)\s*C\s*([\d,]+)\s*C\s*([\d,]+)/.exec(whole);
  const dateOf = (text: string | undefined) => {
    const m = /^(\d{1,2}) ([A-Za-z]{3}),? (\d{4})$/.exec((text ?? "").trim());
    return m && MONTHS[m[2]!] ? `${m[3]}-${MONTHS[m[2]!]}-${m[1]!.padStart(2, "0")}` : null;
  };
  const period = /Billing Period[\s\S]{0,200}?(\d{1,2} [A-Za-z]{3},? \d{4}) - (\d{1,2} [A-Za-z]{3},? \d{4})/.exec(whole);
  const statement = /Statement Date[\s\S]{0,200}?(\d{1,2} [A-Za-z]{3},? \d{4})/.exec(whole);
  const from = dateOf(period?.[1]);
  const to = dateOf(period?.[2]);

  return {
    lines,
    skipped,
    summary: {
      totalCreditPaise: limit ? paiseOfText(limit[1]!) : null,
      availableCreditPaise: limit ? paiseOfText(limit[2]!) : null,
      totalDuePaise: money(/TOTAL AMOUNT DUE\s*C\s*([\d,]+(?:\.\d{1,2})?)/),
      statementDate: dateOf(statement?.[1]),
      period: from && to ? { from, to } : null,
    },
  };
}

// ───────────────────────── Matching unbilled transactions to statement lines ─────────────────────────

export interface UnbilledCandidate {
  id: string;
  occurredAt: Date;
  kind: "DEBIT" | "CREDIT";
  amountPaise: number;
  recipientIds: readonly string[];
}

export interface StatementCandidate {
  id: string;
  occurredAt: Date;
  kind: "DEBIT" | "CREDIT";
  amountPaise: number;
  recipientIds: readonly string[];
}

/** How many days the statement may be dated after the purchase (a card posts a transaction a few days later). */
export const MAX_POSTING_DAYS = 4;

const DAY = 86_400_000;
const dayNumber = (d: Date) => Math.floor((Date.parse(`${istDateOf(d)}T00:00:00Z`) || 0) / DAY);
/** A time of day is known unless it is exactly midnight (statements print 00:00 for charges with no time). */
const hasTime = (d: Date) => istTimeOf(d) !== "00:00";

/**
 * Whether an unbilled transaction is the one a statement line shows, and how good the match is (higher is better; null is no
 * match). The amount and the kind (debit or credit) must be equal. If the statement line has recipients they must be the same
 * people as the unbilled one. The statement may be dated up to MAX_POSTING_DAYS after the purchase, never before it. When both
 * have a time of day, the closer times score higher.
 */
export function matchScore(unbilled: UnbilledCandidate, statement: StatementCandidate): number | null {
  if (unbilled.kind !== statement.kind || unbilled.amountPaise !== statement.amountPaise) return null;

  if (statement.recipientIds.length > 0 || unbilled.recipientIds.length > 0) {
    const a = new Set(unbilled.recipientIds);
    const b = new Set(statement.recipientIds);
    if (a.size !== b.size || [...a].some((id) => !b.has(id))) return null;
  }

  const days = dayNumber(statement.occurredAt) - dayNumber(unbilled.occurredAt);
  if (days < 0 || days > MAX_POSTING_DAYS) return null;

  let score = 100 - days * 10;
  if (hasTime(unbilled.occurredAt) && hasTime(statement.occurredAt)) {
    const minutes = Math.abs(statement.occurredAt.getTime() - unbilled.occurredAt.getTime()) / 60_000;
    score += minutes <= 5 ? 5 : minutes <= 60 ? 2 : 0;
  }
  return score;
}

/**
 * Pairs statement lines with unbilled transactions. Each unbilled transaction is used for one statement line at most and the
 * other way round, so nothing is counted twice. The best matches are paired first.
 */
export function reconcile(unbilled: readonly UnbilledCandidate[], statement: readonly StatementCandidate[]): { unbilledId: string; statementId: string }[] {
  const options: { u: string; s: string; score: number }[] = [];
  for (const u of unbilled) for (const s of statement) {
    const score = matchScore(u, s);
    if (score !== null) options.push({ u: u.id, s: s.id, score });
  }
  options.sort((a, b) => b.score - a.score);
  const usedU = new Set<string>();
  const usedS = new Set<string>();
  const pairs: { unbilledId: string; statementId: string }[] = [];
  for (const o of options) {
    if (usedU.has(o.u) || usedS.has(o.s)) continue;
    usedU.add(o.u);
    usedS.add(o.s);
    pairs.push({ unbilledId: o.u, statementId: o.s });
  }
  return pairs;
}

// ───────────────────────── Showing things ─────────────────────────

/** The credit bar: how much of the limit is used, as a percentage (0 to 100), and what is left. */
export function utilization(totalPaise: number, usedPaise: number): { usedPercent: number; balancePaise: number } {
  const balancePaise = Math.max(0, totalPaise - usedPaise);
  const usedPercent = totalPaise <= 0 ? 0 : Math.min(100, Math.max(0, Math.round((usedPaise / totalPaise) * 1000) / 10));
  return { usedPercent, balancePaise };
}

/**
 * One person's part of a line that is for several people: the amount divided evenly between everyone it is for. Netflix ₹200
 * for Rikash and Dhanush is ₹100 each; ₹200 for three is ₹66.67, ₹66.67 and ₹66.66. The odd paise go one each to the first
 * people in the list, exactly as Debt Management shares them, so this report and Debt Management always agree and the parts
 * always add up to the whole amount. A line for one person is that person's in full; someone not on the line gets 0. With
 * amounts typed by hand (`custom`), each person's part is the amount typed for them.
 */
export function recipientShare(amountPaise: number, recipientIds: readonly string[], partyId: string, custom: unknown = null): number {
  return sharesOf(amountPaise, recipientIds, custom).find((part) => part.id === partyId)?.paise ?? 0;
}

/** Amounts typed by hand for the people on a line, in paise by their id. A line without them is shared evenly. */
export type CustomShares = Readonly<Record<string, number>>;

/**
 * Saved amounts, if they still fit the line: for exactly its people, each above zero, together the whole amount. Otherwise null
 * (the people or the amount were changed since), and the line is shared evenly, so no money is ever lost or counted twice.
 */
export function usableShares(amountPaise: number, recipientIds: readonly string[], saved: unknown): CustomShares | null {
  if (!saved || typeof saved !== "object" || recipientIds.length < 2 || Object.keys(saved).length !== recipientIds.length) return null;
  const shares = saved as Record<string, unknown>;
  let sum = 0;
  for (const id of recipientIds) {
    const paise = shares[id];
    if (typeof paise !== "number" || !Number.isSafeInteger(paise) || paise <= 0) return null;
    sum += paise;
  }
  return sum === Math.abs(amountPaise) ? (saved as CustomShares) : null;
}

/** Each person's part of a line: the amounts typed by hand when there are any, else the amount divided evenly. A minus amount gives minus parts. */
export function sharesOf(amountPaise: number, recipientIds: readonly string[], custom: unknown = null): { id: string; paise: number }[] {
  const typed = usableShares(amountPaise, recipientIds, custom);
  if (!typed) return divideEvenly(amountPaise, recipientIds);
  return recipientIds.map((id) => ({ id, paise: amountPaise < 0 ? -typed[id]! : typed[id]! }));
}

/** The text in each person's amount box, by their id. People who are not here (or whose box is empty) share what is left. */
export type TypedShares = Readonly<Record<string, string>>;

export const typedFrom = (custom: CustomShares | null): TypedShares => Object.fromEntries(Object.entries(custom ?? {}).map(([id, paise]) => [id, (paise / 100).toFixed(2)]));

/**
 * Works out each person's part from what is typed. `custom` is what to save: null when it comes to an even share. `error` says
 * what is wrong when the parts cannot be saved.
 */
export function resolveTyped(amountPaise: number, people: readonly { id: string; name: string }[], typed: TypedShares): { parts: { id: string; paise: number }[]; custom: CustomShares | null; error: string | null } {
  const isOpen = (id: string) => !typed[id]?.trim();
  const ids = people.map((p) => p.id);
  const even = divideEvenly(amountPaise, ids);
  if (people.length < 2 || ids.every(isOpen)) return { parts: even, custom: null, error: null };

  const given = new Map<string, number>();
  let error: string | null = null;
  for (const p of people) {
    if (isOpen(p.id)) continue;
    const paise = parseAmountInput(typed[p.id]!);
    if (paise === null) error ??= `Type an amount like 250 or 99.50 for ${p.name}.`;
    given.set(p.id, paise ?? 0);
  }
  const left = amountPaise - [...given.values()].reduce((s, x) => s + x, 0);
  const open = ids.filter(isOpen);
  for (const part of divideEvenly(Math.max(0, left), open)) given.set(part.id, part.paise);
  const parts = ids.map((id) => ({ id, paise: given.get(id) ?? 0 }));

  if (left < 0) error ??= `${formatINR(-left)} too much.`;
  else if (left > 0 && open.length === 0) error ??= `${formatINR(left)} left to give.`;
  const nothing = people.find((p) => !given.get(p.id));
  if (nothing) error ??= `Give ${nothing.name} an amount, or untick them.`;
  if (error || parts.every((p, i) => p.paise === even[i]?.paise)) return { parts, custom: null, error };
  return { parts, custom: Object.fromEntries(parts.map((p) => [p.id, p.paise])), error: null };
}

/** How a line is shared, in words: "₹472.00 each", or "OFFICE ₹500.00 · Mukesh ₹444.00". Empty for one person. */
export function shareText(amountPaise: number, people: readonly { id: string; name: string }[], custom: CustomShares | null): string {
  if (people.length < 2 || amountPaise <= 0) return "";
  const typed = usableShares(amountPaise, people.map((p) => p.id), custom);
  // No line break between a name and its amount.
  if (typed) return people.map((p) => `${p.name}\u00A0${formatINR(typed[p.id]!)}`).join(" · ");
  return `${amountPaise % people.length === 0 ? "" : "≈ "}${formatINR(Math.round(amountPaise / people.length))} each`;
}

/** "Mukesh" for one person, "Mukesh +3 More" for four. */
export function recipientSummary(names: readonly string[]): { first: string; more: number } {
  return { first: names[0] ?? "", more: Math.max(0, names.length - 1) };
}

/** True for the HDFC portal. Its statement runs from the 16th to the 15th, so it opens on that cycle instead of a calendar month. */
export const isHdfcPortal = (name: string) => name.normalize("NFKC").trim().toLowerCase() === "hdfc";

/**
 * HDFC's period when nothing else is chosen: the 15th of last month to the 15th of this month. `today` is YYYY-MM-DD.
 */
/** HDFC's Unbilled period to open on: the 16th of this month to the 15th of next month. */
export function hdfcUnbilledCycle(today: string): { from: string; to: string } {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  const nextY = m === 12 ? y + 1 : y;
  const nextM = m === 12 ? 1 : m + 1;
  const two = (n: number) => String(n).padStart(2, "0");
  return { from: `${y}-${two(m)}-16`, to: `${nextY}-${two(nextM)}-15` };
}

export function hdfcCycle(today: string): { from: string; to: string } {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  const prevY = m === 1 ? y - 1 : y;
  const prevM = m === 1 ? 12 : m - 1;
  const two = (n: number) => String(n).padStart(2, "0");
  return { from: `${prevY}-${two(prevM)}-15`, to: `${y}-${two(m)}-15` };
}

// ───────────────────────── Statements by uploaded file ─────────────────────────

/*
 * A statement is named by the month its cycle starts in: "2026-11" is "Nov Transactions (15 Nov to 15 Dec)". A line belongs to the
 * file it was uploaded with, not to its date: both files can have lines dated the 15th.
 */

const MONTH_SHORT = Object.keys(MONTHS);

/** The statement a date falls in when the file is not known. A cycle ends on the 15th, so the 15th is in the one before. */
export function statementMonthOf(date: string): string {
  const month = date.slice(0, 7);
  return Number(date.slice(8, 10)) > 15 ? month : shiftMonth(month, -1);
}

/** The statement a file is: from its billing period, else its statement date, else the cycle most of its lines fall in. */
export function statementMonthOfFile(summary: Pick<StatementSummary, "period" | "statementDate"> | null, dates: readonly string[]): string | null {
  if (summary?.period) return summary.period.from.slice(0, 7);
  if (summary?.statementDate) return shiftMonth(summary.statementDate.slice(0, 7), -1);
  const count = new Map<string, number>();
  for (const d of dates) count.set(statementMonthOf(d), (count.get(statementMonthOf(d)) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
}

/** "Nov Transactions (15 Nov to 15 Dec)", with the year when it is not `year`. */
export function statementLabel(month: string, year?: string): string {
  const name = (m: string) => MONTH_SHORT[Number(m.slice(5, 7)) - 1] ?? "";
  return `${name(month)}${year && month.slice(0, 4) !== year ? ` ${month.slice(0, 4)}` : ""} Transactions (15 ${name(month)} to 15 ${name(shiftMonth(month, 1))})`;
}

/** The statement a 15th to 15th period stands for (15 Nov to 15 Dec is "2026-11"), or null for any other period. */
export function statementMonthOfCycle(range: { from: string | null; to: string | null }): string | null {
  if (!range.from?.endsWith("-15") || !range.to?.endsWith("-15")) return null;
  const month = range.from.slice(0, 7);
  return shiftMonth(month, 1) === range.to.slice(0, 7) ? month : null;
}
