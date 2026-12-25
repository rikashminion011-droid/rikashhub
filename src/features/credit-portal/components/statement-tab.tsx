"use client";

import { AlertTriangle, CheckCircle2, ChevronDown, Download, Loader2, Trash2, Upload } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { CascadingSelect } from "@/components/shared/cascading-select";
import { FileDropZone } from "@/components/shared/file-drop-zone";
import { OthersInput } from "@/components/shared/others-input";
import { ConfirmDialog } from "@/components/shared/option-dialogs";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { groupCategories } from "@/features/quick-pay/cascade";
import type { AddResult } from "@/features/quick-pay/components/inline-add";
import { formatClock, formatLongDate } from "@/features/quick-pay/date-format";
import { istDateOf, istTimeOf } from "@/features/quick-pay/datetime";
import type { CategoryOption } from "@/features/quick-pay/types";
import { formatINR } from "@/lib/finance";
import { isOthersName } from "@/lib/others";
import { cn } from "@/lib/utils";
import type { PortalActions } from "../actions";
import { recipientShare, statementLabel, statementMonthOfFile, type CustomShares, type StatementSummary } from "../model";
import type { StatementRow } from "../server/service";
import { PeriodFilter } from "./period-filter";
import { RecipientEditor } from "./recipient-editor";
import { StatementFilter } from "./statement-filter";

const when = (iso: string) => {
  const d = new Date(iso);
  return { date: formatLongDate(istDateOf(d)), time: formatClock(istTimeOf(d)) };
};

const lineId = (id: string) => `line-${id}`;
/** Scrolls to a line of the table and marks it for a moment. */
function goToLine(id: string) {
  const row = document.getElementById(lineId(id));
  if (!row) return;
  row.scrollIntoView({ block: "center" });
  row.dataset.found = "";
  setTimeout(() => delete row.dataset.found, 2500);
}

interface PreviewLine {
  key: string;
  at: string;
  details: string;
  debitPaise: number;
  creditPaise: number;
}
interface Preview {
  fileName: string;
  lines: PreviewLine[];
  skipped: string[];
  summary: StatementSummary;
  savedKeys: string[];
}

/**
 * The Statement of a portal: the lines of the bank's statement. Import the statement PDF (an amount with a + in front, shown
 * green, is a credit; the others are debits), then fill in the reason, recipients and category of each line. Lines that show an
 * unbilled transaction settle it, so it is not counted twice. The Recipient heading opens a person's own page.
 */
