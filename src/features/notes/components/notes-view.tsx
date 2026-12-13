"use client";

import { SearchSelect } from "@/components/shared/search-select";
import { AlignCenter, AlignLeft, AlignRight, ArrowLeft, Bold, Italic, Library, List, ListChecks, ListOrdered, Pencil, Plus, Strikethrough, Trash2, Underline } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/option-dialogs";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Empty } from "@/features/life/components/fields";
import type { LifeResult } from "@/features/life/result";
import { cn } from "@/lib/utils";
import type { NoteGroupRow, NoteRow } from "../model";

type Groups = (raw: unknown) => Promise<LifeResult<{ groups: NoteGroupRow[] }>>;
export interface NotesActions {
  save: (raw: unknown) => Promise<LifeResult<{ groups: NoteGroupRow[]; saved: { id: string; groupId: string } }>>;
  open: (raw: unknown) => Promise<LifeResult<{ notes: NoteRow[] }>>;
  remove: Groups;
  rename: Groups;
  removeGroup: Groups;
}

type Mode = { kind: "write"; note: NoteRow | null; title: string } | { kind: "shelf" } | { kind: "book"; group: NoteGroupRow; notes: NoteRow[] };

const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

/**
 * Quick Notes opens straight on a new note. An optional title: a title used before adds the note to that title's notes. "View all
 * notes" shows every title as a book; opening one shows its notes in order.
 */
