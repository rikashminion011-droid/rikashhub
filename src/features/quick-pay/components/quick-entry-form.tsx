"use client";

import { Check, Loader2, Plus, Receipt, Settings2, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/option-dialogs";
import { DatePicker, TimePicker } from "@/components/shared/date-picker";
import { Button } from "@/components/ui/button";
import { formatINR } from "@/lib/finance";
import { rememberChoice } from "../recent-choices";
import type { QuickAddActions, QuickPayActions } from "../actions";
import { formatTransactionWhen, istDateOf, istTimeOf } from "../datetime";
import { defaultCreditSelection, emptyState, fromEntry, startState, toQuickPayInput, type FormState } from "../entry-state";
import type { EntryDetails, QuickPayOptions, RecentCredit } from "../types";
import { validateQuickPayInput, type EntryType, type QuickPayErrors } from "../validation";
import { EntryFields } from "./entry-fields";
import { notifyDataChanged } from "./period-context";
import { SelfTransferDialog } from "./transfer-dialog";
import { useQuickAdd } from "./use-quick-add";

const newRequestId = () => crypto.randomUUID();

/** The Quick Entry form: record a debit or credit. Compact, with the same fields as the edit pop-up in Transaction History. */
/** What a new entry starts with when it is opened from somewhere else (Food Entry: the meal's notes and amount, and its day). */
export interface EntryPrefill {
  reason: string;
  amountPaise: number;
  /** YYYY-MM-DD; today when left out. */
  date?: string;
  /** The bank; the usual one when left out. */
  accountId?: string | null;
}

/** A new entry that was just saved, for whoever opened the form. */
export interface SavedEntry {
  id: string;
  type: EntryType;
  reason: string;
  amountPaise: number;
}

const withBank = (form: FormState, accountId?: string | null): FormState => (accountId ? { ...form, accountId } : form);

export function QuickEntryForm({
  initialOptions,
  initialEntry,
  prefill,
  startType,
  links = true,
  actions,
  onSaved,
}: {
  /** A new entry that starts filled in: a Debit with this reason, amount and day. */
  prefill?: EntryPrefill;
  /** A new entry that starts as a Debit or a Credit, whatever Settings opens with (the phone widget's two buttons). */
  startType?: EntryType;
  /** The links to Settings and Transaction History under the form. */
  links?: boolean;
  initialOptions: QuickPayOptions;
  /** Set when the form is in a pop-up (Add on Transaction History): called once a new entry is saved, to close it. */
  onSaved?: (saved: SavedEntry) => void;
  /** Set when the page was opened to edit one saved entry (?entry=…). */
  initialEntry: EntryDetails | null;
  actions: QuickPayActions & QuickAddActions;
}) {
  const [options, setOptions] = useState(initialOptions);
  // Newer options from the page (or the Add pop-up) are taken in without touching what has been typed.
  const [given, setGiven] = useState(initialOptions);
  if (given !== initialOptions) {
    setGiven(initialOptions);
    setOptions(initialOptions);
  }
  const [form, setFormState] = useState<FormState>(() =>
    initialEntry
      ? fromEntry(initialEntry, initialOptions.settings)
      : prefill
        ? withBank(
            {
              ...(startType ? startState("DEBIT", initialOptions) : emptyState(initialOptions.settings, initialOptions)),
              type: "DEBIT",
              reason: prefill.reason,
              amount: (prefill.amountPaise / 100).toFixed(2).replace(/\.00$/, ""),
            },
            prefill.accountId,
          )
        : startType
          ? startState(startType, initialOptions)
          : emptyState(initialOptions.settings, initialOptions),
  );
  const [errors, setErrors] = useState<QuickPayErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [requestId, setRequestId] = useState(newRequestId);
  // The day a new entry is for: today, unless an earlier day is picked in the Add pop-up.
  const [today] = useState(() => istDateOf(new Date()));
  const [entryDate, setEntryDate] = useState(prefill?.date && prefill.date <= today ? prefill.date : today);
  // Its time: null means now, and the box keeps showing the current time until another one is picked.
  const [entryTime, setEntryTime] = useState<string | null>(null);
  const [nowTime, setNowTime] = useState(() => istTimeOf(new Date()));

  // The saved entry being edited (opened with ?entry=…); none means a new entry.
  const [current, setCurrent] = useState<EntryDetails | null>(initialEntry);

  const [credits, setCredits] = useState<RecentCredit[] | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const router = useRouter();

  const setForm = useCallback((update: (f: FormState) => FormState) => setFormState((f) => update(f)), []);
  const clearError = useCallback((key: keyof QuickPayErrors) => setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e)), []);
  const adders = useQuickAdd(actions, setOptions);

  // Only the Add pop-ups, where an earlier transaction can be added, ask for the date and time. Quick Entry saves on now.
  const asksWhen = !current && Boolean(onSaved);
  useEffect(() => {
    if (!asksWhen) return;
    const timer = window.setInterval(() => setNowTime(istTimeOf(new Date())), 10_000);
    return () => window.clearInterval(timer);
  }, [asksWhen]);
  /** The date and time to save with, or null for today and now, which the server stamps itself. */
  const chosenWhen = () => (asksWhen && (entryDate !== today || entryTime !== null) ? { date: entryDate, time: entryTime ?? istTimeOf(new Date()) } : null);

  // ── Loading data the form needs ─────────────────────────────────────────

  /** Pick up banks, categories, people and settings changed in another tab as soon as you come back to this one. */
  useEffect(() => {
    const refresh = async () => {
      if (document.visibilityState !== "visible") return;
      const result = await actions.getOptions();
      if (result.ok) setOptions(result.options);
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [actions]);

  // The Credits Added panel only exists for a Debit with it ticked. What it lists comes from Settings,
  // and is fetched each time it opens.
  const showCredits = form.type === "DEBIT" && form.creditsAdded;
  const loadingCredits = showCredits && credits === null;
  useEffect(() => {
    if (!showCredits || credits !== null) return;
    let cancelled = false;
    void actions.getRecentCredits().then((result) => {
      if (cancelled) return;
      if (result.ok) {
        setCredits(result.credits);
        // The first time it opens, select what the settings say to select (nothing, the latest, or the newest few).
        setFormState((f) => (f.creditIds.length > 0 ? f : { ...f, creditIds: defaultCreditSelection(result.credits, options.settings.credits) }));
      } else {
        setCredits([]);
        toast.error(result.error);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [showCredits, credits, actions, options.settings.credits]);

  function toggleCredits(on: boolean) {
    setFormState((f) => ({ ...f, creditsAdded: on, creditIds: on ? f.creditIds : [] }));
    if (!on) setCredits(null); // fetched fresh the next time it is opened
  }

  /** Leaves the entry being edited and starts a fresh one. */
  function startNew() {
    setCurrent(null);
    setFormState(emptyState(options.settings, options));
    setRequestId(newRequestId());
    setCredits(null);
    setErrors({});
    setFormError(null);
    router.replace("/quick-pay");
  }

  // ── Save and delete ─────────────────────────────────────────────────────

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    setFormError(null);

    const input = toQuickPayInput(form);
    const checked = validateQuickPayInput(input);
    if (!checked.ok) {
      setErrors(checked.errors);
      const first = (["amount", "bank", "split"] as const).find((k) => checked.errors[k]) ?? (checked.errors.splitValue ? "split" : null);
      if (first) document.getElementById(`qp-field-${first}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    setErrors({});

    setSaving(true);
    let result: Awaited<ReturnType<QuickPayActions["saveEntry"]>>;
    try {
      result = await actions.saveEntry({ requestId, entryId: current?.id ?? null, ...input, ...chosenWhen() });
    } catch {
      result = { ok: false, error: "Could not reach the server. Nothing was saved. Check your connection and try again." };
    }
    setSaving(false);

    if (!result.ok) {
      setErrors((result.fieldErrors ?? {}) as QuickPayErrors);
      setFormError(result.error);
      toast.error(result.error);
      return;
    }

    notifyDataChanged();
    rememberChoice("category", input.categoryId);
    rememberChoice("bank", form.accountId);
    if (result.updated) {
      toast.success("Entry updated.");
      setCurrent({
        ...current!,
        type: form.type,
        amountPaise: result.amountPaise,
        reason: form.reason.trim(),
        accountId: form.accountId!,
        categoryId: input.categoryId,
        splitKind: checked.value.splitKind,
        shares: checked.value.shares.map((x) => ({ partyId: x.partyId, name: options.persons.find((p) => p.id === x.partyId)?.name ?? "", percent: x.percent, sharePaise: x.sharePaise })),
        creditIds: [...(input.creditIds ?? [])],
      });
    } else {
      toast.success(result.duplicate ? "That entry was already saved." : `${form.type === "CREDIT" ? "Credit" : "Debit"} of ${formatINR(result.amountPaise)} saved.`, {
        description: "It now appears in Transaction History.",
        // In the pop-up on Transaction History the entry is already in view behind it.
        action: onSaved ? undefined : { label: "View", onClick: () => router.push("/quick-pay/transactions") },
      });
      setFormState(emptyState(options.settings, options));
      setRequestId(newRequestId());
      setEntryDate(today);
      setEntryTime(null);
      setCredits(null);
      router.refresh(); // today's summary and recent entries
      onSaved?.({ id: result.id, type: form.type, reason: form.reason.trim(), amountPaise: result.amountPaise });
    }
  }

  async function removeEntry(): Promise<string | null> {
    if (!current) return null;
    const result = await actions.deleteEntry({ id: current.id });
    if (!result.ok) return result.error;
    toast.success("Entry deleted.");
    notifyDataChanged();
    setCurrent(null);
    setFormState(emptyState(options.settings, options));
    setRequestId(newRequestId());
    setCredits(null);
    router.refresh();
    router.replace("/quick-pay");
    return null;
  }

  // ── Render ──────────────────────────────────────────────────────────────

  const when = current ? formatTransactionWhen(new Date(current.occurredAt)) : null;

  // No title and no box: plain fields on the page. Only an entry opened for editing gets a small heading.
  return (
    <div className="space-y-2.5 max-sm:space-y-1.5">
      {current ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-sm font-semibold">Edit Entry</p>
            {when ? <p className="truncate text-xs text-muted-foreground">{when.date} · {when.timeAndDay}</p> : null}
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={startNew}>
            <Plus /> New
          </Button>
        </div>
      ) : null}

      <div>
        <form
          onSubmit={onSubmit}
          noValidate
          method="post"
          className="space-y-2.5 max-sm:space-y-1.5"
          // When the keyboard opens, the box being typed in is brought into view instead of hiding under it.
          onFocusCapture={(e) => {
            const el = e.target as HTMLElement;
            if (window.matchMedia("(max-width: 639px)").matches && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) window.setTimeout(() => el.scrollIntoView({ block: "center", behavior: "smooth" }), 250);
          }}
        >
          <EntryFields
            top={
              asksWhen ? (
                <div className="grid grid-cols-2 gap-2">
                  <DatePicker shortText ariaLabel="Choose the date of this entry" value={entryDate} max={today} onChange={(d) => setEntryDate(d || today)} className="h-9" />
                  <TimePicker ariaLabel="Choose the time of this entry" value={entryTime ?? nowTime} onChange={(t) => setEntryTime(t || null)} className="h-9" />
                </div>
              ) : undefined
            }
            form={form}
            setForm={setForm}
            errors={errors}
            clearError={clearError}
            options={options}
            idPrefix="qp"
            credits={credits}
            loadingCredits={loadingCredits}
            onToggleCredits={toggleCredits}
            onAddCategory={adders.addCategory}
            onAddPerson={adders.addPerson}
            onAssignReason={adders.assignReason}
            onSelfTransfer={actions.saveTransfer ? () => setTransferOpen(true) : undefined}
          />

          {formError ? (
            <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {formError}
            </p>
          ) : null}

          {/* On a phone the Save button stays in reach at the bottom while the fields scroll. */}
          <div className="flex flex-wrap justify-end gap-2 max-sm:sticky max-sm:bottom-0 max-sm:z-20 max-sm:-mx-1 max-sm:bg-background/95 max-sm:px-1 max-sm:py-1.5 max-sm:backdrop-blur">
            <Button type="submit" className="h-10 min-w-36 rounded-lg px-6 text-sm font-semibold" disabled={saving}>
              {saving ? <Loader2 className="animate-spin" /> : <Check />}
              {saving ? "Saving…" : current ? "Update" : "Save"}
            </Button>
            {current ? (
              <Button type="button" variant="outline" className="h-10 rounded-lg text-destructive" onClick={() => setConfirmDelete(true)} disabled={saving}>
                <Trash2 /> Delete
              </Button>
            ) : null}
          </div>

          {links ? <nav aria-label="Related pages" className="grid grid-cols-2 divide-x rounded-lg border bg-card text-sm">
            <Link href="/quick-pay/settings" className="flex min-h-10 items-center justify-center gap-1.5 px-3 py-1.5 text-center font-medium text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground max-sm:min-h-8 max-sm:py-1 max-sm:text-xs">
              <Settings2 className="size-3.5 shrink-0" aria-hidden /> Settings
            </Link>
            <Link href="/quick-pay/transactions" className="flex min-h-10 items-center justify-center gap-1.5 px-3 py-1.5 text-center font-medium text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground max-sm:min-h-8 max-sm:py-1 max-sm:text-xs">
              <Receipt className="size-3.5 shrink-0" aria-hidden /> Transaction History
            </Link>
          </nav> : null}
        </form>
      </div>

      {actions.saveTransfer ? <SelfTransferDialog open={transferOpen} onOpenChange={setTransferOpen} options={options} saveTransfer={actions.saveTransfer} when={transferOpen ? (chosenWhen() ?? undefined) : undefined} /> : null}
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Delete this entry?"
        description="It disappears from Transaction History and the bank balance is recalculated. This cannot be undone."
        confirmLabel="Delete entry"
        onConfirm={removeEntry}
      />
    </div>
  );
}
