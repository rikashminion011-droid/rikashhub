"use client";

import { Copy, Download, Eye, EyeOff, FileText, KeyRound, Lock, LockOpen, Pencil, Plus, Trash2, X } from "lucide-react";
import Image from "next/image";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { DatePicker } from "@/components/shared/date-picker";
import { ConfirmDialog } from "@/components/shared/option-dialogs";
import { PageHeader } from "@/components/shared/page-header";
import { SearchSelect } from "@/components/shared/search-select";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { deleteFileAction, deleteItemAction, saveItemAction } from "@/features/hub/actions";
import { FilesField } from "@/features/hub/components/files-field";
import { DOC_FIELD_LABEL, DOC_FIELD_TYPES, fileUrl, type HubData, type HubRow } from "@/features/hub/model";
import { Empty, Field, selectClass, textareaClass } from "@/features/life/components/fields";
import { formatDay, isDate } from "@/features/life/dates";
import { cn } from "@/lib/utils";
import { MIN_PIN, isLocked, lockText, newKey, openKey, unlockText, wrapKey } from "../lock";

type Type = HubRow<"docType">;
type Doc = HubRow<"doc">;
type Files = Record<string, { name: string; mime: string }>;
type Fields = HubData<"docType">["fields"];
const SHOW = ["docType", "doc", "docPin"];
const fieldId = () => Math.random().toString(36).slice(2, 12);
const field = (name: string, type: Fields[number]["type"] = "text") => ({ id: fieldId(), name, type });
/** Ready-made categories to start from; every field can be changed. */
const STARTERS: { name: string; emoji: string; fields: () => Fields }[] = [
  { name: "Cards", emoji: "💳", fields: () => [field("Bank"), field("Name on the card"), field("Card number", "secret"), field("Valid until")] },
  { name: "ID proofs", emoji: "🪪", fields: () => [field("Number", "secret"), field("Name"), field("Date of birth", "date")] },
  { name: "Insurance", emoji: "🛡️", fields: () => [field("Policy number"), field("Company"), field("Renewal date", "date"), field("Premium", "number")] },
  { name: "Vehicle", emoji: "🏍️", fields: () => [field("Registration number"), field("Insurance until", "date"), field("Pollution certificate until", "date")] },
  { name: "Bank accounts", emoji: "🏦", fields: () => [field("Bank"), field("Account number", "secret"), field("IFSC"), field("Branch")] },
  { name: "Certificates", emoji: "🎓", fields: () => [field("Issued by"), field("Issued on", "date")] },
];

