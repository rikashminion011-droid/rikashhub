import type { PrismaClient } from "@/generated/prisma/client";
import { ExpenseError } from "@/features/expenses/server/service";
import { dbDate, weekStart } from "@/features/life/dates";
import { istDateOf } from "@/features/quick-pay/datetime";
import type { FocusInput } from "../model";

/** Saves a finished round on the day it ended. Saving the same round again changes nothing. Returns the day. */
export async function saveFocus(db: PrismaClient, userId: string, input: FocusInput, now = new Date()): Promise<string> {
  const endedAt = new Date(input.endedAt);
  if (endedAt.getTime() > now.getTime() + 60_000) throw new ExpenseError("That round has not finished yet.");
  const date = istDateOf(endedAt);
  await db.focusSession.createMany({ data: [{ id: input.id, userId, date: dbDate(date), minutes: input.minutes, endedAt, title: input.title, sourceType: input.sourceType, sourceId: input.sourceId }], skipDuplicates: true });
  return date;
}

/** Minutes focused between two dates, inclusive. */
export async function focusMinutes(db: PrismaClient, userId: string, from: string, to: string): Promise<number> {
  const sum = await db.focusSession.aggregate({ where: { userId, date: { gte: dbDate(from), lte: dbDate(to) } }, _sum: { minutes: true } });
  return sum._sum.minutes ?? 0;
}

export async function focusTotals(db: PrismaClient, userId: string, today: string): Promise<{ today: number; week: number }> {
  const [day, week] = await Promise.all([focusMinutes(db, userId, today, today), focusMinutes(db, userId, weekStart(today), today)]);
  return { today: day, week };
}
