import type { LifeContext } from "@/features/life/server";
import { announce, syncMade, unannounce } from "@/features/notify/server/sync";
import type { HubKind } from "../model";
import { listItems } from "./service";

/** What else follows from a change: reminders are made again, and a completed goal is announced. */
export async function afterChange(ctx: LifeContext, kind: HubKind | null, id: string): Promise<void> {
  const { db, user, settings } = ctx;
  if (kind === "goal") {
    const goal = (await listItems(db, user.id, "goal")).find((g) => g.id === id);
    if (goal?.data.completedAt) await announce(db, user.id, "milestone-done", id, `Completed: ${goal.data.name}`, "Well done. It is in your Milestones.");
    else await unannounce(db, user.id, "milestone-done", id);
  }
  if (kind === "goal" || kind === "emi" || kind === null) await syncMade(db, user.id, settings.notify, true);
}
