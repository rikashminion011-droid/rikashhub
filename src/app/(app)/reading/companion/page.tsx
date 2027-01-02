import type { Metadata } from "next";
import { DatabaseUnavailable } from "@/components/shared/database-unavailable";
import { PageHeader } from "@/components/shared/page-header";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { CompanionView } from "@/features/reading/components/companion-view";
import type { ReadingSettings, ShelfBook } from "@/features/reading/model";
import { getReadingSettings, listBooks } from "@/features/reading/server/service";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";

export const metadata: Metadata = { title: "AI Companion" };

export default async function CompanionPage() {
  const user = await requireUser();
  let books: ShelfBook[];
  let settings: ReadingSettings;
  try {
    const db = getPrisma();
    await ensureUserSetup(db, user);
    [books, settings] = await Promise.all([listBooks(db, user.id), getReadingSettings(db, user.id)]);
  } catch (error) {
    console.error("[reading] could not load AI Companion", error);
    return (
      <>
        <PageHeader title="AI Companion" />
        <DatabaseUnavailable />
      </>
    );
  }
  return (
    <>
      <PageHeader title="AI Companion" />
      {/* A book with the companion turned off stays out. */}
      <CompanionView books={books.filter((b) => b.state?.rule?.companion)} settings={settings} />
    </>
  );
}
