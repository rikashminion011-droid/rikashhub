/** Reads a bank's payment SMS. It runs on the phone only: the message itself is never sent to the server. */
import { addDays, daysInMonth } from "@/lib/date-range";
import type { BankOption } from "./types";

export interface PaymentSms {
  amountPaise: number;
  /** Who was paid, when the message says so; else empty. */
  payee: string;
  /** YYYY-MM-DD, when the message says a day in the last two months. */
  date?: string;
}

const PAID = /\b(debited|debit|paid|sent|spent|withdrawn|transferred|deducted|dr)\b/i;
/** Warnings at the end of a message; their words must not be taken for its subject. */
const WARNING = /\b(?:do not|don'?t|never) share\b[^.\n]*|\bnot requested\b/gi;
const NOT_PAID = /\b(otp|one[ -]time password|requested|failed|declined|unsuccessful)\b|\b(paid|sent) you\b|\bwill be (auto[ -]?)?(debited|deducted|paid)\b/i;
const NUMBER = "([0-9][0-9,]*(?:\\.[0-9]{1,2})?)";
const MONEY = new RegExp(`(?:₹|\\brs\\.?|\\binr\\.?)\\s*${NUMBER}`, "i");
const BARE = new RegExp(`\\bdebited\\s+(?:by|for|with)\\s+${NUMBER}`, "i");
const CREDITED = /[;,]\s*([^;,.]{2,40}?)\s+credited/i;
const TO = /\b(?:to|at|towards)\s+(?:vpa\s+)?(?!your\b|vpa\b|upi\b|a\/c|ac\b|rs\b|inr\b)([a-z][a-z0-9 &'@._-]{1,40}?)(?=\s+(?:on|via|ref|refno|upi|using|from|for)\b|\.(?:\s|$)|[,;(\n]|$)/i;
const DAY = /\b(\d{1,2})[-/ ]?(\d{1,2}|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[-/ ]?(20\d\d|\d\d)\b/gi;
const SEPARATED = /\d[-/ ]|[a-z]/i;
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function dayIn(text: string, today: string): string | undefined {
  const oldest = addDays(today, -60);
  for (const [whole, d, m, y] of text.matchAll(DAY)) {
    if (!SEPARATED.test(whole)) continue; // a plain number, such as a reference
    const month = /^\d/.test(m) ? Number(m) : MONTHS.indexOf(m.toLowerCase()) + 1;
    const year = Number(y.length === 2 ? `20${y}` : y);
    if (month < 1 || month > 12 || Number(d) < 1 || Number(d) > daysInMonth(year, month)) continue;
    const date = `${year}-${String(month).padStart(2, "0")}-${d.padStart(2, "0")}`;
    if (date <= today && date >= oldest) return date;
  }
  return undefined;
}

/** Null when the message is not about money that went out. */
export function readPaymentSms(message: string, today: string): PaymentSms | null {
  const text = message.replace(WARNING, " ");
  if (!PAID.test(text) || NOT_PAID.test(text)) return null;
  const amount = (MONEY.exec(text) ?? BARE.exec(text))?.[1];
  const amountPaise = amount ? Math.round(Number(amount.replaceAll(",", "")) * 100) : 0;
  if (!(amountPaise > 0 && amountPaise <= 1_000_000_000)) return null;
  const payee = (CREDITED.exec(text) ?? TO.exec(text))?.[1].trim() ?? "";
  return { amountPaise, payee, date: dayIn(text, today) };
}

/** The bank the message names, when only one of yours fits. With the same bank under several apps, the GPay one. */
export function bankInSms(text: string, banks: readonly BankOption[]): string | null {
  const words = ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, " ")} `;
  const own = (name: string) => name.toLowerCase().replace(/\bbank\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
  const named = banks.filter((b) => own(b.name).length >= 3 && words.includes(` ${own(b.name)} `));
  if (named.length === 1) return named[0].id;
  const gpay = named.filter((b) => /^(gpay|google pay)$/i.test(b.mainName.trim()));
  return gpay.length === 1 ? gpay[0].id : null;
}
