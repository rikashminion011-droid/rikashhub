/** Monthly Due maths. Pure functions on paise, so the page, the server and the tests agree. */

export const DEFAULT_EXPENSE_NAME = "Room Rent";
export const MAX_EXPENSE_ROWS = 40;

export interface Balances {
  /** What the chosen recipients still owe (their remaining amount) for the period. */
  debtPaise: number;
  /** My monthly bills for the months of the period. */
  billsPaise: number;
  /** Everything that is yours for the period: food, your shopping, your credit portal share, and my other expenses (those ticked). */
  myDuePaise: number;
  /** The money in all your banks now (Update Balance). */
  oldPaise: number;
}

/**
 * My Balance = Debt Amount - My monthly bills - My Due.
 * New Balance = Update Balance total + My Balance.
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
}

/**
 * The Monthly Due figures with only the ticked parts counted: My Due (its ticked parts), My monthly bills (ticked bills),
 * Debt Amount (ticked recipients), My Balance (its ticked terms) and New Balance (Update Balance + My Balance).
 */
export function tickedFigures(
  o: {
    food: { totalPaise: number };
    hdfc: { totalPaise: number };
    shopping: { totalPaise: number };
    expenses: { totalPaise: number };
    bills: { rows: readonly { month: string; name: string; amountPaise: number }[] };
    debt: { people: readonly { partyId: string; remainingPaise: number }[] };
    debtAmountPaise: number;
    updateBalance: { totalPaise: number };
  },
  t: DueTickState,
): { myDuePaise: number; billsPaise: number; debtPaise: number; myBalancePaise: number; newBalancePaise: number } {
  const myDuePaise = (t.myDue.food ? o.food.totalPaise : 0) + (t.myDue.hdfc ? o.hdfc.totalPaise : 0) + (t.myDue.shopping ? o.shopping.totalPaise : 0) + (t.myDue.expenses ? o.expenses.totalPaise : 0);
  const billsOff = new Set(t.billsOff);
  const billsPaise = o.bills.rows.reduce((s, r) => s + (billsOff.has(billKey(r)) ? 0 : r.amountPaise), 0);
  const debtOff = new Set(t.debtOff);
  const debtPaise = o.debtAmountPaise - o.debt.people.reduce((s, p) => s + (debtOff.has(p.partyId) ? p.remainingPaise : 0), 0);
  const { myBalancePaise, newBalancePaise } = computeBalances({
    debtPaise: t.balance.debt ? debtPaise : 0,
    billsPaise: t.balance.bills ? billsPaise : 0,
    myDuePaise: t.balance.myDue ? myDuePaise : 0,
    oldPaise: o.updateBalance.totalPaise,
  });
  return { myDuePaise, billsPaise, debtPaise, myBalancePaise, newBalancePaise };
}
