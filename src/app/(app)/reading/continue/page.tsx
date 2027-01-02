import type { Metadata } from "next";
import { DatabaseUnavailable } from "@/components/shared/database-unavailable";
import { PageHeader } from "@/components/shared/page-header";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { ContinueView } from "@/features/reading/components/continue-view";
import type { ReadingSettings, ShelfBook } from "@/features/reading/model";
import { getReadingSettings, listBooks } from "@/features/reading/server/service";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";

export const metadata: Metadata = { title: "Continue Reading" };

export default async function ContinuePage() {
  const user = await requireUser();
  let books: ShelfBook[];
  let settings: ReadingSettings;
  try {
    const db = getPrisma();
    await ensureUserSetup(db, user);
    [books, settings] = await Promise.all([listBooks(db, user.id), getReadingSettings(db, user.id)]);
  } catch (error) {
    console.error("[reading] could not load Continue Reading", error);
    return (
      <>
        <PageHeader title="Continue Reading" />
        <DatabaseUnavailable />
      </>
    );
  }
  return (
    <>
      <PageHeader title="Continue Reading" />
      <ContinueView books={books.filter((b) => b.state && !b.state.finishedAt)} wpm={settings.wpm} />
    </>
  );
}
