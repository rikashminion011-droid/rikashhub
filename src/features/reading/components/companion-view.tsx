"use client";

import Link from "next/link";
import { useState } from "react";
import { SearchSelect } from "@/components/shared/search-select";
import { Empty, Field, selectClass } from "@/features/life/components/fields";
import type { ReadingSettings, ShelfBook } from "../model";
import { Talk } from "./talk";
import { useReadingSettings } from "./use-settings";

/** The companion on its own page: choose a book and go on with its conversation. */
export function CompanionView({ books, settings: saved }: { books: ShelfBook[]; settings: ReadingSettings }) {
  const [settings, change] = useReadingSettings(saved);
  const [id, setId] = useState(books[0]?.id ?? "");
  const book = books.find((b) => b.id === id);
  if (!book)
    return (
      <Empty>
        The companion talks about a book you have begun. <Link href="/reading" className="text-primary underline">Open one from My Library</Link>.
      </Empty>
    );
  return (
    <div className="space-y-3">
      <Field label="Book" className="sm:max-w-sm">
        <SearchSelect value={id} onChange={(e) => setId(e.target.value)} className={selectClass}>
          {books.map((b) => (
            <option key={b.id} value={b.id}>
              {b.data.title}
            </option>
          ))}
        </SearchSelect>
      </Field>
      <Talk key={book.id} book={{ id: book.id, title: book.data.title }} settings={settings} change={change} className="h-[calc(100dvh-15rem)] min-h-96 overflow-hidden rounded-2xl border bg-card" />
      <p className="text-xs text-muted-foreground">It never knows, or says, anything from pages you have not reached.</p>
    </div>
  );
}
