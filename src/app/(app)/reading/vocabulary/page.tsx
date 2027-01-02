import type { Metadata } from "next";
import { DatabaseUnavailable } from "@/components/shared/database-unavailable";
import { PageHeader } from "@/components/shared/page-header";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { VocabularyView } from "@/features/reading/components/vocabulary-view";
import type { ReadingSettings, Word } from "@/features/reading/model";
import { getReadingSettings, listRead } from "@/features/reading/server/service";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";

export const metadata: Metadata = { title: "Vocabulary" };

export default async function VocabularyPage() {
  const user = await requireUser();
  let words: Word[];
  let settings: ReadingSettings;
  try {
    const db = getPrisma();
    await ensureUserSetup(db, user);
    [words, settings] = await Promise.all([listRead(db, user.id, "read-word"), getReadingSettings(db, user.id)]);
  } catch (error) {
    console.error("[reading] could not load Vocabulary", error);
    return (
      <>
        <PageHeader title="Vocabulary" />
        <DatabaseUnavailable />
      </>
    );
  }
  return (
    <>
      <PageHeader title="Vocabulary" />
      <VocabularyView initial={words.sort((a, b) => b.createdAt.localeCompare(a.createdAt))} settings={settings} />
    </>
  );
}
