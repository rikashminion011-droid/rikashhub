import type { Metadata } from "next";
import { DatabaseUnavailable } from "@/components/shared/database-unavailable";
import { PageHeader } from "@/components/shared/page-header";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { Library } from "@/features/reading/components/library";
import type { ShelfBook } from "@/features/reading/model";
import { listBooks } from "@/features/reading/server/service";
import { requireUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";

export const metadata: Metadata = { title: "My Library" };

export default async function LibraryPage() {
  const user = await requireUser();
  let books: ShelfBook[];
  try {
    const db = getPrisma();
    await ensureUserSetup(db, user);
    books = await listBooks(db, user.id);
  } catch (error) {
    console.error("[reading] could not load My Library", error);
    return (
      <>
        <PageHeader title="My Library" />
        <DatabaseUnavailable />
      </>
    );
  }
  return <Library books={books} />;
}
