import { MONTH_NAMES, ordinalSuffix } from "@/features/quick-pay/date-format";
import { addDays } from "@/lib/date-range";

/** Monthly Due maths. Pure functions on paise, so the page, the server and the tests agree. */

/** What the two typed lists are called everywhere. */
export const EXPENSES_TITLE = "My Monthly Expenses / My Debt";
export const BILLS_TITLE = "My Monthly Bills";

export const DEFAULT_EXPENSE_NAME = "Room Rent";
export const MAX_EXPENSE_ROWS = 40;

export interface Balances {
  /** What the chosen recipients still owe (their remaining amount) for the period. */
  debtPaise: number;
  /** My monthly bills for the months of the period. */
  billsPaise: number;
  /** Everything that is yours for the period: food, your shopping, your credit portal share, and my monthly expenses (those ticked). */
  myDuePaise: number;
  /** The money in all your banks now (Update Balance). */
  oldPaise: number;
}

/**
 * What the dues change (myBalancePaise) = Debt Amount - My Monthly Bills - My Due.
 * The balance once they are settled, "Balance on <date>" (newBalancePaise) = Balance Amount (every account) + that.
 */
export function computeBalances({ debtPaise, billsPaise, myDuePaise, oldPaise }: Balances): { myBalancePaise: number; newBalancePaise: number } {
  const myBalancePaise = debtPaise - billsPaise - myDuePaise;
  return { myBalancePaise, newBalancePaise: oldPaise + myBalancePaise };
}

/** Month keys ("2026-11") from one day to another, oldest first. */
export function monthsOfRange(from: string, to: string): string[] {
  const [a, b] = from <= to ? [from, to] : [to, from];
  const out: string[] = [];
  let y = Number(a.slice(0, 4));
  let m = Number(a.slice(5, 7));
  const endY = Number(b.slice(0, 4));
  const endM = Number(b.slice(5, 7));
  while ((y < endY || (y === endY && m <= endM)) && out.length < 1200) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    if (++m > 12) {
      m = 1;
      y++;
    }
  }
  return out;
}

/** The exact date of a row ("2026-11-05"), or "" when only its month was chosen. */
export const itemDate = (row: { month: string; day?: number | null }) => (row.day ? `${row.month}-${String(row.day).padStart(2, "0")}` : "");

const lastDay = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();

/** Whether the month has this day (31 November is not a date). */
export const dayInMonth = (month: string, day: number) => Number.isInteger(day) && day >= 1 && day <= lastDay(month);

/** The key a monthly bill is ticked by: its month and name, so it keeps its tick when the list is saved again. */
export const billKey = (row: { month: string; name: string }) => `${row.month}:${row.name.trim().replace(/\s+/g, " ").toLowerCase()}`;

/** The boxes of Monthly Due that can have their own dates. */
export const DUE_BOXES = ["myDue", "bills", "debt"] as const;
export type DueBox = (typeof DUE_BOXES)[number];

export interface BoxPeriod {
  from: string;
  to: string;
  all: boolean;
  /** Whether the box has dates of its own (else it follows the page). */
  own: boolean;
}

/** A dated row counts on its date; a row with only a month counts when the period touches that month. */
export const inPeriod = (row: { month: string; day?: number | null }, range: { from: string; to: string }) => {
  const date = itemDate(row);
  return date ? date >= range.from && date <= range.to : row.month >= range.from.slice(0, 7) && row.month <= range.to.slice(0, 7);
};

export interface DueTickState {
  myDue: { food: boolean; hdfc: boolean; shopping: boolean; expenses: boolean };
  balance: { debt: boolean; bills: boolean; myDue: boolean };
  billsOff: readonly string[];
  debtOff: readonly string[];
  debtItemsOff: readonly string[];
  hdfcOff: readonly string[];
  shoppingOff: readonly string[];
}

/** One amount with a tick of its own. */
interface Tickable {
  id: string;
  amountPaise: number;
}

/** The key one transaction of a recipient is ticked by (a split belongs to several people, so the person is part of it). */
export const debtItemKey = (partyId: string, itemId: string) => `${partyId}:${itemId}`;