export function StatementTab({
  portalId,
  portalName,
  rows,
  statements,
  totals,
  people: initialPeople,
  categories,
  creditCategories,
  actions,
  addPerson,
  today,
  defaultRange,
  defaultAll,
  defaultLabel,
  exportHref,
}: {
  portalId: string;
  portalName: string;
  rows: StatementRow[];
  /** HDFC: the uploaded statements, newest first, and the one shown ("all" for every one). They replace the month and dates. */
  statements?: { months: string[]; chosen: string };
  totals: { debitPaise: number; creditPaise: number };
  people: { id: string; name: string }[];
  categories: CategoryOption[];
  creditCategories: CategoryOption[];
  actions: Pick<PortalActions, "importStatement" | "updateStatementEntry" | "deleteStatementEntry" | "setCardInfo">;
  addPerson: (name: string) => Promise<{ ok: true; id: string; name: string } | { ok: false; error: string }>;
  today: string;
  /** The period shown when none is chosen. Without one, the current month. */
  defaultRange?: { from: string; to: string };
  /** The page opens on All time (Settings > Default dates). */
  defaultAll?: boolean;
  /** What resetting the dates goes back to, when it is not the billing cycle. */
  defaultLabel?: string;
  exportHref: string;
}) {
  const router = useRouter();
  const [people, setPeople] = useState(initialPeople);
  const [deleting, setDeleting] = useState<StatementRow | null>(null);
  const debitGroups = useMemo(() => groupCategories(categories), [categories]);
  const creditGroups = useMemo(() => groupCategories(creditCategories), [creditCategories]);

  const onAddPerson = async (name: string): Promise<AddResult> => {
    const r = await addPerson(name);
    if (!r.ok) return r;
    setPeople((p) => (p.some((x) => x.id === r.id) ? p : [...p, { id: r.id, name: r.name }]));
    return { ok: true, id: r.id };
  };

  const categoryName = (id: string | null) => (id ? ([...categories, ...creditCategories].find((c) => c.id === id)?.name ?? "") : "");
  async function save(row: StatementRow, change: Partial<{ reason: string; recipientIds: string[]; customShares: CustomShares | null; categoryId: string | null; categoryDetail: string }>) {
    const next = { reason: row.reason, recipientIds: row.recipientIds, customShares: row.customShares, categoryId: row.categoryId, categoryDetail: row.categoryDetail, ...change };
    const r = await actions.updateStatementEntry({ id: row.id, ...next });
    if (!r.ok) return void toast.error(r.error);
    if (r.fromUnbilled) toast.success("Used the amounts you typed on the unbilled transaction.");
    router.refresh();
  }

  const recipientPage = (id: string) => `/credit-cards/recipient/${id}?portal=${portalId}`;
  // After an import the page shows the statement that was uploaded.
  const onImported = (month?: string) => {
    if (statements && month) router.replace(`/credit-cards?${new URLSearchParams({ portal: portalId, tab: "statement", stmt: month }).toString()}`, { scroll: false });
    router.refresh();
  };
  const tools = (
    <>
      <ImportDialog portalId={portalId} portalName={portalName} byFile={statements !== undefined} actions={actions} onDone={onImported} />
      <a href={exportHref} className={cn(buttonVariants({ variant: "outline" }))}>
        <Download /> Export
      </a>
    </>
  );

  return (
    <div className="space-y-4">
      {statements ? (
        <StatementFilter months={statements.months} chosen={statements.chosen} year={today.slice(0, 4)}>
          {tools}
        </StatementFilter>
      ) : (
        <PeriodFilter today={today} defaultRange={defaultRange} defaultAll={defaultAll} defaultLabel={defaultLabel}>
          {tools}
        </PeriodFilter>
      )}

      <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm" aria-live="polite">
        <span>
          <span className="text-muted-foreground">Total debit </span>
          <span className="font-semibold text-red-600 dark:text-red-400 tabular-nums">{formatINR(totals.debitPaise)}</span>
        </span>
        <span>
          <span className="text-muted-foreground">Total credit </span>
          <span className="font-semibold text-green-600 dark:text-green-400 tabular-nums">{formatINR(totals.creditPaise)}</span>
        </span>
        <span className="text-muted-foreground">{rows.length} line{rows.length === 1 ? "" : "s"}</span>
      </div>

      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed py-12 text-center text-sm text-muted-foreground">{statements ? "No statement lines yet. Use Import to add the bank statement." : "No statement lines in this period. Use Import to add the bank statement."}</p>
      ) : (
        <div className="table-wrap-cards overflow-x-auto rounded-xl border bg-card xl:overflow-visible">
          <table className="table-cards w-full min-w-[64rem] table-fixed text-sm xl:min-w-0">
            <colgroup>
              <col style={{ width: "13%" }} />
              <col style={{ width: "20%" }} />
              <col style={{ width: "14%" }} />
              <col style={{ width: "9%" }} />
              <col style={{ width: "9%" }} />
              <col style={{ width: "16%" }} />
              <col style={{ width: "15%" }} />
              <col style={{ width: "4%" }} />
            </colgroup>
            <thead className="border-b bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-3 py-2.5 text-left font-medium">Date and Time</th>
                <th scope="col" className="px-3 py-2.5 text-left font-medium">Transaction Details</th>
                <th scope="col" className="px-3 py-2.5 text-left font-medium">Reason</th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">Debit</th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">Credit</th>
                <th scope="col" className="px-3 py-2.5 text-left font-medium">
                  {/* Opens the page of any one person */}
                  <DropdownMenu>
                    <DropdownMenuTrigger render={<button type="button" className="inline-flex items-center gap-1 font-medium underline-offset-4 hover:text-foreground hover:underline" aria-label="Recipient: open a person's page" />}>
                      Recipient <ChevronDown className="size-3" aria-hidden />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="w-48">
                      {people.length === 0 ? <p className="px-2 py-1.5 text-xs text-muted-foreground">No people yet.</p> : null}
                      {people.map((p) => (
                        <DropdownMenuItem key={p.id} render={<Link href={recipientPage(p.id)} />}>
                          {p.name}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </th>
                <th scope="col" className="px-3 py-2.5 text-left font-medium">Category</th>
                <th scope="col" className="w-10 px-2 py-2.5">
                  <span className="sr-only">Delete</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((r) => {
                const t = when(r.occurredAt);
                const credit = r.creditPaise > 0;
                return (
                  <tr key={r.id} id={lineId(r.id)} className="scroll-mt-24 align-top transition-colors duration-700 hover:bg-muted/30 data-found:bg-amber-100 dark:data-found:bg-amber-500/20">
                    <td className="px-3 py-2 whitespace-nowrap max-md:gap-2">
                      <p className="font-medium">{t.date}</p>
                      <p className="text-xs text-muted-foreground">{t.time}</p>
                    </td>
                    <td className="px-3 py-2 break-words text-muted-foreground">
                      {r.details}
                      {r.settledUnbilled ? <span className="ml-2 rounded-full bg-emerald-100 dark:bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:text-emerald-200">Settled unbilled</span> : null}
                    </td>
                    <td className="px-3 py-1.5" data-label="Reason" data-stack>
                      <Input aria-label={`Reason for ${r.details}`} placeholder="Reason" maxLength={200} defaultValue={r.reason} onBlur={(e) => e.target.value.trim() !== r.reason && void save(r, { reason: e.target.value })} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} className="h-8 w-full min-w-0 text-base sm:text-sm" />
                    </td>
                    <td className="px-3 py-2.5 text-right font-medium text-red-600 dark:text-red-400 tabular-nums" data-label="Debit">{r.debitPaise ? formatINR(r.debitPaise) : ""}</td>
                    <td className="px-3 py-2.5 text-right font-medium text-green-600 dark:text-green-400 tabular-nums" data-label="Credit">{credit ? formatINR(r.creditPaise) : ""}</td>
                    <td className="px-3 py-1.5" data-label="Recipients" data-stack>
                      <RecipientEditor ariaLabel={`Recipients of ${r.details}`} people={people} value={r.recipientIds} amountPaise={credit ? r.creditPaise : r.debitPaise} customShares={r.customShares} onSave={(ids, customShares) => save(r, { recipientIds: ids, customShares })} onAddPerson={onAddPerson} />
                    </td>
                    <td className="px-3 py-1.5" data-label="Category" data-stack>
                      <div className="w-full min-w-0">
                        <CascadingSelect compact clearable ariaLabel={`Category of ${r.details}`} groups={credit ? creditGroups : debitGroups} value={r.categoryId} onChange={(v) => void save(r, { categoryId: v })} placeholder="Category" searchPlaceholder="Search categories…" />
                        {isOthersName(categoryName(r.categoryId)) ? <OthersInputOnBlur key={`${r.id}-${r.categoryDetail}`} label={`Category of ${r.details}`} initial={r.categoryDetail} onSave={(v) => void save(r, { categoryDetail: v })} /> : null}
                      </div>
                    </td>
                    <td className="px-2 py-1.5 text-right" data-actions>
                      <Button type="button" variant="ghost" size="icon-sm" aria-label={`Delete ${r.details}`} onClick={() => setDeleting(r)} className="text-muted-foreground hover:text-destructive">
                        <Trash2 />
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <RecipientTotals rows={rows} people={people} recipientPage={recipientPage} />

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete this statement line?"
        description={deleting ? `${deleting.details}. If it settled an unbilled transaction, that one is unbilled again.` : ""}
        confirmLabel="Delete"
        onConfirm={async () => {
          if (!deleting) return null;
          const r = await actions.deleteStatementEntry({ id: deleting.id });
          if (!r.ok) return r.error;
          toast.success("Line deleted.");
          router.refresh();
          return null;
        }}
      />
    </div>
  );
}

// ───────────────────────── Import ─────────────────────────

function ImportDialog({ portalId, portalName, byFile, actions, onDone }: { portalId: string; portalName: string; /** Statements are shown by uploaded file, so say which one this is. */ byFile: boolean; actions: Pick<PortalActions, "importStatement" | "setCardInfo">; onDone: (month?: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" />}>
        <Upload /> Import
      </DialogTrigger>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-[min(96rem,calc(100vw-2rem))]">
        <DialogHeader>
          <DialogTitle>Import {portalName} statement</DialogTitle>
          <DialogDescription>Upload the credit card statement PDF from the bank. You see what it holds before anything is saved. Fill in the reason, recipients and category afterwards in the table.</DialogDescription>
        </DialogHeader>
        {open ? <ImportBody portalId={portalId} byFile={byFile} actions={actions} onClose={() => setOpen(false)} onDone={onDone} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function ImportBody({ portalId, byFile, actions, onClose, onDone }: { portalId: string; byFile: boolean; actions: Pick<PortalActions, "importStatement" | "setCardInfo">; onClose: () => void; onDone: (month?: string) => void }) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [uploading, setUploading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ imported: number; duplicates: number; settled: number; month: string } | null>(null);

  const saved = useMemo(() => new Set(preview?.savedKeys ?? []), [preview]);
  const month = useMemo(() => (preview ? statementMonthOfFile(preview.summary, preview.lines.map((l) => istDateOf(new Date(l.at)))) : null), [preview]);
  const fresh = preview ? preview.lines.filter((l) => !saved.has(l.key)) : [];
  const debit = fresh.reduce((s, l) => s + l.debitPaise, 0);
  const credit = fresh.reduce((s, l) => s + l.creditPaise, 0);

  async function upload(file: File) {
    setError(null);
    setUploading(true);
    try {
      const body = new FormData();
      body.set("file", file);
      body.set("portalId", portalId);
      const res = await fetch("/credit-cards/statement", { method: "POST", body });
      const json = (await res.json().catch(() => null)) as ({ ok: true } & Preview) | { ok: false; error: string } | null;
      if (!json || !json.ok) return setError(json && !json.ok ? json.error : "Could not read that file. Please try again.");
      setPreview(json);
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setUploading(false);
    }
  }

  async function runImport() {
    if (!preview || importing) return;
    setImporting(true);
    setError(null);
    const r = await actions.importStatement({
      portalId,
      month,
      lines: preview.lines.map((l) => ({ key: l.key, at: l.at, details: l.details, debitPaise: l.debitPaise, creditPaise: l.creditPaise, reason: "", recipientIds: [], categoryId: null })),
    });
    setImporting(false);
    if (!r.ok) return setError(r.error);
    setDone(r);
    onDone(r.month);
  }

  async function applySummary() {
    const s = preview?.summary;
    if (!s || s.totalCreditPaise === null || s.availableCreditPaise === null) return;
    const r = await actions.setCardInfo({ id: portalId, total: (s.totalCreditPaise / 100).toFixed(2), used: (Math.max(0, s.totalCreditPaise - s.availableCreditPaise) / 100).toFixed(2) });
    if (r.ok) {
      toast.success("Card information updated from the statement.");
      onDone();
    } else toast.error(r.error);
  }

  if (done) {
    return (
      <div className="space-y-4">
        <p className="flex items-start gap-2 text-sm">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
          <span>
            <span className="font-semibold">{done.imported} line{done.imported === 1 ? "" : "s"} imported{byFile ? ` to ${statementLabel(done.month)}` : ""}.</span>
            {done.duplicates > 0 ? ` ${done.duplicates} were already there and were skipped.` : ""}
            {done.settled > 0 ? ` ${done.settled} unbilled transaction${done.settled === 1 ? " was" : "s were"} settled by the statement.` : ""}
          </span>
        </p>
        <DialogFooter>
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {!preview ? (
        <div className="space-y-3">
          <FileDropZone
            accept="application/pdf,.pdf"
            disabled={uploading}
            label="Choose or drop the statement PDF"
            rejectMessage="Choose the card statement PDF."
            onFiles={([f]) => void upload(f)}
            className="flex flex-col items-center gap-2 px-4 py-8 text-center"
          >
            {({ dragging }) => (
              <>
                {uploading ? <Loader2 className="size-6 animate-spin text-muted-foreground" aria-hidden /> : <Upload className="size-6 text-muted-foreground" aria-hidden />}
                <p className="text-sm font-medium">{uploading ? "Reading…" : dragging ? "Drop to upload" : "Drag the statement PDF here"}</p>
                <span className={buttonVariants({ variant: "outline", size: "sm" })}>Choose the PDF</span>
              </>
            )}
          </FileDropZone>
        </div>
      ) : (
        <>
          <p className="text-sm">
            <span className="font-semibold">{preview.fileName}</span> · {preview.lines.length} lines found, {fresh.length} new
            {preview.lines.length - fresh.length > 0 ? `, ${preview.lines.length - fresh.length} already imported` : ""}. Debits {formatINR(debit)} · Credits {formatINR(credit)}.
          </p>
          {byFile && month ? (
            <p className="text-sm">
              This file is <span className="font-semibold">{statementLabel(month)}</span>. A line that is also in another statement is shown once, in the earlier one.
            </p>
          ) : null}
          {preview.summary.totalCreditPaise !== null && preview.summary.availableCreditPaise !== null ? (
            <p className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/50 px-3 py-2 text-sm">
              The statement shows a credit limit of {formatINR(preview.summary.totalCreditPaise)} with {formatINR(preview.summary.availableCreditPaise)} available.
              <button type="button" onClick={() => void applySummary()} className="font-medium underline underline-offset-4">
                Use these for Card Information
              </button>
            </p>
          ) : null}
          {preview.skipped.length > 0 ? (
            <div role="alert" className="space-y-1 rounded-lg bg-amber-50 dark:bg-amber-500/15 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
              <p className="flex items-start gap-2 font-medium">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden /> {preview.skipped.length} line{preview.skipped.length === 1 ? "" : "s"} could not be read and will be left out. Add {preview.skipped.length === 1 ? "it" : "them"} by hand:
              </p>
              <ul className="list-disc space-y-0.5 pl-9 break-words">
                {preview.skipped.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="max-h-[50vh] overflow-auto rounded-xl border">
            <table className="w-full text-sm">
              <thead className="sticky top-0 border-b bg-muted text-xs text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">Date and Time</th>
                  <th className="px-3 py-2 text-left font-medium">Transaction Details</th>
                  <th className="px-3 py-2 text-right font-medium">Debit</th>
                  <th className="px-3 py-2 text-right font-medium">Credit</th>
                  <th className="px-3 py-2 text-left font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {preview.lines.map((l) => {
                  const t = when(l.at);
                  const old = saved.has(l.key);
                  return (
                    <tr key={l.key} className={old ? "opacity-50" : undefined}>
                      <td className="px-3 py-1.5 whitespace-nowrap">
                        {t.date}, {t.time}
                      </td>
                      <td className="px-3 py-1.5 break-words">{l.details}</td>
                      <td className="px-3 py-1.5 text-right text-red-600 dark:text-red-400 tabular-nums">{l.debitPaise ? formatINR(l.debitPaise) : ""}</td>
                      <td className="px-3 py-1.5 text-right text-green-600 dark:text-green-400 tabular-nums">{l.creditPaise ? formatINR(l.creditPaise) : ""}</td>
                      <td className="px-3 py-1.5 text-xs">{old ? "Already imported" : "New"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      {preview ? (
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => { setPreview(null); setError(null); }} disabled={importing}>
            Choose another file
          </Button>
          <Button type="button" onClick={runImport} disabled={importing || fresh.length === 0}>
            {importing ? <Loader2 className="animate-spin" /> : null} {importing ? "Importing…" : `Import ${fresh.length} new line${fresh.length === 1 ? "" : "s"}`}
          </Button>
        </DialogFooter>
      ) : null}
    </div>
  );
}

// ───────────────────────── All recipients ─────────────────────────

/**
 * "Show all recipient amounts", under the table: every person on the lines above with what they have in this period (a line for
 * several people is shared evenly or as typed by hand, the same way Debt Management shares it). Pressing a name opens that
 * person's page with all their lines. "No recipient chosen" opens to the lines it is made of; pressing one goes to it in the table, to choose its people.
 */
function RecipientTotals({ rows, people, recipientPage }: { rows: StatementRow[]; people: { id: string; name: string }[]; recipientPage: (id: string) => string }) {
  const [open, setOpen] = useState(false);
  const [noneOpen, setNoneOpen] = useState(false);
  const list = useMemo(() => {
    const byId = new Map<string, { debit: number; credit: number; lines: number }>();
    for (const r of rows) {
      for (const id of r.recipientIds) {
        const t = byId.get(id) ?? { debit: 0, credit: 0, lines: 0 };
        t.debit += recipientShare(r.debitPaise, r.recipientIds, id, r.customShares);
        t.credit += recipientShare(r.creditPaise, r.recipientIds, id, r.customShares);
        t.lines += 1;
        byId.set(id, t);
      }
    }
    return [...byId.entries()]
      .map(([id, t]) => ({ id, name: people.find((p) => p.id === id)?.name ?? "Person", ...t }))
      // A person whose amount comes to 0.00 is not listed.
      .filter((p) => p.debit - p.credit !== 0)
      .sort((a, b) => b.debit - b.credit - (a.debit - a.credit));
  }, [rows, people]);
  const none = rows.filter((r) => r.recipientIds.length === 0);
  const noneDebit = none.reduce((s, r) => s + r.debitPaise, 0);
  const noneCredit = none.reduce((s, r) => s + r.creditPaise, 0);
  // Like a person, not listed when it comes to 0.00.
  const showsNone = noneDebit - noneCredit !== 0;

  function exportCsv() {
    const q = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const money = (p: number) => (p / 100).toFixed(2);
    const lines = [["Recipient", "Lines", "Debit", "Credit", "Net"].map(q).join(",")];
    for (const p of list) lines.push([q(p.name), p.lines, money(p.debit), money(p.credit), money(p.debit - p.credit)].join(","));
    if (showsNone) lines.push([q("No recipient chosen"), none.length, money(noneDebit), money(noneCredit), money(noneDebit - noneCredit)].join(","));
    const url = URL.createObjectURL(new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "recipient-report.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  if (rows.length === 0) return null;
  return (
    <section className="space-y-2" aria-label="Recipient amounts">
      <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex h-10 items-center gap-1.5 rounded-lg border bg-card px-4 text-sm font-semibold outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} aria-hidden />
        {open ? "Hide all recipient amounts" : "Show all recipient amounts"}
      </button>
      {open ? (
        <button type="button" onClick={exportCsv} className="inline-flex h-10 items-center gap-1.5 rounded-lg border bg-card px-4 text-sm font-semibold outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50">
          <Download className="size-4" aria-hidden /> Export
        </button>
      ) : null}
      </div>
      {open ? (
        <div className="table-wrap-cards overflow-x-auto rounded-xl border bg-card">
          <table className="table-cards w-full min-w-[26rem] text-sm">
            <thead className="border-b bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-3 py-2.5 text-left font-medium">Recipient</th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">Lines</th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">Debit</th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">Credit</th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">Net</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {list.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-4 text-center text-muted-foreground">
                    No recipient is chosen on any line yet.
                  </td>
                </tr>
              ) : (
                list.map((p) => (
                  <tr key={p.id} className="hover:bg-muted/30">
                    <td className="px-3 py-2.5">
                      <Link href={recipientPage(p.id)} className="font-medium underline-offset-4 hover:underline">
                        {p.name}
                      </Link>
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-muted-foreground" data-label="Lines">{p.lines}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-red-600 dark:text-red-400" data-label="Debit">{p.debit ? formatINR(p.debit) : ""}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-green-600 dark:text-green-400" data-label="Credit">{p.credit ? formatINR(p.credit) : ""}</td>
                    <td className="px-3 py-2.5 text-right font-semibold tabular-nums" data-label="Net">{formatINR(p.debit - p.credit)}</td>
                  </tr>
                ))
              )}
              {showsNone ? (
                <tr className="text-muted-foreground hover:bg-muted/30">
                  <td className="px-3 py-2.5">
                    <button type="button" aria-expanded={noneOpen} onClick={() => setNoneOpen((o) => !o)} className="inline-flex items-center gap-1 rounded-sm font-medium underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">
                      No recipient chosen <ChevronDown className={cn("size-3.5 transition-transform", noneOpen && "rotate-180")} aria-hidden />
                    </button>
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums" data-label="Lines">{none.length}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums" data-label="Debit">{noneDebit ? formatINR(noneDebit) : ""}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums" data-label="Credit">{noneCredit ? formatINR(noneCredit) : ""}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums" data-label="Net">{formatINR(noneDebit - noneCredit)}</td>
                </tr>
              ) : null}
              {showsNone && noneOpen
                ? none.map((r) => {
                    const t = when(r.occurredAt);
                    return (
                      <tr key={r.id} className="bg-muted/20 hover:bg-muted/50">
                        <td colSpan={2} className="px-3 py-2 md:pl-7">
                          <button type="button" title="Go to this line" onClick={() => goToLine(r.id)} className="rounded-sm text-left outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">
                            <span className="block font-medium break-words">{r.reason || r.details}</span>
                            <span className="block text-xs text-muted-foreground">{r.reason ? `${r.details} · ` : ""}{t.date}, {t.time}</span>
                          </button>
                        </td>
                        <td className="px-3 py-2 text-right text-red-600 dark:text-red-400 tabular-nums" data-label="Debit">{r.debitPaise ? formatINR(r.debitPaise) : ""}</td>
                        <td className="px-3 py-2 text-right text-green-600 dark:text-green-400 tabular-nums" data-label="Credit">{r.creditPaise ? formatINR(r.creditPaise) : ""}</td>
                        <td />
                      </tr>
                    );
                  })
                : null}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}

/** The Others box in a statement row: saved when you leave it, like the Reason beside it. */
function OthersInputOnBlur({ label, initial, onSave }: { label: string; initial: string; onSave: (value: string) => void }) {
  const [value, setValue] = useState(initial);
  return (
    <div onBlur={() => value.trim() !== initial && onSave(value)} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}>
      <OthersInput label={label} placeholder="Others – which?" value={value} onChange={setValue} className="mt-1 h-8" />
    </div>
  );
}
