import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import type { PrismaClient } from "@/generated/prisma/client";
import { REPORT_FORMATS, buildReport, type ReportFile } from "../report";
import { SCHEMAS, lookups } from "./lookups";

/** The Claude version's tools: the shared lookups, plus making a report file. Nothing here changes any record. */

/** Tool results are capped so one lookup can't fill the conversation. */
const json = (value: unknown) => {
  const s = JSON.stringify(value);
  return s.length > 60_000 ? `${s.slice(0, 60_000)}… (cut: narrow the dates or filters for the rest)` : s;
};

export function assistantTools(db: PrismaClient, userId: string, today: string, files: ReportFile[]) {
  const L = lookups(db, userId, today);
  return [
    betaZodTool({ name: "money_overview", description: "Totals for a period from Quick Pay transactions: money in, money out, left over, average spend a day, change against the period just before, spending by category and by bank, the last six months, spending by weekday and the five biggest expenses. Amounts are in rupees.", inputSchema: SCHEMAS.moneyOverview, run: async (input) => json(await L.moneyOverview(input)) }),
    betaZodTool({ name: "find_transactions", description: "Lists Quick Pay transactions (the rows of Transaction History) in a period, newest first, with date, time, debit or credit, amount, category, bank, the reason typed and the statement details. Filters are optional; text matches the reason, details or category. Returns the count and total of all matches and up to `limit` rows.", inputSchema: SCHEMAS.findTransactions, run: async (input) => json(await L.findTransactions(input)) }),
    betaZodTool({ name: "dues_and_debt", description: "Monthly Due and Debt Management for a period: My Due (food + HDFC statement lines + shopping + other expenses), monthly bills, what each person owes, has paid and still owes, the bank balances typed in Update Balance, their total (bankBalancesTotal, called Balance Amount on the page), and newBalance: the balance once the dues are settled (\"Balance on <date>\" on the page).", inputSchema: SCHEMAS.duesAndDebt, run: async (input) => json(await L.duesAndDebt(input)) }),
    betaZodTool({ name: "food_spending", description: "Food Entry records (Monthly Food Tracking) in a period: total, totals by meal (tiffin, lunch, dinner) and by day, and each entry with its notes.", inputSchema: SCHEMAS.foodSpending, run: async (input) => json(await L.foodSpending(input)) }),
    betaZodTool({ name: "shopping_records", description: "Shopping Records purchases in a period: platform (shop), date, amount and reason, with totals by platform.", inputSchema: SCHEMAS.shoppingRecords, run: async (input) => json(await L.shoppingRecords(input)) }),
    betaZodTool({ name: "sleep_history", description: "Sleep Tracker nights that ended in a period: for each night the bedtime, fell asleep, woke, out of bed (India time), hours asleep, time in bed, wake-ups and how it felt; plus the average, longest, shortest and usual bedtime and wake-up.", inputSchema: SCHEMAS.sleepNights, run: async (input) => json(await L.sleepNights(input)) }),
    betaZodTool({ name: "credit_cards", description: "Credit Portal: each credit card or pay-later portal (HDFC, Slice, Amazon Pay Later…) with its limit, used, available and percent used (null until card information is saved), the unbilled amount still to be billed (now, whatever the period), and the statement lines dated in the period (debits, credits, count). Use for questions about credit cards, card bills, statements, unbilled, limits or pay later.", inputSchema: SCHEMAS.creditCards, run: async (input) => json(await L.creditCards(input)) }),
    betaZodTool({ name: "savings_goals", description: "My Savings goals: each goal's target, amount saved, remaining, progress percent, target date, days left and the monthly amount needed.", inputSchema: SCHEMAS.savingsGoals, run: async () => json(await L.savingsGoals()) }),
    betaZodTool({ name: "tasks_reminders_habits", description: "To-Do tasks in a period (with open tasks from before it), all reminders, and the habits with their status.", inputSchema: SCHEMAS.tasksRemindersHabits, run: async (input) => json(await L.tasksRemindersHabits(input)) }),
    betaZodTool({
      name: "create_report_file",
      description: "Makes a downloadable report file from a table you have prepared from looked-up figures: Excel (xlsx), PDF, CSV, HTML (also opens in Word), Markdown, JSON or plain text. Use only figures from the lookups. The file appears under your reply with a Download button.",
      inputSchema: z.object({
      format: z.enum(REPORT_FORMATS),
      title: z.string().min(1).max(120),
      summary: z.array(z.object({ label: z.string().max(80), value: z.string().max(200) })).max(20).optional().describe("Totals and the period, shown above the table"),
      columns: z.array(z.string().max(60)).min(1).max(20),
      rows: z.array(z.array(z.union([z.string().max(2000), z.number(), z.null()])).max(20)).max(3000),
      notes: z.string().max(2000).optional(),
    }),
      run: async (input) => {
      if (files.length >= 5) return "Five files were already made for this message; make the rest in the next one.";
      const file = await buildReport(input, input.format, today);
      files.push(file);
      return `Created "${file.name}" (${input.rows.length} rows). It is shown to the user with a Download button.`;
      },
    }),
  ];
}
