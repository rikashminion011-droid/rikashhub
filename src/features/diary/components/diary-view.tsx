"use client";

import { BookOpen, ChevronLeft, ChevronRight, Columns2, EllipsisVertical, Lock, Plus, Square, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/option-dialogs";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Empty, Field } from "@/features/life/components/fields";
import type { LifeResult } from "@/features/life/result";
import { cn } from "@/lib/utils";
import { DIARY_COLORS, MAX_PAGE_LENGTH, pageDateLabel, type DiaryBook, type DiaryPageRow } from "../model";

type Shelf = (raw: unknown) => Promise<LifeResult<{ diaries: DiaryBook[] }>>;
export interface DiaryActions {
  create: (raw: unknown) => Promise<LifeResult<{ diaries: DiaryBook[]; createdId: string }>>;
  update: Shelf;
  lock: Shelf;
  remove: Shelf;
  open: (raw: unknown) => Promise<LifeResult<{ pages: DiaryPageRow[] }>>;
  savePage: (raw: unknown) => Promise<LifeResult<{ page: DiaryPageRow }>>;
}

interface OpenBook {
  diary: DiaryBook;
  password: string | null;
  pages: DiaryPageRow[];
}

/**
 * My Personal Diary: the diaries stand on a shelf as books. Opening one shows its ruled pages, the page number at the top left and
 * the date, month and day at the top right; the pages turn, one or two at a time. A locked diary asks for its password first.
 */
export function DiaryView({ today, initial, actions }: { today: string; initial: DiaryBook[]; actions: DiaryActions }) {
  const [diaries, setDiaries] = useState(initial);
  const [open, setOpen] = useState<OpenBook | null>(null);
  const [asking, setAsking] = useState<DiaryBook | null>(null);
  const [editing, setEditing] = useState<DiaryBook | "new" | null>(null);
  const [locking, setLocking] = useState<DiaryBook | null>(null);
  const [deleting, setDeleting] = useState<DiaryBook | null>(null);

  async function openBook(diary: DiaryBook, password: string | null): Promise<string | null> {
    const r = await actions.open({ diaryId: diary.id, password });
    if (!r.ok) return r.error;
    setOpen({ diary, password, pages: r.pages });
    setAsking(null);
    return null;
  }

  if (open) {
    return (
      <Book
        key={open.diary.id}
        book={open}
        today={today}
        savePage={actions.savePage}
        onClose={(pages) => {
          setDiaries(diaries.map((d) => (d.id === open.diary.id ? { ...d, pageCount: pages.filter((p) => p.content.trim()).length, lastDate: pages.at(-1)?.date ?? d.lastDate } : d)));
          setOpen(null);
        }}
      />
    );
  }

  return (
    <>
      <PageHeader
        title="My Personal Diary"
        actions={
          <Button onClick={() => setEditing("new")}>
            <Plus /> New diary
          </Button>
        }
      />
      {diaries.length === 0 ? (
        <Empty>No diaries yet. Make one, give it a colour, and lock it with a password if you like.</Empty>
      ) : (
        // The shelf: each diary is a book standing on it.
        <div className="rounded-2xl border bg-gradient-to-b from-amber-50 to-amber-100/60 p-4 dark:from-stone-900 dark:to-stone-800">
          <ul className="grid grid-cols-2 gap-4 border-b-8 border-amber-800/70 pb-2 sm:grid-cols-3 lg:grid-cols-5">
            {diaries.map((d) => (
              <li key={d.id} className="relative">
                <button type="button" onClick={() => (d.locked ? setAsking(d) : void openBook(d, null).then((e) => e && toast.error(e)))} className="group block w-full text-left" aria-label={`Open ${d.name}${d.locked ? " (locked)" : ""}`}>
                  <span className="relative flex aspect-[3/4] flex-col justify-between overflow-hidden rounded-r-lg rounded-l-sm p-3 text-white shadow-md transition-transform group-hover:-translate-y-1 group-hover:shadow-lg" style={{ backgroundColor: d.color }}>
                    <span className="absolute inset-y-0 left-0 w-3 bg-black/25" aria-hidden />
                    <span className="pl-3 text-sm font-semibold leading-snug break-words">{d.name}</span>
                    <span className="flex items-center justify-between pl-3 text-[11px] opacity-90">
                      <span>{d.pageCount} page{d.pageCount === 1 ? "" : "s"}</span>
                      {d.locked ? <Lock className="size-3.5" /> : <BookOpen className="size-3.5" />}
                    </span>
                  </span>
                </button>
                <div className="absolute top-1 right-1">
                  <DropdownMenu>
                    <DropdownMenuTrigger render={<Button size="icon-sm" variant="ghost" className="text-white hover:bg-white/20 hover:text-white" aria-label={`More for ${d.name}`} />}>
                      <EllipsisVertical />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-48">
                      <DropdownMenuItem onClick={() => setEditing(d)}>Rename or recolour</DropdownMenuItem>
                      <DropdownMenuItem onClick={() => setLocking(d)}>{d.locked ? "Change or remove password" : "Lock with a password"}</DropdownMenuItem>
                      <DropdownMenuItem variant="destructive" onClick={() => setDeleting(d)}>
                        Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {asking ? <PasswordDialog title={`Open ${asking.name}`} onClose={() => setAsking(null)} onSubmit={(pw) => openBook(asking, pw)} /> : null}
      {editing ? (
        <DiaryDialog
          diary={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSave={async (v) => {
            if (editing === "new") {
              const r = await actions.create(v);
              if (!r.ok) return r.error;
              setDiaries(r.diaries);
            } else {
              const password = editing.locked ? v.current : null;
              const r = await actions.update({ diaryId: editing.id, name: v.name, color: v.color, password });
              if (!r.ok) return r.error;
              setDiaries(r.diaries);
            }
            setEditing(null);
            toast.success("Diary saved.");
            return null;
          }}
        />
      ) : null}
      {locking ? (
        <LockDialog
          diary={locking}
          onClose={() => setLocking(null)}
          onSave={async (current, next) => {
            const r = await actions.lock({ diaryId: locking.id, current, next });
            if (!r.ok) return r.error;
            setDiaries(r.diaries);
            setLocking(null);
            toast.success(next ? "Password saved." : "Password removed.");
            return null;
          }}
        />
      ) : null}
      {deleting?.locked ? (
        <PasswordDialog
          title={`Delete ${deleting.name}?`}
          note="Every page is removed. Type the diary's password to delete it."
          confirm="Delete"
          onClose={() => setDeleting(null)}
          onSubmit={async (pw) => {
            const r = await actions.remove({ diaryId: deleting.id, password: pw });
            if (!r.ok) return r.error;
            setDiaries(r.diaries);
            setDeleting(null);
            toast.success("Diary deleted.");
            return null;
          }}
        />
      ) : (
        <ConfirmDialog
          open={deleting !== null}
          onOpenChange={(o) => !o && setDeleting(null)}
          title={`Delete ${deleting?.name ?? "diary"}?`}
          description="The diary and every page in it are removed."
          confirmLabel="Delete"
          onConfirm={async () => {
            const r = await actions.remove({ diaryId: deleting!.id, password: null });
            if (!r.ok) return r.error;
            setDiaries(r.diaries);
            toast.success("Diary deleted.");
            return null;
          }}
        />
      )}
    </>
  );
}

/** The open book: ruled pages that turn, one or two at a time. Each page is saved as you write. */
function Book({ book, today, savePage, onClose }: { book: OpenBook; today: string; savePage: DiaryActions["savePage"]; onClose: (pages: DiaryPageRow[]) => void }) {
  const [pages, setPages] = useState<DiaryPageRow[]>(() => (book.pages.length ? book.pages : [{ id: "new-1", pageNumber: 1, date: today, content: "" }]));
  const [at, setAt] = useState(() => Math.max(1, pages.at(-1)!.pageNumber));
  const [two, setTwo] = useState(false);
  const [turn, setTurn] = useState<"next" | "prev" | null>(null);
  const [status, setStatus] = useState<"saved" | "saving" | "unsaved">("saved");
  const dirty = useRef(new Set<number>());
  const timer = useRef<number | null>(null);
  const pagesRef = useRef(pages);
  useEffect(() => {
    pagesRef.current = pages;
  }, [pages]);

  const flush = useCallback(async () => {
    if (timer.current) window.clearTimeout(timer.current);
    const numbers = [...dirty.current];
    dirty.current.clear();
    if (numbers.length === 0) return;
    setStatus("saving");
    for (const n of numbers) {
      const p = pagesRef.current.find((x) => x.pageNumber === n);
      if (!p) continue;
      const r = await savePage({ diaryId: book.diary.id, password: book.password, pageNumber: p.pageNumber, date: p.date, content: p.content });
      if (!r.ok) {
        dirty.current.add(n);
        setStatus("unsaved");
        return void toast.error(r.error);
      }
    }
    setStatus(dirty.current.size ? "unsaved" : "saved");
  }, [book.diary.id, book.password, savePage]);

  useEffect(() => () => void flush(), [flush]);

  const pageOf = (n: number): DiaryPageRow => pages.find((p) => p.pageNumber === n) ?? { id: `new-${n}`, pageNumber: n, date: today, content: "" };
  function edit(n: number, patch: Partial<DiaryPageRow>) {
    const p = { ...pageOf(n), ...patch };
    setPages((list) => (list.some((x) => x.pageNumber === n) ? list.map((x) => (x.pageNumber === n ? p : x)) : [...list, p].sort((a, b) => a.pageNumber - b.pageNumber)));
    dirty.current.add(n);
    setStatus("unsaved");
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), 900);
  }
  const step = two ? 2 : 1;
  const last = Math.max(...pages.map((p) => p.pageNumber));
  // You can turn one page past the last written one, to start a new page.
  const canNext = at + step <= last || (at + step <= last + 1 && pageOf(last).content.trim() !== "");
  function go(dir: 1 | -1) {
    void flush();
    setTurn(dir > 0 ? "next" : "prev");
    setAt((n) => Math.max(1, n + dir * step));
  }

  return (
    <div className="flex h-[calc(100dvh-3.5rem-2.5rem-var(--footer-h,0px))] min-h-[28rem] flex-col gap-2 lg:h-[calc(100dvh-3.5rem-4rem)]">
      <div className="flex flex-wrap items-center gap-2">
        <span className="size-3 rounded-full" style={{ backgroundColor: book.diary.color }} />
        <h1 className="mr-auto truncate text-lg font-semibold">{book.diary.name}</h1>
        <span className="text-xs text-muted-foreground" aria-live="polite">
          {status === "saving" ? "Saving…" : status === "unsaved" ? "Not saved yet" : "Saved"}
        </span>
        <Button size="sm" variant="outline" className="hidden md:inline-flex" onClick={() => setTwo(!two)} aria-pressed={two}>
          {two ? <Square /> : <Columns2 />} {two ? "One page" : "Two pages"}
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={async () => {
            await flush();
            onClose(pagesRef.current);
          }}
        >
          <X /> Close book
        </Button>
      </div>
      <div className="relative flex min-h-0 flex-1 items-stretch gap-0 [perspective:1600px]">
        <Button size="icon" variant="ghost" className="absolute top-1/2 left-0 z-10 -translate-y-1/2 bg-background/70" aria-label="Turn back" disabled={at <= 1} onClick={() => go(-1)}>
          <ChevronLeft />
        </Button>
        <div key={`${at}-${two}`} className={cn("mx-auto flex min-h-0 w-full max-w-4xl flex-1 overflow-hidden rounded-xl shadow-xl", turn === "next" && "diary-turn-next", turn === "prev" && "diary-turn-prev")} onAnimationEnd={() => setTurn(null)}>
          <Page page={pageOf(at)} today={today} onChange={(patch) => edit(at, patch)} side={two ? "left" : "single"} />
          {two ? <Page page={pageOf(at + 1)} today={today} onChange={(patch) => edit(at + 1, patch)} side="right" className="hidden md:flex" /> : null}
        </div>
        <Button size="icon" variant="ghost" className="absolute top-1/2 right-0 z-10 -translate-y-1/2 bg-background/70" aria-label={at + step > last ? "New page" : "Turn over"} disabled={!canNext} onClick={() => go(1)}>
          <ChevronRight />
        </Button>
      </div>
    </div>
  );
}

const LINE = 32;

function Page({ page, today, onChange, side, className }: { page: DiaryPageRow; today: string; onChange: (patch: Partial<DiaryPageRow>) => void; side: "single" | "left" | "right"; className?: string }) {
  return (
    <section className={cn("relative flex min-w-0 flex-1 flex-col bg-[#fffdf6] text-stone-800 [--diary-line:#cbd5e1] [--diary-margin:#fca5a5] dark:bg-stone-900 dark:text-stone-100 dark:[--diary-line:#44403c] dark:[--diary-margin:#7f1d1d]", side === "left" && "border-r border-stone-300 dark:border-stone-700", className)} aria-label={`Page ${page.pageNumber}`}>
      <header className="flex items-center justify-between gap-2 px-4 pt-3 pb-1 text-xs text-stone-500 sm:px-6 dark:text-stone-400">
        <span className="font-semibold tabular-nums">Page {page.pageNumber}</span>
        <label className="relative cursor-pointer text-right font-medium hover:text-stone-800 dark:hover:text-stone-100">
          {pageDateLabel(page.date)}
          <input type="date" value={page.date} max={today} onChange={(e) => e.target.value && onChange({ date: e.target.value })} className="absolute inset-0 cursor-pointer opacity-0" aria-label="Date of this page" />
        </label>
      </header>
      <textarea
        value={page.content}
        maxLength={MAX_PAGE_LENGTH}
        onChange={(e) => onChange({ content: e.target.value })}
        placeholder="Dear diary…"
        aria-label={`Page ${page.pageNumber}`}
        spellCheck
        className="min-h-0 flex-1 resize-none bg-transparent px-4 pl-12 font-serif text-base outline-none placeholder:text-stone-400 sm:px-6 sm:pl-14 dark:placeholder:text-stone-500"
        style={{
          lineHeight: `${LINE}px`,
          backgroundImage: `linear-gradient(to right, transparent 2.25rem, var(--diary-margin) 2.25rem, var(--diary-margin) calc(2.25rem + 1px), transparent calc(2.25rem + 1px)), repeating-linear-gradient(to bottom, transparent 0, transparent ${LINE - 1}px, var(--diary-line) ${LINE - 1}px, var(--diary-line) ${LINE}px)`,
          backgroundAttachment: "local",
          paddingTop: 0,
        }}
      />
    </section>
  );
}

function PasswordDialog({ title, note, confirm = "Open", onClose, onSubmit }: { title: string; note?: string; confirm?: string; onClose: () => void; onSubmit: (password: string) => Promise<string | null> }) {
  const [pw, setPw] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(await onSubmit(pw));
            setBusy(false);
          }}
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Lock className="size-4" /> {title}
            </DialogTitle>
            <DialogDescription>{note ?? "This diary is locked. Type its password."}</DialogDescription>
          </DialogHeader>
          <Input autoFocus type="password" autoComplete="off" value={pw} onChange={(e) => setPw(e.target.value)} className="text-base" aria-label="Password" />
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button type="submit" disabled={busy || !pw}>
              {confirm}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DiaryDialog({ diary, onClose, onSave }: { diary: DiaryBook | null; onClose: () => void; onSave: (v: { name: string; color: string; password: string | null; current: string | null }) => Promise<string | null> }) {
  const [name, setName] = useState(diary?.name ?? "");
  const [color, setColor] = useState(diary?.color ?? DIARY_COLORS[0]);
  const [password, setPassword] = useState("");
  const [current, setCurrent] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setError(await onSave({ name, color, password: password || null, current: current || null }));
          }}
        >
          <DialogHeader>
            <DialogTitle>{diary ? "Rename or recolour" : "New diary"}</DialogTitle>
            <DialogDescription>{diary ? "Its pages stay as they are." : "A book on your shelf. Add a password to keep it locked."}</DialogDescription>
          </DialogHeader>
          <Field label="Name">
            <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. 2027 Diary" className="text-base sm:text-sm" />
          </Field>
          <div className="space-y-1">
            <p className="text-sm font-medium">Cover colour</p>
            <div className="flex flex-wrap gap-2">
              {DIARY_COLORS.map((c) => (
                <button key={c} type="button" aria-label={`Colour ${c}`} aria-pressed={color === c} onClick={() => setColor(c)} className={cn("size-8 rounded-full border-2", color === c ? "border-foreground" : "border-transparent")} style={{ backgroundColor: c }} />
              ))}
            </div>
          </div>
          {!diary ? (
            <Field label="Password (optional)">
              <Input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Leave empty for no lock" className="text-base sm:text-sm" />
            </Field>
          ) : diary.locked ? (
            <Field label="Diary password">
              <Input type="password" autoComplete="off" value={current} onChange={(e) => setCurrent(e.target.value)} className="text-base sm:text-sm" />
            </Field>
          ) : null}
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button type="submit">{diary ? "Save" : "Make diary"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function LockDialog({ diary, onClose, onSave }: { diary: DiaryBook; onClose: () => void; onSave: (current: string | null, next: string | null) => Promise<string | null> }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState<string | null>(null);
  const submit = async (remove: boolean) => {
    if (!remove && next !== again) return setError("The two new passwords are not the same.");
    setError(await onSave(current || null, remove ? null : next));
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void submit(false);
          }}
        >
          <DialogHeader>
            <DialogTitle>{diary.locked ? "Change the password" : "Lock with a password"}</DialogTitle>
            <DialogDescription>Only a scrambled form of it is kept. If it is forgotten, the diary cannot be opened.</DialogDescription>
          </DialogHeader>
          {diary.locked ? (
            <Field label="Current password">
              <Input type="password" autoComplete="off" value={current} onChange={(e) => setCurrent(e.target.value)} className="text-base sm:text-sm" />
            </Field>
          ) : null}
          <Field label="New password">
            <Input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} className="text-base sm:text-sm" />
          </Field>
          <Field label="New password again">
            <Input type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} className="text-base sm:text-sm" />
          </Field>
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter className="gap-2">
            {diary.locked ? (
              <Button type="button" variant="outline" disabled={!current} onClick={() => void submit(true)}>
                Remove the lock
              </Button>
            ) : null}
            <Button type="submit" disabled={!next || (diary.locked && !current)}>
              Save password
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
