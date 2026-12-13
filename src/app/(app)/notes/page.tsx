import type { Metadata } from "next";
import { DatabaseUnavailable } from "@/components/shared/database-unavailable";
import { PageHeader } from "@/components/shared/page-header";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { deleteGroupAction, deleteNoteAction, groupNotesAction, renameGroupAction, saveNoteAction } from "@/features/notes/actions";
import { NotesView } from "@/features/notes/components/notes-view";
import type { NoteGroupRow } from "@/features/notes/model";
import { listGroups } from "@/features/notes/server/service";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";

export const metadata: Metadata = { title: "Quick Notes" };

export default async function NotesPage() {
  const user = await requireUser();
  let groups: NoteGroupRow[];
  try {
    const db = getPrisma();
    await ensureUserSetup(db, user);
    groups = await listGroups(db, user.id);
  } catch (error) {
    console.error("[notes] could not load", error);
    return (
      <>
        <PageHeader title="Quick Notes" />
        <DatabaseUnavailable />
      </>
    );
  }
  return <NotesView initial={groups} actions={{ save: saveNoteAction, open: groupNotesAction, remove: deleteNoteAction, rename: renameGroupAction, removeGroup: deleteGroupAction }} />;
}
