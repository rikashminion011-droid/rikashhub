import type { Metadata } from "next";
import { DatabaseUnavailable } from "@/components/shared/database-unavailable";
import { PageHeader } from "@/components/shared/page-header";
import { DocumentsView } from "@/features/documents/components/documents-view";
import { ensureUserSetup } from "@/features/expenses/server/service";
import type { HubRow } from "@/features/hub/model";
import { listFiles, listItems, ofKind } from "@/features/hub/server/service";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";

export const metadata: Metadata = { title: "Document Saver" };

export default async function DocumentsPage() {
  const user = await requireUser();
  let items: HubRow[];
  let files: Awaited<ReturnType<typeof listFiles>>;
  try {
    const db = getPrisma();
    await ensureUserSetup(db, user);
    items = await listItems(db, user.id, "docType", "doc", "docPin");
    files = await listFiles(db, user.id, ofKind(items, "doc").flatMap((d) => d.data.files));
  } catch (error) {
    console.error("[documents] could not load", error);
    return (
      <>
        <PageHeader title="Document Saver" />
        <DatabaseUnavailable />
      </>
    );
  }
  return <DocumentsView initial={items} files={files} />;
}
