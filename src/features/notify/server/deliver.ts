import type { PrismaClient } from "@/generated/prisma/client";
import { deliveryOf, type Delivery, type NotifySettings } from "../model";

/** How each of these reminders reaches you, in their order. An activity of high priority on the planner always does. */
export async function deliveries(db: PrismaClient, userId: string, settings: NotifySettings, rows: readonly { sourceType: string | null; sourceId: string | null }[]): Promise<Delivery[]> {
  const planned = rows.filter((r) => r.sourceType === "planner" && r.sourceId).map((r) => r.sourceId!);
  const high = new Set(planned.length ? (await db.plannerActivity.findMany({ where: { userId, id: { in: planned }, priority: "HIGH" }, select: { id: true } })).map((a) => a.id) : []);
  return rows.map((r) => deliveryOf(r.sourceType, settings, r.sourceType === "planner" && high.has(r.sourceId ?? "")));
}
