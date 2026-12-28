/**
 * Moving a date range to the one before or after it, for the ‹ › arrows beside every date filter. Pure functions on
 * "YYYY-MM-DD" strings (calendar dates, no time zone), so they behave the same in the browser and on the server.
 */

/** The start of "All time": earlier than anything this app has recorded. */
export const ALL_TIME_FROM = "2000-01-01";

const two = (n: number) => String(n).padStart(2, "0");
const parts = (date: string) => ({ y: Number(date.slice(0, 4)), m: Number(date.slice(5, 7)), d: Number(date.slice(8, 10)) });

/** Days in a month (m is 1 to 12). */
export const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** The last day of the month a date is in. */
export function endOfMonth(date: string): string {
  const { y, m } = parts(date);
  return `${y}-${two(m)}-${two(daysInMonth(y, m))}`;
}

/** A date moved by whole days. */
export function addDays(date: string, days: number): string {
  const { y, m, d } = parts(date);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return `${t.getUTCFullYear()}-${two(t.getUTCMonth() + 1)}-${two(t.getUTCDate())}`;
}

/** A date moved by whole months. A day that does not exist in the new month becomes its last day (31 Jan + 1 month = 28 or 29 Feb). */
export function addMonthsClamped(date: string, months: number, day = parts(date).d): string {
  const { y, m } = parts(date);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return `${ny}-${two(nm)}-${two(Math.min(day, daysInMonth(ny, nm)))}`;
}

/** "2026-11" moved by whole months. */
export function shiftMonth(month: string, by: number): string {
  return addMonthsClamped(`${month}-01`, by).slice(0, 7);
}

const isFirst = (date: string) => date.endsWith("-01");
const isLast = (date: string) => date === endOfMonth(date);

/**
 * The range just before (dir -1) or just after (dir 1) the given one, of the same kind:
 * - whole months (1 Nov to 30 Nov, or 1 Oct to 31 Dec) move by as many months;
 * - a cycle that runs from a day of one month to the same day, or the day before, some months later (15 Oct to 15 Nov,
 *   16 Oct to 15 Nov) moves by that many months, keeping its days (and clamping them to real dates);
 * - anything else moves by its own length in days, so the new range touches the old one.
 */
export function shiftRange(from: string, to: string, dir: -1 | 1): { from: string; to: string } {
  if (from > to) [from, to] = [to, from];
  const a = parts(from);
  const b = parts(to);
  const monthSpan = (b.y - a.y) * 12 + (b.m - a.m);

  if (isFirst(from) && isLast(to)) {
    const k = monthSpan + 1;
    const nextFrom = addMonthsClamped(from, dir * k);
    return { from: nextFrom, to: endOfMonth(addMonthsClamped(nextFrom, k - 1)) };
  }

  if (monthSpan >= 1 && monthSpan <= 24) {
    // 15th to 15th (both days counted) or 16th to 15th (to is the day before from, months later).
    if (b.d === a.d || to === addDays(addMonthsClamped(from, monthSpan), -1)) {
      const sameDay = b.d === a.d;
      const nextFrom = addMonthsClamped(from, dir * monthSpan, a.d);
      const nextTo = sameDay ? addMonthsClamped(to, dir * monthSpan, b.d) : addDays(addMonthsClamped(nextFrom, monthSpan, a.d), -1);
      return { from: nextFrom, to: nextTo };
    }
  }

  const length = Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86_400_000) + 1;
  return { from: addDays(from, dir * length), to: addDays(to, dir * length) };
}

/** Whole months from one month ("2026-11") to another; negative when it is earlier. */
export const monthsBetween = (from: string, to: string) => (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + (Number(to.slice(5, 7)) - Number(from.slice(5, 7)));

/**
 * A range moved by whole months, keeping its days: 15 Nov to 15 Dec, one month on, is 15 Dec to 15 Jan. A day the month does not
 * have becomes its last day, and an end on the last day of a month stays on the last day.
 */
export function moveRangeByMonths(from: string, to: string, months: number): { from: string; to: string } {
  const end = addMonthsClamped(to, months);
  return { from: addMonthsClamped(from, months), to: isLast(to) ? endOfMonth(end) : end };
}
