import type { Metadata } from "next";
import { DatabaseUnavailable } from "@/components/shared/database-unavailable";
import { PageHeader } from "@/components/shared/page-header";
import { ensureUserSetup } from "@/features/expenses/server/service";
import type { HubRow } from "@/features/hub/model";
import { listItems } from "@/features/hub/server/service";
import { MilestonesView } from "@/features/milestones/components/milestones-view";
import { istDateOf } from "@/features/quick-pay/datetime";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";

export const metadata: Metadata = { title: "Milestones" };

export default async function MilestonesPage({ searchParams }: PageProps<"/milestones">) {
  const user = await requireUser();
  const { f } = await searchParams;
  let items: HubRow<"folder" | "goal">[];
  try {
    const db = getPrisma();
    await ensureUserSetup(db, user);
    items = await listItems(db, user.id, "folder", "goal");
  } catch (error) {
    console.error("[milestones] could not load", error);
    return (
      <>
        <PageHeader title="Milestones" />
        <DatabaseUnavailable />
      </>
    );
  }
  return <MilestonesView initial={items as HubRow[]} folderId={typeof f === "string" ? f : null} today={istDateOf(new Date())} />;
}
