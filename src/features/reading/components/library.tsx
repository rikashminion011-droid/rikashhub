"use client";

import { BookPlus, Loader2, MoreVertical, Pencil, Search, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/option-dialogs";
import { PageHeader } from "@/components/shared/page-header";
import { SearchSelect } from "@/components/shared/search-select";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { uploadFileAction } from "@/features/hub/actions";
import { Field, selectClass } from "@/features/life/components/fields";
import { CHANGED } from "@/features/native-app/phone";
import { cn } from "@/lib/utils";
import { addPagesAction, deleteBookAction, finishBookAction, renameBookAction, startBookAction } from "../actions";
import { BookError, readBook } from "../import";
import { PAGES_PER_ROW, percentRead, type ShelfBook } from "../model";
import { Bar, Cover, lost } from "./bits";

type Sort = "recent" | "title" | "author" | "progress";
type Show = "all" | "reading" | "new" | "finished";
const statusOf = (b: ShelfBook): Show => (b.state?.finishedAt ? "finished" : b.state && (b.state.seconds > 0 || b.state.page > 0) ? "reading" : "new");

/** My Library: the books on their shelves, and where new ones come in. */
export function Library({ books }: { books: ShelfBook[] }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [find, setFind] = useState("");
  const [sort, setSort] = useState<Sort>("recent");
  const [show, setShow] = useState<Show>("all");
  const [editing, setEditing] = useState<ShelfBook | null>(null);
  const [deleting, setDeleting] = useState<ShelfBook | null>(null);

  async function add(files: FileList | null) {
    if (busy) return;
    for (const file of Array.from(files ?? [])) {
      try {
        setBusy(`Reading ${file.name}…`);
        const book = await readBook(file, (p) => setBusy(`Reading ${file.name}… ${p}%`));
        let coverId: string | null = null;
        if (book.cover) {
          const form = new FormData();
          form.append("file", new File([book.cover], "cover.jpg", { type: "image/jpeg" }));
          const r = await uploadFileAction(form).catch(lost);
          // A cover that is not kept is only a picture less: the shelf draws one.
          if (r.ok) coverId = r.id;
        }
        const started = await startBookAction({ title: book.title, author: book.author, format: book.format, pages: book.pages.length, words: book.words, chapters: book.chapters, coverId }).catch(lost);
        if (!started.ok) throw new BookError(started.error);
        const part = PAGES_PER_ROW * 12;
        for (let from = 0; from < book.pages.length; from += part) {
          setBusy(`Saving ${book.title}… ${Math.round((from / book.pages.length) * 100)}%`);
          const r = await addPagesAction({ bookId: started.id, from, pages: book.pages.slice(from, from + part) }).catch(lost);
          if (!r.ok) {
            await deleteBookAction({ bookId: started.id }).catch(() => undefined);
            throw new BookError(r.error);
          }
        }
        const done = await finishBookAction({ bookId: started.id }).catch(lost);
        if (!done.ok) throw new BookError(done.error);
        toast.success(`${book.title} is on your shelf: ${book.pages.length} pages.`);
      } catch (error) {
        if (!(error instanceof BookError)) console.error("[reading] import failed", error);
        toast.error(error instanceof BookError ? error.message : `${file.name} could not be read.`);
      }
    }
    setBusy(null);
    router.refresh();
  }

  const words = find.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = books
    .filter((b) => (show === "all" || statusOf(b) === show) && words.every((w) => `${b.data.title} ${b.data.author}`.toLowerCase().includes(w)))
    .sort((a, b) => (sort === "title" ? a.data.title.localeCompare(b.data.title) : sort === "author" ? a.data.author.localeCompare(b.data.author) : sort === "progress" ? percentRead(b) - percentRead(a) : 0));

  return (
    <div
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        void add(e.dataTransfer.files);
      }}
      className={cn("rounded-2xl", over && "outline-2 outline-offset-4 outline-primary outline-dashed")}
    >
      <PageHeader title="My Library" />
      <input ref={input} type="file" multiple accept=".pdf,.epub,.txt,application/pdf,application/epub+zip,text/plain" className="hidden" aria-hidden tabIndex={-1} onChange={(e) => {
        const files = e.target.files;
        void add(files).finally(() => input.current && (input.current.value = ""));
      }} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-40 flex-1 sm:max-w-xs">
          <Search className="absolute top-2.5 left-2.5 size-4 text-muted-foreground" aria-hidden />
          <Input aria-label="Find a book" placeholder="Find a book" value={find} onChange={(e) => setFind(e.target.value)} className="h-9 pl-8 text-base sm:text-sm" />
        </div>
        <SearchSelect aria-label="Show" value={show} onChange={(e) => setShow(e.target.value as Show)} className={cn(selectClass, "w-32")}>
          <option value="all">All books</option>
          <option value="reading">Reading</option>
          <option value="new">Not started</option>
          <option value="finished">Finished</option>
        </SearchSelect>
        <SearchSelect aria-label="Order" value={sort} onChange={(e) => setSort(e.target.value as Sort)} className={cn(selectClass, "w-36")}>
          <option value="recent">Last read</option>
          <option value="title">Title</option>
          <option value="author">Author</option>
          <option value="progress">Most read</option>
        </SearchSelect>
        <Button className="ml-auto h-9" disabled={!!busy} onClick={() => input.current?.click()}>
          {busy ? <Loader2 className="animate-spin" /> : <BookPlus />} Add books
        </Button>
      </div>
      {busy ? <p role="status" className="mb-4 rounded-xl border bg-card px-3 py-2 text-sm">{busy} Keep this page open.</p> : null}

      {books.length === 0 ? (
        <button type="button" disabled={!!busy} onClick={() => input.current?.click()} className="flex w-full flex-col items-center gap-2 rounded-2xl border-2 border-dashed p-12 text-center hover:bg-muted/50">
          <BookPlus className="size-10 text-primary" aria-hidden />
          <span className="font-semibold">Your shelf is empty</span>
          <span className="max-w-md text-sm text-muted-foreground">Add a PDF, EPUB or TXT book. Its text and cover are kept in your account, so you can read on any device.</span>
        </button>
      ) : shown.length === 0 ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">No book matches.</p>
      ) : (
        // Each row of the grid ends in its own board.
        <ul className="grid grid-cols-3 overflow-hidden rounded-2xl border border-amber-950/40 bg-[linear-gradient(90deg,#3b2414,#4a2f1b_30%,#442a18_70%,#372112)] sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-7">
          {shown.map((b) => {
            const percent = percentRead(b);
            return (
              <li key={b.id} className="relative flex flex-col justify-end px-3 pb-3.5 after:absolute after:bottom-0 after:left-0 after:h-3.5 after:w-[100vw] after:bg-[#6b4423] after:shadow-[0_-8px_12px_rgb(0_0_0/0.45)] pt-5 sm:px-4">
                <Link href={`/reading/book/${b.id}`} title={b.data.title} className="group block rounded-md outline-none focus-visible:ring-3 focus-visible:ring-amber-300" aria-label={`Open ${b.data.title}, ${percent}% read`}>
                  <Cover book={b} className="transition-transform duration-200 group-hover:-translate-y-1.5 motion-reduce:transform-none" />
                </Link>
                <div className="flex h-9 items-center gap-1.5 text-amber-100">
                  {b.state?.finishedAt ? <span className="text-xs font-medium">Finished</span> : <><Bar percent={percent} className="flex-1 bg-black/40 [&>div]:bg-amber-400" /><span className="text-[11px] tabular-nums">{percent}%</span></>}
                  <DropdownMenu>
                    <DropdownMenuTrigger render={<button type="button" aria-label={`More for ${b.data.title}`} className="-mr-2 ml-auto flex size-7 shrink-0 items-center justify-center rounded-md hover:bg-white/15" />}>
                      <MoreVertical className="size-4" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => setEditing(b)}>
                        <Pencil /> Change title or author
                      </DropdownMenuItem>
                      <DropdownMenuItem variant="destructive" onClick={() => setDeleting(b)}>
                        <Trash2 /> Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {editing ? <RenameDialog book={editing} onClose={() => setEditing(null)} onSaved={() => {
        setEditing(null);
        router.refresh();
      }} /> : null}
      {deleting ? (
        <ConfirmDialog
          open
          onOpenChange={(o) => !o && setDeleting(null)}
          title={`Delete ${deleting.data.title}?`}
          description="The book, your place in it, its bookmarks, highlights and conversation are deleted for good. Saved words, your journal and reading days stay."
          confirmLabel="Delete"
          onConfirm={async () => {
            const r = await deleteBookAction({ bookId: deleting.id }).catch(lost);
            if (!r.ok) return r.error;
            // Its reminder went with it.
            window.dispatchEvent(new Event(CHANGED));
            router.refresh();
            return null;
          }}
        />
      ) : null}
    </div>
  );
}

function RenameDialog({ book, onClose, onSaved }: { book: ShelfBook; onClose: () => void; onSaved: () => void }) {
  const [title, setTitle] = useState(book.data.title);
  const [author, setAuthor] = useState(book.data.author);
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const r = await renameBookAction({ bookId: book.id, title, author }).catch(lost);
            if (r.ok) onSaved();
            else setError(r.error);
          }}
        >
          <DialogHeader>
            <DialogTitle>Title and author</DialogTitle>
          </DialogHeader>
          <Field label="Title">
            <Input required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} className="h-10 text-base sm:text-sm" />
          </Field>
          <Field label="Author">
            <Input maxLength={200} value={author} onChange={(e) => setAuthor(e.target.value)} className="h-10 text-base sm:text-sm" />
          </Field>
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button type="submit">Save</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