/** Document Saver: categories with fields of your own; each document has its details, pictures and PDFs, previewed with the details below. */
export function DocumentsView({ initial, files: known }: { initial: HubRow[]; files: Files }) {
  const [rows, setRows] = useState(initial);
  const [files, setFiles] = useState(known);
  const [typeId, setTypeId] = useState<string | null>(null);
  const [typeEdit, setTypeEdit] = useState<Type | { starter: HubData<"docType"> } | null>(null);
  const [docEdit, setDocEdit] = useState<Doc | "new" | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  /** The choice of what to add, while there is no category yet, and the one being made from it. */
  const [choosing, setChoosing] = useState(false);
  const [starting, setStarting] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Type | Doc | null>(null);
  const [q, setQ] = useState("");
  const [key, setKey] = useState<CryptoKey | null>(null);
  /** What waits for the PIN; "change" sets a new one. */
  const [asking, setAsking] = useState<{ then: (key: CryptoKey) => void } | "change" | null>(null);

  const types = rows.filter((r): r is Type => r.kind === "docType");
  const docs = rows.filter((r): r is Doc => r.kind === "doc");
  const pin = rows.find((r): r is HubRow<"docPin"> => r.kind === "docPin") ?? null;
  const type = types.find((t) => t.id === typeId) ?? null;
  const typeOf = (d: Doc) => types.find((t) => t.id === d.parentId);
  const opened = docs.find((d) => d.id === openId) ?? null;
  const needle = q.trim().toLowerCase();
  const shown = docs.filter((d) => {
    if (type && d.parentId !== type.id) return false;
    const secret = new Set(typeOf(d)?.data.fields.filter((f) => f.type === "secret").map((f) => f.id));
    return !needle || [d.data.name, d.data.notes, ...Object.entries(d.data.values).flatMap(([id, v]) => (secret.has(id) ? [] : [v]))].join(" ").toLowerCase().includes(needle);
  });
  const withKey = (then: (key: CryptoKey) => void) => (key ? then(key) : setAsking({ then }));

  async function save(kind: "docType" | "doc" | "docPin", id: string | null, data: unknown, parentId?: string): Promise<string | null> {
    const r = await saveItemAction({ show: SHOW, kind, id, parentId, data }).catch(() => ({ ok: false as const, error: "Not saved. Check your connection and try again." }));
    if (!r.ok) return r.error;
    setRows(r.items);
    // A new category is made to put something in it, so its first document opens at once.
    const made = kind === "docType" && !id ? r.items.find((i) => i.kind === "docType" && !rows.some((old) => old.id === i.id)) : undefined;
    if (made) {
      setTypeId(made.id);
      setDocEdit("new");
    }
    return null;
  }

  async function start(s: (typeof STARTERS)[number]) {
    setStarting(s.name);
    const error = await save("docType", null, { name: s.name, emoji: s.emoji, fields: s.fields() });
    setStarting(null);
    if (error) toast.error(error);
    else setChoosing(false);
  }

  const starters = (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {STARTERS.map((s) => (
        <Button key={s.name} variant="outline" className="h-12 justify-start" disabled={starting !== null} onClick={() => void start(s)}>
          <span aria-hidden>{s.emoji}</span> {starting === s.name ? "Opening…" : s.name}
        </Button>
      ))}
      <Button
        variant="outline"
        className="h-12 justify-start border-dashed"
        disabled={starting !== null}
        onClick={() => {
          setChoosing(false);
          setTypeEdit({ starter: { name: "", emoji: "📄", fields: [] } });
        }}
      >
        <Plus /> Something else
      </Button>
    </div>
  );

  return (
    <>
      <PageHeader
        title="Document Saver"
        actions={
          <>
            {pin && key ? (
              <Button variant="outline" onClick={() => setKey(null)}>
                <Lock /> <span className="hidden sm:inline">Lock again</span>
              </Button>
            ) : null}
            {pin ? (
              <Button variant="outline" aria-label="Change the PIN" onClick={() => setAsking("change")}>
                <KeyRound />
              </Button>
            ) : null}
            <Button onClick={() => (types.length ? setDocEdit("new") : setChoosing(true))}>
              <Plus /> Add document
            </Button>
          </>
        }
      />
      <div className="space-y-4">
        {types.length === 0 ? (
          <section className="space-y-3 rounded-2xl border bg-card p-4">
            <div>
              <h2 className="font-semibold">What do you want to add first?</h2>
              <p className="text-sm text-muted-foreground">Choose one to add its details, pictures and files. It also becomes a category.</p>
            </div>
            {starters}
          </section>
        ) : (
          <>
            <div className="-mx-1 min-w-0 overflow-x-auto px-1 pb-1 [scrollbar-width:thin]">
              <div className="flex w-max gap-2" role="group" aria-label="Categories">
                {[{ id: null, label: "All", n: docs.length }, ...types.map((t) => ({ id: t.id, label: `${t.data.emoji} ${t.data.name}`, n: docs.filter((d) => d.parentId === t.id).length }))].map((t) => (
                  <button key={t.id ?? "all"} type="button" aria-pressed={typeId === t.id} onClick={() => setTypeId(t.id)} className={cn("h-9 shrink-0 rounded-full border px-4 text-sm font-medium whitespace-nowrap", typeId === t.id ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}>
                    {t.label} <span className="opacity-70">{t.n}</span>
                  </button>
                ))}
                <button type="button" onClick={() => setTypeEdit({ starter: { name: "", emoji: "📄", fields: [] } })} className="h-9 shrink-0 rounded-full border border-dashed px-4 text-sm font-medium text-muted-foreground hover:bg-muted">
                  + Category
                </button>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Input type="search" aria-label="Search documents" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} className="h-9 min-w-40 flex-1 text-base sm:max-w-xs sm:text-sm" />
              {type ? (
                <>
                  <Button size="sm" variant="outline" onClick={() => setTypeEdit(type)}>
                    <Pencil /> Edit category
                  </Button>
                  <Button size="icon-sm" variant="ghost" aria-label={`Delete ${type.data.name}`} onClick={() => setDeleting(type)}>
                    <Trash2 />
                  </Button>
                </>
              ) : null}
            </div>
            {shown.length ? (
              <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
                {shown.map((d) => (
                  <li key={d.id}>
                    <button type="button" onClick={() => setOpenId(d.id)} className="flex h-full w-full flex-col overflow-hidden rounded-2xl border bg-card text-left transition-shadow outline-none hover:shadow-md focus-visible:ring-3 focus-visible:ring-ring/50">
                      <span className="relative flex aspect-[16/10] w-full items-center justify-center bg-muted text-4xl">
                        <Preview id={d.data.files.find((f) => files[f]?.mime !== "application/pdf") ?? d.data.files[0]} files={files} fallback={typeOf(d)?.data.emoji ?? "📄"} />
                      </span>
                      <span className="min-w-0 p-3">
                        <span className="block truncate font-semibold">{d.data.name}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {typeOf(d)?.data.name}
                          {d.data.files.length ? ` · ${d.data.files.length} file${d.data.files.length === 1 ? "" : "s"}` : ""}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>{needle ? "No document matches." : "No documents here yet. Use Add document."}</Empty>
            )}
          </>
        )}
        <p className="text-xs text-muted-foreground">Hidden details are locked on this device with your PIN before they are saved. Pictures and files are private to your account but are not locked by the PIN. Never save a CVV, a card PIN or a bank password here.</p>
      </div>

      <Dialog open={choosing} onOpenChange={setChoosing}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Add document</DialogTitle>
            <DialogDescription>What is it?</DialogDescription>
          </DialogHeader>
          {starters}
        </DialogContent>
      </Dialog>
      {opened ? (
        <DocDialog
          key={opened.id}
          doc={opened}
          type={typeOf(opened) ?? null}
          files={files}
          sessionKey={key}
          withKey={withKey}
          onClose={() => setOpenId(null)}
          onEdit={() => {
            setOpenId(null);
            const secret = typeOf(opened)?.data.fields.some((f) => f.type === "secret" && opened.data.values[f.id]);
            if (secret) withKey(() => setDocEdit(opened));
            else setDocEdit(opened);
          }}
          onDelete={() => setDeleting(opened)}
        />
      ) : null}
      {typeEdit ? (
        <TypeDialog
          type={"id" in typeEdit ? typeEdit.data : typeEdit.starter}
          isNew={!("id" in typeEdit)}
          used={"id" in typeEdit ? new Set(docs.filter((d) => d.parentId === typeEdit.id).flatMap((d) => Object.keys(d.data.values).filter((k) => d.data.values[k]))) : new Set()}
          onClose={() => setTypeEdit(null)}
          onSave={(data) => save("docType", "id" in typeEdit ? typeEdit.id : null, data)}
        />
      ) : null}
      {docEdit && types.length ? (
        <DocForm
          doc={docEdit === "new" ? null : docEdit}
          types={types}
          firstType={docEdit === "new" ? (typeId ?? types[0]!.id) : docEdit.parentId!}
          files={files}
          sessionKey={key}
          withKey={withKey}
          onClose={() => setDocEdit(null)}
          onSave={async (parentId, data) => {
            const error = await save("doc", docEdit === "new" ? null : docEdit.id, data, parentId);
            if (error) return error;
            // Files taken off the document are deleted for good.
            if (docEdit !== "new") for (const f of docEdit.data.files) if (!data.files.includes(f)) void deleteFileAction({ id: f });
            toast.success("Document saved.");
            return null;
          }}
          onFiles={(more) => setFiles((f) => ({ ...f, ...more }))}
        />
      ) : null}
      {asking ? (
        <PinDialog
          check={pin?.data.check ?? null}
          change={asking === "change"}
          onClose={() => setAsking(null)}
          onStore={(check) => save("docPin", pin?.id ?? null, { check })}
          onOpen={(opened) => {
            setKey(opened);
            const then = asking === "change" ? null : asking.then;
            setAsking(null);
            then?.(opened);
          }}
        />
      ) : null}
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete ${deleting?.data.name ?? ""}?`}
        description={deleting?.kind === "docType" ? `Its ${docs.filter((d) => d.parentId === deleting.id).length} documents and their files are deleted too. This cannot be undone.` : "The document and its files are deleted. This cannot be undone."}
        confirmLabel="Delete"
        onConfirm={async () => {
          const gone = deleting!.kind === "docType" ? docs.filter((d) => d.parentId === deleting!.id) : [deleting as Doc];
          const r = await deleteItemAction({ show: SHOW, id: deleting!.id });
          if (!r.ok) return r.error;
          for (const f of gone.flatMap((d) => d.data.files)) void deleteFileAction({ id: f });
          setRows(r.items);
          setOpenId(null);
          if (deleting!.id === typeId) setTypeId(null);
          toast.success("Deleted.");
          return null;
        }}
      />
    </>
  );
}

function Preview({ id, files, fallback }: { id: string | undefined; files: Files; fallback: string }) {
  if (!id) return <span aria-hidden>{fallback}</span>;
  if (files[id]?.mime === "application/pdf") return <FileText className="size-10 text-muted-foreground" aria-hidden />;
  return <Image src={fileUrl(id)} alt="" fill unoptimized className="object-cover" />;
}

/** A PDF read here first: the site's own pages and files may not be framed by their address. */
function PdfView({ id, name }: { id: string; name: string }) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let url: string | null = null;
    let gone = false;
    fetch(fileUrl(id))
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
      .then((blob) => {
        if (!gone) setSrc((url = URL.createObjectURL(new Blob([blob], { type: "application/pdf" }))));
      })
      .catch(() => !gone && setFailed(true));
    return () => {
      gone = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [id]);
  // Android has no PDF viewer inside a page.
  const viewer = typeof navigator !== "undefined" && navigator.pdfViewerEnabled;
  if (src && viewer) return <iframe src={src} title={name} className="size-full" />;
  return (
    <span className="flex size-full flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
      <FileText className="size-12" aria-hidden />
      {failed ? "This file could not be opened." : src ? `${name}: use Save a copy to open it.` : "Opening…"}
    </span>
  );
}

const copy = (text: string) =>
  navigator.clipboard.writeText(text).then(
    () => toast.success("Copied."),
    () => toast.error("Could not copy."),
  );

/** A document: its files large on top, its details below. */
function DocDialog({ doc, type, files, sessionKey, withKey, onClose, onEdit, onDelete }: { doc: Doc; type: Type | null; files: Files; sessionKey: CryptoKey | null; withKey: (then: (key: CryptoKey) => void) => void; onClose: () => void; onEdit: () => void; onDelete: () => void }) {
  const [at, setAt] = useState(0);
  const [clear, setClear] = useState<Record<string, string>>({});
  const file = doc.data.files[at] ?? doc.data.files[0];
  const reveal = (id: string) =>
    withKey((key) => {
      unlockText(key, doc.data.values[id]!).then(
        (text) => setClear((c) => ({ ...c, [id]: text })),
        () => toast.error("This detail could not be opened."),
      );
    });
  const filled = (type?.data.fields ?? []).filter((f) => doc.data.values[f.id]);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{doc.data.name}</DialogTitle>
          <DialogDescription>{type ? `${type.data.emoji} ${type.data.name}` : ""}</DialogDescription>
        </DialogHeader>
        {file ? (
          <div className="space-y-2">
            <div className="relative h-[45dvh] overflow-hidden rounded-xl border bg-muted">{files[file]?.mime === "application/pdf" ? <PdfView key={file} id={file} name={files[file].name} /> : <Image src={fileUrl(file)} alt={files[file]?.name ?? "Picture"} fill unoptimized className="object-contain" />}</div>
            <div className="flex flex-wrap items-center gap-1.5">
              {doc.data.files.length > 1
                ? doc.data.files.map((f, i) => (
                    <button key={f} type="button" aria-label={`File ${i + 1}`} aria-pressed={f === file} onClick={() => setAt(i)} className={cn("relative flex size-12 items-center justify-center overflow-hidden rounded-lg border", f === file && "ring-2 ring-primary")}>
                      <Preview id={f} files={files} fallback="📄" />
                    </button>
                  ))
                : null}
              <a href={fileUrl(file)} download={files[file]?.name ?? "document"} className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium hover:bg-muted">
                <Download className="size-4" aria-hidden /> Save a copy
              </a>
            </div>
          </div>
        ) : null}
        {filled.length ? (
          <dl className="divide-y rounded-xl border text-sm">
            {filled.map((f) => {
              const value = doc.data.values[f.id]!;
              const secret = f.type === "secret" || isLocked(value);
              const text = secret ? (sessionKey ? clear[f.id] : undefined) : f.type === "date" && isDate(value) ? formatDay(value) : value;
              return (
                <div key={f.id} className="flex items-center gap-2 px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <dt className="text-xs text-muted-foreground">{f.name}</dt>
                    <dd className="font-medium break-words">{text ?? "••••••••"}</dd>
                  </div>
                  {secret ? (
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      aria-label={text === undefined ? `Show ${f.name}` : `Hide ${f.name}`}
                      onClick={() => (text === undefined ? reveal(f.id) : setClear(Object.fromEntries(Object.entries(clear).filter(([id]) => id !== f.id))))}
                    >
                      {text === undefined ? <Eye /> : <EyeOff />}
                    </Button>
                  ) : null}
                  {text !== undefined ? (
                    <Button type="button" size="icon-sm" variant="ghost" aria-label={`Copy ${f.name}`} onClick={() => void copy(text)}>
                      <Copy />
                    </Button>
                  ) : null}
                </div>
              );
            })}
          </dl>
        ) : null}
        {doc.data.notes ? <p className="text-sm whitespace-pre-wrap text-muted-foreground">{doc.data.notes}</p> : null}
        <DialogFooter>
          <Button variant="outline" onClick={onDelete}>
            <Trash2 /> Delete
          </Button>
          <Button onClick={onEdit}>
            <Pencil /> Edit
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DocForm({ doc, types, firstType, files, sessionKey, withKey, onClose, onSave, onFiles }: { doc: Doc | null; types: Type[]; firstType: string; files: Files; sessionKey: CryptoKey | null; withKey: (then: (key: CryptoKey) => void) => void; onClose: () => void; onSave: (parentId: string, data: HubData<"doc">) => Promise<string | null>; onFiles: (f: Files) => void }) {
  const [typeId, setTypeId] = useState(firstType);
  const [name, setName] = useState(doc?.data.name ?? "");
  const [values, setValues] = useState<Record<string, string>>(doc?.data.values ?? {});
  /** Hidden details typed anew; one left as it was keeps its locked text. */
  const [secrets, setSecrets] = useState<Record<string, string>>({});
  const [shown, setShown] = useState<Record<string, boolean>>({});
  const [docFiles, setDocFiles] = useState(doc?.data.files ?? []);
  const [notes, setNotes] = useState(doc?.data.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fields = types.find((t) => t.id === typeId)?.data.fields ?? [];

  async function store(key: CryptoKey | null) {
    setBusy(true);
    setError(null);
    try {
      const out = { ...values };
      for (const f of fields) {
        if (f.type !== "secret") continue;
        if (secrets[f.id] !== undefined) out[f.id] = secrets[f.id] ? await lockText(key!, secrets[f.id]!) : "";
        // A detail that was open until its field was made hidden is locked now.
        else if (out[f.id] && !isLocked(out[f.id]!)) out[f.id] = await lockText(key!, out[f.id]!);
      }
      const err = await onSave(typeId, { name, values: Object.fromEntries(Object.entries(out).filter(([, v]) => v)), files: docFiles, notes });
      if (err) setError(err);
      else onClose();
    } finally {
      setBusy(false);
    }
  }
  const needsKey = fields.some((f) => f.type === "secret" && (secrets[f.id] || (secrets[f.id] === undefined && values[f.id] && !isLocked(values[f.id]!))));
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <form
          className="space-y-3"
          autoComplete="off"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return setError("Give the document a name.");
            if (needsKey) withKey((key) => void store(key));
            else void store(sessionKey);
          }}
        >
          <DialogHeader>
            <DialogTitle>{doc ? "Edit document" : "Add document"}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name">
              <Input autoFocus={!doc} value={name} maxLength={120} placeholder="e.g. HDFC credit card" onChange={(e) => setName(e.target.value)} className="text-base sm:text-sm" />
            </Field>
            <Field label="Category">
              <SearchSelect value={typeId} disabled={doc !== null} onChange={(e) => setTypeId(e.target.value)} className={selectClass}>
                {types.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.data.emoji} {t.data.name}
                  </option>
                ))}
              </SearchSelect>
            </Field>
            {fields.map((f) => {
              if (f.type === "date")
                return (
                  <Field key={f.id} label={f.name}>
                    <DatePicker value={values[f.id] ?? ""} onChange={(v) => setValues({ ...values, [f.id]: v })} ariaLabel={f.name} clearable />
                  </Field>
                );
              if (f.type !== "secret")
                return (
                  <Field key={f.id} label={f.name}>
                    <Input inputMode={f.type === "number" ? "decimal" : undefined} value={values[f.id] ?? ""} maxLength={1000} onChange={(e) => setValues({ ...values, [f.id]: e.target.value })} className="text-base sm:text-sm" />
                  </Field>
                );
              const kept = secrets[f.id] === undefined && !!values[f.id];
              return (
                <Field key={f.id} label={`${f.name} (hidden)`}>
                  <span className="flex gap-1">
                    <Input
                      type={shown[f.id] ? "text" : "password"}
                      autoComplete="off"
                      data-1p-ignore
                      data-lpignore="true"
                      value={secrets[f.id] ?? ""}
                      maxLength={500}
                      placeholder={kept ? "Saved. Type to replace it" : ""}
                      onChange={(e) => setSecrets({ ...secrets, [f.id]: e.target.value })}
                      className="text-base sm:text-sm"
                    />
                    <Button type="button" size="icon" variant="ghost" aria-label={shown[f.id] ? "Hide what is typed" : "Show what is typed"} onClick={() => setShown({ ...shown, [f.id]: !shown[f.id] })}>
                      {shown[f.id] ? <EyeOff /> : <Eye />}
                    </Button>
                    {kept ? (
                      <Button type="button" size="icon" variant="ghost" aria-label={`Clear ${f.name}`} onClick={() => setSecrets({ ...secrets, [f.id]: "" })}>
                        <X />
                      </Button>
                    ) : null}
                  </span>
                </Field>
              );
            })}
          </div>
          <div className="space-y-1">
            <p className="text-xs font-medium text-muted-foreground">Pictures and PDFs</p>
            <FilesField documents value={docFiles} onChange={setDocFiles} types={files} onKnown={onFiles} />
          </div>
          <Field label="Notes">
            <textarea value={notes} maxLength={4000} onChange={(e) => setNotes(e.target.value)} className={textareaClass} />
          </Field>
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

function TypeDialog({ type, isNew, used, onClose, onSave }: { type: HubData<"docType">; isNew: boolean; /** Fields a document has something in. */ used: Set<string>; onClose: () => void; onSave: (d: HubData<"docType">) => Promise<string | null> }) {
  const [d, setD] = useState(type);
  const [error, setError] = useState<string | null>(null);
  const set = (id: string, patch: Partial<Fields[number]>) => setD({ ...d, fields: d.fields.map((f) => (f.id === id ? { ...f, ...patch } : f)) });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const err = await onSave({ ...d, fields: d.fields.filter((f) => f.name.trim()) });
            if (err) setError(err);
            else onClose();
          }}
        >
          <DialogHeader>
            <DialogTitle>{isNew ? "New category" : "Edit category"}</DialogTitle>
            <DialogDescription>Choose what each document in it holds.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-[4rem_1fr] gap-2">
            <Input aria-label="Picture" value={d.emoji} maxLength={8} onChange={(e) => setD({ ...d, emoji: e.target.value })} className="text-center text-lg" />
            <Input aria-label="Name of the category" autoFocus={isNew} placeholder="Name" value={d.name} maxLength={120} onChange={(e) => setD({ ...d, name: e.target.value })} className="text-base sm:text-sm" />
          </div>
          <ul className="space-y-1.5">
            {d.fields.map((f) => (
              <li key={f.id} className="flex items-center gap-1">
                <Input aria-label="Name of the detail" value={f.name} maxLength={60} onChange={(e) => set(f.id, { name: e.target.value })} className="min-w-0 flex-1 text-base sm:text-sm" />
                <SearchSelect
                  aria-label={`What ${f.name || "it"} is`}
                  value={f.type}
                  // A hidden detail already saved is locked text, which only a hidden field can open.
                  disabled={f.type === "secret" && used.has(f.id)}
                  onChange={(e) => set(f.id, { type: e.target.value as Fields[number]["type"] })}
                  className={cn(selectClass, "w-32 shrink-0")}
                >
                  {DOC_FIELD_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {DOC_FIELD_LABEL[t]}
                    </option>
                  ))}
                </SearchSelect>
                <Button type="button" size="icon-sm" variant="ghost" disabled={used.has(f.id)} title={used.has(f.id) ? "A document uses it" : undefined} aria-label={`Remove ${f.name}`} onClick={() => setD({ ...d, fields: d.fields.filter((x) => x.id !== f.id) })}>
                  <X />
                </Button>
              </li>
            ))}
          </ul>
          <Button type="button" size="sm" variant="outline" disabled={d.fields.length >= 30} onClick={() => setD({ ...d, fields: [...d.fields, field("")] })}>
            <Plus /> Add a detail
          </Button>
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button type="submit">Save</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Asks for the PIN, makes the first one, or changes it. The PIN never leaves the device. */
function PinDialog({ check, change, onClose, onStore, onOpen }: { check: string | null; change: boolean; onClose: () => void; onStore: (check: string) => Promise<string | null>; onOpen: (key: CryptoKey) => void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const setsNew = !check || change;
  async function submit() {
    if (setsNew && next.length < MIN_PIN) return setError(`Use at least ${MIN_PIN} numbers or letters.`);
    if (setsNew && next !== again) return setError("The two are not the same.");
    setBusy(true);
    setError(null);
    try {
      const key = check ? await openKey(check, current) : await newKey();
      if (!key) return setError("That PIN is not right.");
      const failed = setsNew ? await onStore(await wrapKey(key, next)) : null;
      if (failed) return setError(failed);
      if (setsNew) toast.success(check ? "PIN changed." : "PIN set.");
      onOpen(key);
    } finally {
      setBusy(false);
    }
  }
  const box = (label: string, value: string, onChange: (v: string) => void, focus = false) => (
    <Field label={label}>
      <Input type="password" autoFocus={focus} autoComplete="off" value={value} maxLength={100} onChange={(e) => onChange(e.target.value)} className="text-base" />
    </Field>
  );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <LockOpen className="size-4" /> {change ? "Change the PIN" : check ? "Document PIN" : "Make a document PIN"}
            </DialogTitle>
            <DialogDescription>{setsNew ? "It opens your hidden details. Write it down somewhere safe: if it is forgotten, nobody can open them, not even My Hub." : "Type your PIN to open the hidden details."}</DialogDescription>
          </DialogHeader>
          {check ? box(change ? "Present PIN" : "PIN", current, setCurrent, true) : null}
          {setsNew ? (
            <>
              {box("New PIN", next, setNext, !check)}
              {box("New PIN again", again, setAgain)}
            </>
          ) : null}
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button type="submit" disabled={busy}>
              {busy ? "Checking…" : setsNew ? "Save PIN" : "Open"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