export function NotesView({ initial, actions }: { initial: NoteGroupRow[]; actions: NotesActions }) {
  const [groups, setGroups] = useState(initial);
  const [mode, setMode] = useState<Mode>({ kind: "write", note: null, title: "" });
  const [deleting, setDeleting] = useState<{ note?: NoteRow; group?: NoteGroupRow } | null>(null);

  async function openGroup(group: NoteGroupRow) {
    const r = await actions.open({ groupId: group.id });
    if (!r.ok) return void toast.error(r.error);
    setMode({ kind: "book", group, notes: r.notes });
  }

  if (mode.kind === "write") {
    return (
      <>
        <PageHeader
          title="Quick Notes"
          actions={
            <Button variant="outline" onClick={() => setMode({ kind: "shelf" })}>
              <Library /> View all notes
            </Button>
          }
        />
        <NoteEditor
          key={mode.note?.id ?? `new-${mode.title}`}
          titles={groups.map((g) => g.title)}
          initialTitle={mode.title}
          initialHtml={mode.note?.content ?? ""}
          editing={mode.note !== null}
          onCancel={mode.note ? () => void openGroup(groups.find((g) => g.id === mode.note!.groupId) ?? groups[0]!) : undefined}
          onSave={async (title, html) => {
            const r = await actions.save({ noteId: mode.note?.id ?? null, title, content: html });
            if (!r.ok) return r.error;
            setGroups(r.groups);
            const group = r.groups.find((g) => g.id === r.saved.groupId);
            toast.success(group ? `Saved in ${group.title}.` : "Saved.");
            if (mode.note && group) await openGroup(group);
            else setMode({ kind: "write", note: null, title: "" });
            return null;
          }}
        />
      </>
    );
  }

  if (mode.kind === "book") {
    const g = mode.group;
    return (
      <>
        <PageHeader
          title={g.title}
          actions={
            <>
              <Button variant="outline" onClick={() => setMode({ kind: "shelf" })}>
                <ArrowLeft /> All notes
              </Button>
              <Button onClick={() => setMode({ kind: "write", note: null, title: g.title })}>
                <Plus /> Add to this
              </Button>
            </>
          }
        />
        <ol className="space-y-3">
          {mode.notes.map((n, i) => (
            <li key={n.id} className="rounded-2xl border bg-card p-4">
              <div className="mb-2 flex items-center gap-2 text-xs text-muted-foreground">
                <span className="font-semibold">#{i + 1}</span>
                <span>{when(n.createdAt)}</span>
                <span className="ml-auto" />
                <Button size="icon-sm" variant="ghost" aria-label="Edit this note" onClick={() => setMode({ kind: "write", note: n, title: g.title })}>
                  <Pencil />
                </Button>
                <Button size="icon-sm" variant="ghost" aria-label="Delete this note" onClick={() => setDeleting({ note: n })}>
                  <Trash2 />
                </Button>
              </div>
              <div className="note-body text-sm" dangerouslySetInnerHTML={{ __html: n.content }} />
            </li>
          ))}
        </ol>
        <ConfirmDialog
          open={deleting?.note !== undefined}
          onOpenChange={(o) => !o && setDeleting(null)}
          title="Delete this note?"
          description="Only this note is removed."
          confirmLabel="Delete"
          onConfirm={async () => {
            const r = await actions.remove({ noteId: deleting!.note!.id });
            if (!r.ok) return r.error;
            setGroups(r.groups);
            const left = mode.notes.filter((x) => x.id !== deleting!.note!.id);
            setMode(left.length ? { ...mode, notes: left } : { kind: "shelf" });
            return null;
          }}
        />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="All notes"
        actions={
          <Button onClick={() => setMode({ kind: "write", note: null, title: "" })}>
            <Plus /> New note
          </Button>
        }
      />
      {groups.length === 0 ? (
        <Empty>No notes yet.</Empty>
      ) : (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {groups.map((g) => (
            <li key={g.id} className="relative">
              <button type="button" onClick={() => void openGroup(g)} className="group block w-full text-left" aria-label={`Open ${g.title}`}>
                <span className="relative flex aspect-[3/4] flex-col overflow-hidden rounded-r-lg rounded-l-sm p-3 text-white shadow-md transition-transform group-hover:-translate-y-1" style={{ backgroundColor: g.color }}>
                  <span className="absolute inset-y-0 left-0 w-3 bg-black/25" aria-hidden />
                  <span className="pl-3 text-sm font-semibold break-words">{g.title}</span>
                  <span className="mt-2 line-clamp-5 pl-3 text-[11px] opacity-80">{g.preview}</span>
                  <span className="mt-auto pl-3 text-[11px] opacity-90">
                    {g.count} note{g.count === 1 ? "" : "s"}
                  </span>
                </span>
              </button>
              <Button size="icon-sm" variant="ghost" className="absolute top-1 right-1 text-white hover:bg-white/20 hover:text-white" aria-label={`Delete ${g.title}`} onClick={() => setDeleting({ group: g })}>
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={deleting?.group !== undefined}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete ${deleting?.group?.title ?? "these notes"}?`}
        description="Every note under this title is removed."
        confirmLabel="Delete"
        onConfirm={async () => {
          const r = await actions.removeGroup({ groupId: deleting!.group!.id });
          if (!r.ok) return r.error;
          setGroups(r.groups);
          return null;
        }}
      />
    </>
  );
}

const FONTS = [
  { label: "Sans", value: "ui-sans-serif, system-ui, sans-serif" },
  { label: "Serif", value: "Georgia, serif" },
  { label: "Mono", value: "ui-monospace, monospace" },
  { label: "Hand", value: "'Comic Sans MS', 'Segoe Print', cursive" },
];
const SIZES = [
  { label: "Small", value: "2" },
  { label: "Normal", value: "3" },
  { label: "Large", value: "5" },
  { label: "Huge", value: "6" },
];
const BLOCKS = [
  { label: "Paragraph", value: "P" },
  { label: "Heading", value: "H2" },
  { label: "Subheading", value: "H3" },
  { label: "Quote", value: "BLOCKQUOTE" },
];
const COLORS = ["#111827", "#dc2626", "#ea580c", "#16a34a", "#2563eb", "#7c3aed", "#db2777"];

/** The note editor: a title (pick an existing one to add to it) and the text with a formatting bar. Works with touch. */
function NoteEditor({ titles, initialTitle, initialHtml, editing, onSave, onCancel }: { titles: string[]; initialTitle: string; initialHtml: string; editing: boolean; onSave: (title: string, html: string) => Promise<string | null>; onCancel?: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [title, setTitle] = useState(initialTitle);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!box.current) return;
    box.current.innerHTML = initialHtml;
    box.current.focus();
  }, [initialHtml]);

  // Where the cursor was, so a dropdown in the bar (which takes the focus) formats the right text.
  const range = useRef<Range | null>(null);
  const keep = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount && box.current?.contains(sel.anchorNode)) range.current = sel.getRangeAt(0).cloneRange();
  };
  // Formatting goes on as styles (a span with a colour), which the server keeps.
  const exec = (cmd: string, value?: string) => {
    box.current?.focus();
    const sel = window.getSelection();
    if (range.current && sel) {
      sel.removeAllRanges();
      sel.addRange(range.current);
    }
    document.execCommand("styleWithCSS", false, "true");
    document.execCommand(cmd, false, value);
    keep();
  };
  /** A list of tick boxes: a bulleted list marked as a checklist. */
  function checklist() {
    exec("insertUnorderedList");
    const sel = window.getSelection();
    const node = sel?.anchorNode instanceof Element ? sel.anchorNode : sel?.anchorNode?.parentElement;
    const ul = node?.closest("ul");
    if (!ul || !box.current?.contains(ul)) return;
    ul.setAttribute("data-checklist", "true");
    for (const li of ul.querySelectorAll(":scope > li")) if (!li.hasAttribute("data-checked")) li.setAttribute("data-checked", "false");
  }
  function onClick(e: React.MouseEvent) {
    const li = (e.target as Element).closest("ul[data-checklist] > li");
    if (!li) return;
    // A tap on the box (left of the text) ticks it.
    if (e.clientX - li.getBoundingClientRect().left < 26) {
      li.setAttribute("data-checked", li.getAttribute("data-checked") === "true" ? "false" : "true");
      e.preventDefault();
    }
  }
  async function save() {
    const html = box.current?.innerHTML ?? "";
    setBusy(true);
    const err = await onSave(title, html);
    setBusy(false);
    setError(err);
  }

  const tool = "inline-flex size-9 items-center justify-center rounded-md hover:bg-muted";
  return (
    <div className="space-y-3">
      <Input value={title} onChange={(e) => setTitle(e.target.value)} list="note-titles" placeholder="Title (optional): pick one to add to it" className="h-10 text-base font-semibold" aria-label="Title" maxLength={80} />
      <datalist id="note-titles">
        {titles.map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>
      <div className="rounded-2xl border bg-card">
        <div role="toolbar" aria-label="Formatting" className="flex flex-wrap items-center gap-0.5 border-b p-1.5" onMouseDown={(e) => (e.target as Element).closest("button") && e.preventDefault()}>
          <SearchSelect aria-label="Paragraph style" onChange={(e) => exec("formatBlock", e.target.value)} defaultValue="P" className="h-9 rounded-md border border-input bg-background px-1.5 text-sm">
            {BLOCKS.map((b) => (
              <option key={b.value} value={b.value}>
                {b.label}
              </option>
            ))}
          </SearchSelect>
          <SearchSelect aria-label="Font" onChange={(e) => exec("fontName", e.target.value)} defaultValue="" className="h-9 rounded-md border border-input bg-background px-1.5 text-sm">
            <option value="" disabled>
              Font
            </option>
            {FONTS.map((f) => (
              <option key={f.label} value={f.value}>
                {f.label}
              </option>
            ))}
          </SearchSelect>
          <SearchSelect aria-label="Size" onChange={(e) => exec("fontSize", e.target.value)} defaultValue="" className="h-9 rounded-md border border-input bg-background px-1.5 text-sm">
            <option value="" disabled>
              Size
            </option>
            {SIZES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </SearchSelect>
          <span className="mx-1 h-6 w-px bg-border" />
          <button type="button" className={tool} aria-label="Bold" onClick={() => exec("bold")}>
            <Bold className="size-4" />
          </button>
          <button type="button" className={tool} aria-label="Italic" onClick={() => exec("italic")}>
            <Italic className="size-4" />
          </button>
          <button type="button" className={tool} aria-label="Underline" onClick={() => exec("underline")}>
            <Underline className="size-4" />
          </button>
          <button type="button" className={tool} aria-label="Strike through" onClick={() => exec("strikeThrough")}>
            <Strikethrough className="size-4" />
          </button>
          <span className="mx-1 h-6 w-px bg-border" />
          {COLORS.map((c) => (
            <button key={c} type="button" aria-label={`Colour ${c}`} onClick={() => exec("foreColor", c)} className="inline-flex size-9 items-center justify-center rounded-md hover:bg-muted">
              <span className="size-4 rounded-full border" style={{ backgroundColor: c }} />
            </button>
          ))}
          <span className="mx-1 h-6 w-px bg-border" />
          <button type="button" className={tool} aria-label="Bullet list" onClick={() => exec("insertUnorderedList")}>
            <List className="size-4" />
          </button>
          <button type="button" className={tool} aria-label="Numbered list" onClick={() => exec("insertOrderedList")}>
            <ListOrdered className="size-4" />
          </button>
          <button type="button" className={tool} aria-label="Checkbox list" onClick={checklist}>
            <ListChecks className="size-4" />
          </button>
          <span className="mx-1 h-6 w-px bg-border" />
          <button type="button" className={tool} aria-label="Align left" onClick={() => exec("justifyLeft")}>
            <AlignLeft className="size-4" />
          </button>
          <button type="button" className={tool} aria-label="Align centre" onClick={() => exec("justifyCenter")}>
            <AlignCenter className="size-4" />
          </button>
          <button type="button" className={tool} aria-label="Align right" onClick={() => exec("justifyRight")}>
            <AlignRight className="size-4" />
          </button>
        </div>
        <div
          ref={box}
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          aria-label="Note"
          data-placeholder="Write your note…"
          onClick={onClick}
          onKeyUp={keep}
          onMouseUp={keep}
          onTouchEnd={keep}
          onBlur={keep}
          className={cn("note-body min-h-[45dvh] px-4 py-3 text-base outline-none sm:text-sm", "empty:before:text-muted-foreground empty:before:content-[attr(data-placeholder)]")}
        />
      </div>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      <div className="flex flex-wrap justify-end gap-2">
        {onCancel ? (
          <Button variant="outline" onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
        <Button onClick={() => void save()} disabled={busy}>
          {editing ? "Save changes" : "Save note"}
        </Button>
      </div>
    </div>
  );
}
