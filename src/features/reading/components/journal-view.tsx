"use client";

import { Plus, Search, Trash2 } from "lucide-react";
import { useState } from "react";
import { ConfirmDialog } from "@/components/shared/option-dialogs";
import { SearchSelect } from "@/components/shared/search-select";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Empty, Field, selectClass, textareaClass } from "@/features/life/components/fields";
import { formatDay } from "@/features/life/dates";
import { istDateOf } from "@/features/quick-pay/datetime";
import { cn } from "@/lib/utils";
import { removeJournalAction, removeMarkAction, saveJournalAction } from "../actions";
import { JOURNAL_LABEL, type JournalEntry, type Mark } from "../model";
import { Choices, lost } from "./bits";

type Kind = JournalEntry["data"]["type"] | "highlight";
const LABEL: Record<Kind, string> = { ...JOURNAL_LABEL, highlight: "Highlight or note" };
interface Line {
  id: string;
  kind: Kind;
  at: string;
  date: string;
  text: string;
  note: string;
  book: string;
  page: number | null;
  chapter: string;
}

/** Quotes, thoughts, reflections, kept answers and highlights, newest first. */
export function JournalView({ entries, marks, books }: { entries: JournalEntry[]; marks: Mark[]; books: { id: string; title: string }[] }) {
  const [own, setOwn] = useState(entries);
  const [inked, setInked] = useState(marks);
  const [kind, setKind] = useState<Kind | "">("");
  const [book, setBook] = useState("");
  const [find, setFind] = useState("");
  const [writing, setWriting] = useState(false);
  const [deleting, setDeleting] = useState<Line | null>(null);
  const titles = new Map(books.map((b) => [b.id, b.title]));
  const lines: Line[] = [
    ...own.map((e) => ({ id: e.id, kind: e.data.type, at: e.createdAt, date: e.data.date, text: e.data.text, note: "", book: e.data.bookTitle, page: e.data.page, chapter: e.data.chapter })),
    ...inked.filter((m) => m.data.type !== "bookmark").map((m) => ({ id: m.id, kind: "highlight" as const, at: m.createdAt, date: istDateOf(new Date(m.createdAt)), text: m.data.quote, note: m.data.note, book: titles.get(m.parentId ?? "") ?? "", page: m.data.page, chapter: "" })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  const q = find.trim().toLowerCase();
  const shown = lines.filter((l) => (!kind || l.kind === kind) && (!book || l.book === book) && (!q || `${l.text} ${l.note} ${l.chapter}`.toLowerCase().includes(q)));
  const named = [...new Set(lines.map((l) => l.book).filter(Boolean))].sort();
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-40 flex-1 sm:max-w-xs">
          <Search className="absolute top-2.5 left-2.5 size-4 text-muted-foreground" aria-hidden />
          <Input aria-label="Find in the journal" placeholder="Find" value={find} onChange={(e) => setFind(e.target.value)} className="h-9 pl-8 text-base sm:text-sm" />
        </div>
        <SearchSelect aria-label="Kind" value={kind} onChange={(e) => setKind(e.target.value as Kind | "")} className={cn(selectClass, "w-44")}>
          <option value="">Everything</option>
          {(Object.keys(LABEL) as Kind[]).map((k) => (
            <option key={k} value={k}>
              {LABEL[k]}
            </option>
          ))}
        </SearchSelect>
        {named.length > 1 ? (
          <SearchSelect aria-label="Book" value={book} onChange={(e) => setBook(e.target.value)} className={cn(selectClass, "w-44")}>
            <option value="">All books</option>
            {named.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </SearchSelect>
        ) : null}
        <Button className="ml-auto h-9" onClick={() => setWriting(true)}>
          <Plus /> Write
        </Button>
      </div>
      {shown.length === 0 ? <Empty>{lines.length ? "Nothing matches." : "Quotes, thoughts, highlights and answers you keep while reading come here. You can also write one now."}</Empty> : null}
      <ul className="space-y-3">
        {shown.map((l) => (
          <li key={l.id} className="rounded-2xl border bg-card p-4">
            <div className="flex items-start gap-2">
              <p className="min-w-0 flex-1 text-xs text-muted-foreground">
                <span className="font-medium text-foreground">{LABEL[l.kind]}</span> · {[formatDay(l.date, false), l.book, l.page !== null ? `page ${l.page + 1}` : "", l.chapter].filter(Boolean).join(" · ")}
              </p>
              <Button size="icon-sm" variant="ghost" aria-label="Delete this" onClick={() => setDeleting(l)}>
                <Trash2 />
              </Button>
            </div>
            <p className={cn("text-sm whitespace-pre-wrap", (l.kind === "quote" || l.kind === "highlight") && "border-l-2 border-primary pl-3 font-serif text-base italic")}>{l.text}</p>
            {l.note ? <p className="mt-2 text-sm whitespace-pre-wrap">{l.note}</p> : null}
          </li>
        ))}
      </ul>
      {writing ? <Write books={books} onClose={() => setWriting(false)} onSaved={(e) => {
        setOwn((x) => [e, ...x]);
        setWriting(false);
      }} /> : null}
      {deleting ? (
        <ConfirmDialog open onOpenChange={(o) => !o && setDeleting(null)} title="Delete this?" description={deleting.kind === "highlight" ? "The highlight is also removed from the book." : deleting.text.slice(0, 120)} confirmLabel="Delete" onConfirm={async () => {
          const ink = deleting.kind === "highlight";
          const r = await (ink ? removeMarkAction({ id: deleting.id }) : removeJournalAction({ id: deleting.id })).catch(lost);
          if (!r.ok) return r.error;
          if (ink) setInked((x) => x.filter((y) => y.id !== deleting.id));
          else setOwn((x) => x.filter((y) => y.id !== deleting.id));
          return null;
        }} />
      ) : null}
    </div>
  );
}

function Write({ books, onClose, onSaved }: { books: { id: string; title: string }[]; onClose: () => void; onSaved: (e: JournalEntry) => void }) {
  const [type, setType] = useState<"thought" | "quote" | "reflection">("thought");
  const [bookId, setBookId] = useState(books[0]?.id ?? "");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!text.trim()) return setError("Write something first.");
            setBusy(true);
            const r = await saveJournalAction({ entry: { type, text, bookId: bookId || null, bookTitle: books.find((b) => b.id === bookId)?.title ?? "" } }).catch(lost);
            setBusy(false);
            if (!r.ok) setError(r.error);
            else if (r.entry) onSaved(r.entry);
          }}
        >
          <DialogHeader>
            <DialogTitle>Write in your journal</DialogTitle>
          </DialogHeader>
          <Choices label="Kind" columns="grid-cols-3" value={type} onChange={setType} options={[{ id: "thought", label: "Thought" }, { id: "quote", label: "Quote" }, { id: "reflection", label: "Reflection" }]} />
          <Field label="Book">
            <SearchSelect value={bookId} onChange={(e) => setBookId(e.target.value)} className={selectClass}>
              <option value="">No book</option>
              {books.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.title}
                </option>
              ))}
            </SearchSelect>
          </Field>
          <textarea autoFocus aria-label="Your words" rows={6} maxLength={8000} value={text} onChange={(e) => setText(e.target.value)} className={textareaClass} />
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button type="submit" disabled={busy}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
