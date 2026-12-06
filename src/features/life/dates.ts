/** Calendar helpers shared by the personal pages. Dates are "YYYY-MM-DD" in IST; times are "HH:mm". */

/** A calendar date as the Date Prisma stores in a DATE column, and back. */
export const dbDate = (date: string) => new Date(`${date}T00:00:00.000Z`);
export const isoDate = (d: Date) => d.toISOString().slice(0, 10);

export const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v);
export const isTime = (v: unknown): v is string => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

const utc = (date: string) => Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10));
export const dayDiff = (from: string, to: string) => Math.round((utc(to) - utc(from)) / 86_400_000);
export const plusDays = (date: string, days: number) => new Date(utc(date) + days * 86_400_000).toISOString().slice(0, 10);
/** 0 Sunday … 6 Saturday. */
export const weekdayOf = (date: string) => new Date(utc(date)).getUTCDay();
/** The Monday of the week holding `date`. */
export const weekStart = (date: string) => plusDays(date, -((weekdayOf(date) + 6) % 7));
export const monthOf = (date: string) => date.slice(0, 7);
export const datesBetween = (from: string, to: string) => {
  const out: string[] = [];
  for (let d = from; d <= to && out.length < 400; d = plusDays(d, 1)) out.push(d);
  return out;
};

/** ISO week key "2026-W49" (weeks start on Monday; week 1 holds the year's first Thursday). */
export function isoWeekKey(date: string): string {
  const thursday = plusDays(date, 3 - ((weekdayOf(date) + 6) % 7));
  const year = +thursday.slice(0, 4);
  const week = Math.floor(dayDiff(`${year}-01-01`, thursday) / 7) + 1;
  return `${year}-W${String(week).padStart(2, "0")}`;
}

export const minutesOf = (time: string) => +time.slice(0, 2) * 60 + +time.slice(3, 5);
export const timeOfMinutes = (m: number) => `${String(Math.floor(((m % 1440) + 1440) % 1440 / 60)).padStart(2, "0")}:${String((((m % 1440) + 1440) % 1440) % 60).padStart(2, "0")}`;

const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const WEEKDAY_SHORT = WEEKDAY;
/** "Sun, 6 Dec 2026". */
export const formatDay = (date: string, withYear = true) => `${WEEKDAY[weekdayOf(date)]}, ${+date.slice(8, 10)} ${MONTH[+date.slice(5, 7) - 1]}${withYear ? ` ${date.slice(0, 4)}` : ""}`;
/** "Dec 2026". */
export const formatMonth = (month: string) => `${MONTH[+month.slice(5, 7) - 1]} ${month.slice(0, 4)}`;
/** "2:05 PM". */
export const formatTime = (time: string) => {
  const h = +time.slice(0, 2);
  return `${h % 12 === 0 ? 12 : h % 12}:${time.slice(3, 5)} ${h < 12 ? "AM" : "PM"}`;
};
/** "1h 25m" from minutes. */
export const formatDuration = (minutes: number) => {
  const m = Math.max(0, Math.round(minutes));
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}`;
};