const sumTicked = (items: readonly Tickable[], off: ReadonlySet<string>) => items.reduce((s, i) => s + (off.has(i.id) ? 0 : i.amountPaise), 0);

/** What a recipient still owes from the transactions that are ticked; nothing when the recipient is left out. */
export function countedDebt(person: { partyId: string; remainingPaise: number; items: readonly Tickable[] }, t: Pick<DueTickState, "debtOff" | "debtItemsOff">): number {
  if (t.debtOff.includes(person.partyId)) return 0;
  const off = new Set(t.debtItemsOff);
  return person.remainingPaise - person.items.reduce((s, i) => s + (off.has(debtItemKey(person.partyId, i.id)) ? i.amountPaise : 0), 0);
}

/**
 * The Monthly Due figures with only the ticked parts counted: My Due (its ticked parts, without the lines left out), My Monthly
 * Bills (ticked bills), Debt Amount (ticked recipients and transactions), and the balance once the ticked ones are settled.
 */
export function tickedFigures(
  o: {
    food: { totalPaise: number };
    hdfc: { items: readonly Tickable[] };
    shopping: { items: readonly Tickable[] };
    expenses: { totalPaise: number };
    bills: { rows: readonly { month: string; name: string; amountPaise: number }[] };
    debt: { people: readonly { partyId: string; remainingPaise: number; items: readonly Tickable[] }[] };
    updateBalance: { totalPaise: number };
  },
  t: DueTickState,
): { hdfcPaise: number; shoppingPaise: number; myDuePaise: number; billsPaise: number; debtPaise: number; myBalancePaise: number; newBalancePaise: number } {
  const hdfcPaise = sumTicked(o.hdfc.items, new Set(t.hdfcOff));
  const shoppingPaise = sumTicked(o.shopping.items, new Set(t.shoppingOff));
  const myDuePaise = (t.myDue.food ? o.food.totalPaise : 0) + (t.myDue.hdfc ? hdfcPaise : 0) + (t.myDue.shopping ? shoppingPaise : 0) + (t.myDue.expenses ? o.expenses.totalPaise : 0);
  const billsOff = new Set(t.billsOff);
  const billsPaise = o.bills.rows.reduce((s, r) => s + (billsOff.has(billKey(r)) ? 0 : r.amountPaise), 0);
  const debtPaise = o.debt.people.reduce((s, p) => s + countedDebt(p, t), 0);
  const { myBalancePaise, newBalancePaise } = computeBalances({
    debtPaise: t.balance.debt ? debtPaise : 0,
    billsPaise: t.balance.bills ? billsPaise : 0,
    myDuePaise: t.balance.myDue ? myDuePaise : 0,
    oldPaise: o.updateBalance.totalPaise,
  });
  return { hdfcPaise, shoppingPaise, myDuePaise, billsPaise, debtPaise, myBalancePaise, newBalancePaise };
}

type DatedRow = { month: string; day?: number | null; name: string };

/** The latest due date among the monthly expenses and bills that are counted, or null when none of them has an exact date. */
export function latestDueDate(o: { expenses: { rows: readonly DatedRow[] }; bills: { rows: readonly DatedRow[] } }, t: DueTickState): string | null {
  const off = new Set(t.billsOff);
  const rows = [...(t.balance.myDue && t.myDue.expenses ? o.expenses.rows : []), ...(t.balance.bills ? o.bills.rows.filter((r) => !off.has(billKey(r))) : [])];
  return rows.map(itemDate).reduce((latest, d) => (d > latest ? d : latest), "") || null;
}

/** "Balance on 6th December" when the latest due date is 5 December: the day after everything is paid. Without a due date, "Balance after dues". */
export function balanceOnTitle(latestDue: string | null): string {
  if (!latestDue) return "Balance after dues";
  const next = addDays(latestDue, 1);
  const day = Number(next.slice(8, 10));
  return `Balance on ${day}${ordinalSuffix(day)} ${MONTH_NAMES[Number(next.slice(5, 7)) - 1]}`;
}
