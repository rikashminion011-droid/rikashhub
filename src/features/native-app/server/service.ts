import type { PrismaClient } from "@/generated/prisma/client";
import { toReminder } from "@/features/reminders/server/service";
import { listSchedule } from "@/features/schedule/server/service";
import { upcomingAlerts, type PhoneAlert } from "../model";

export async function phoneAlerts(db: PrismaClient, userId: string, now = new Date()): Promise<PhoneAlert[]> {
  const [reminders, events] = await Promise.all([
    db.userReminder.findMany({ where: { userId, deletedAt: null, status: "ACTIVE", remindMe: true }, orderBy: { dueAt: "asc" }, take: 2000 }),
    listSchedule(db, userId),
  ]);
  return upcomingAlerts(reminders.map(toReminder), events, now);
}
