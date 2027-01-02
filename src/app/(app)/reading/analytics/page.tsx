import type { Metadata } from "next";
import { DatabaseUnavailable } from "@/components/shared/database-unavailable";
import { PageHeader } from "@/components/shared/page-header";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { istDateOf } from "@/features/quick-pay/datetime";
import { AnalyticsView } from "@/features/reading/components/analytics-view";
import type { JournalEntry, ReadDay, ShelfBook, Word } from "@/features/reading/model";
import { listBooks, listDays, listRead } from "@/features/reading/server/service";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";

export const metadata: Metadata = { title: "Reading Analytics" };

export default async function AnalyticsPage() {
  const user = await requireUser();
  let days: ReadDay[];
  let books: ShelfBook[];
  let words: Word[];
  let entries: JournalEntry[];
  try {
    const db = getPrisma();
    await ensureUserSetup(db, user);
    [days, books, words, entries] = await Promise.all([listDays(db, user.id), listBooks(db, user.id), listRead(db, user.id, "read-word"), listRead(db, user.id, "read-journal")]);
  } catch (error) {
    console.error("[reading] could not load Reading Analytics", error);
    return (
      <>
        <PageHeader title="Reading Analytics" />
        <DatabaseUnavailable />
      </>
    );
  }
  return (
    <>
      <PageHeader title="Reading Analytics" />
      <AnalyticsView days={days} today={istDateOf(new Date())} finished={books.filter((b) => b.state?.finishedAt).length} words={words.length} entries={entries.length} />
    </>
  );
}
