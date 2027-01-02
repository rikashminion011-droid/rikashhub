import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { DatabaseUnavailable } from "@/components/shared/database-unavailable";
import { PageHeader } from "@/components/shared/page-header";
import { ExpenseError, ensureUserSetup } from "@/features/expenses/server/service";
import { Reader } from "@/features/reading/components/reader";
import { ruleFrom, type Book, type Mark, type ReadingSettings } from "@/features/reading/model";
import { getBook, getReadingSettings, listMarks, nextReading, openPage, type OpenPage } from "@/features/reading/server/service";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";

export const metadata: Metadata = { title: "Reading" };

export default async function BookPage({ params }: PageProps<"/reading/book/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  let book: Book;
  let first: OpenPage;
  let marks: Mark[];
  let settings: ReadingSettings;
  let next: { at: string; daily: boolean } | null;
  try {
    const db = getPrisma();
    await ensureUserSetup(db, user);
    book = await getBook(db, user.id, id);
    [first, marks, settings, next] = await Promise.all([openPage(db, user.id, id, null), listMarks(db, user.id, id), getReadingSettings(db, user.id), nextReading(db, user.id, id)]);
  } catch (error) {
    // Deleted, or never this user's.
    if (error instanceof ExpenseError) notFound();
    console.error("[reading] could not open the book", error);
    return (
      <>
        <PageHeader title="Reading" />
        <DatabaseUnavailable />
      </>
    );
  }
  return <Reader key={id} book={book} first={first} marks={marks} settings={settings} next={next} rule={first.state.rule ?? ruleFrom(settings, book.data.pages)} />;
}
