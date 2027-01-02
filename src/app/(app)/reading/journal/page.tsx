import type { Metadata } from "next";
import { DatabaseUnavailable } from "@/components/shared/database-unavailable";
import { PageHeader } from "@/components/shared/page-header";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { JournalView } from "@/features/reading/components/journal-view";
import type { JournalEntry, Mark, ShelfBook } from "@/features/reading/model";
import { listBooks, listMarks, listRead } from "@/features/reading/server/service";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";

export const metadata: Metadata = { title: "Reading Journal" };

export default async function JournalPage() {
  const user = await requireUser();
  let entries: JournalEntry[];
  let marks: Mark[];
  let books: ShelfBook[];
  try {
    const db = getPrisma();
    await ensureUserSetup(db, user);
    [entries, marks, books] = await Promise.all([listRead(db, user.id, "read-journal"), listMarks(db, user.id), listBooks(db, user.id)]);
  } catch (error) {
    console.error("[reading] could not load Reading Journal", error);
    return (
      <>
        <PageHeader title="Reading Journal" />
        <DatabaseUnavailable />
      </>
    );
  }
  return (
    <>
      <PageHeader title="Reading Journal" />
      <JournalView entries={entries} marks={marks} books={books.map((b) => ({ id: b.id, title: b.data.title }))} />
    </>
  );
}
