"use client";

import { ArrowRight, Check, Loader2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CascadingSelect } from "@/components/shared/cascading-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DatePicker, TimePicker } from "@/components/shared/date-picker";
import type { QuickAddActions, QuickPayActions } from "../actions";
import { visibleBanks } from "../availability";
import { groupBanks } from "../cascade";
import { istDateOf, istTimeOf } from "../datetime";
import { defaultCreditSelection, fromEntry, toQuickPayInput, type FormState } from "../entry-state";
import type { EntryDetails, QuickPayOptions, RecentCredit } from "../types";
import { MAX_REASON_LENGTH, validateQuickPayInput, validateTransfer, type QuickPayErrors, type TransferErrors } from "../validation";
import { EntryFields } from "./entry-fields";
import { SelfTransferButton, TypeToggle } from "./type-toggle";
import { useQuickAdd } from "./use-quick-add";

/** `saveTransfer` adds the Self Transfer choice beside Debit and Credit. */
export type EditActions = Pick<QuickPayActions, "saveEntry" | "getEntry" | "getRecentCredits" | "getOptions" | "saveTransfer"> & QuickAddActions;

/** The Self Transfer side of the pop-up: from which bank, to which bank, the amount and a reason. */
interface TransferState {
  fromId: string | null;
  toId: string | null;
  amount: string;
  reason: string;
}

const labelClass = "text-xs font-semibold text-muted-foreground";

/** Edit a saved transaction in a pop-up on the same page: every field, including its date and time. */
export function EditEntryDialog({
  entryId,
  options,
  actions,
  onClose,
  onSaved,
}: {
  /** The entry to edit, or null when the pop-up is closed. */
  entryId: string | null;
  options: QuickPayOptions;
  actions: EditActions;
  onClose: () => void;
  onSaved: () => void;
}) {
  return (
    <Dialog open={entryId !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        {/* Mounted only while open, so it always loads the entry fresh. */}
        {entryId ? <EditBody key={entryId} entryId={entryId} options={options} actions={actions} onClose={onClose} onSaved={onSaved} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function EditBody({ entryId, options: initialOptions, actions, onClose, onSaved }: { entryId: string; options: QuickPayOptions; actions: EditActions; onClose: () => void; onSaved: () => void }) {
  // A copy, so a category or person added from inside this pop-up shows up in its lists straight away.
  const [options, setOptions] = useState(initialOptions);
  const adders = useQuickAdd(actions, setOptions);
  const [entry, setEntry] = useState<EntryDetails | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [form, setFormState] = useState<FormState | null>(null);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [errors, setErrors] = useState<QuickPayErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [credits, setCredits] = useState<RecentCredit[] | null>(null);
  // Self Transfer: on when the entry is one, or once you press the Self Transfer button.
  const canTransfer = !!actions.saveTransfer;
  const [transferOn, setTransferOn] = useState(false);
  const [transfer, setTransfer] = useState<TransferState>({ fromId: null, toId: null, amount: "", reason: "" });
  const [transferErrors, setTransferErrors] = useState<TransferErrors>({});

  useEffect(() => {
    let cancelled = false;
    void actions.getEntry({ id: entryId, transfers: canTransfer }).then((result) => {
      if (cancelled) return;
      if (!result.ok) return setLoadError(result.error);
      setEntry(result.entry);
      setFormState(fromEntry(result.entry, options.settings));
      if (result.entry.transfer) {
        setTransferOn(true);
        setTransfer({ ...result.entry.transfer, amount: (result.entry.amountPaise / 100).toFixed(2), reason: result.entry.reason });
      }
      const when = new Date(result.entry.occurredAt);
      setDate(istDateOf(when));
      setTime(istTimeOf(when));
    });
    return () => {
      cancelled = true;
    };
  }, [actions, entryId, options.settings, canTransfer]);

  const showCredits = !!form && form.type === "DEBIT" && form.creditsAdded;
  const loadingCredits = showCredits && credits === null;
  useEffect(() => {
    if (!showCredits || credits !== null) return;
    let cancelled = false;
    void actions.getRecentCredits().then((result) => {
      if (cancelled) return;
      setCredits(result.ok ? result.credits : []);
      if (result.ok) setFormState((f) => (f && f.creditIds.length === 0 ? { ...f, creditIds: defaultCreditSelection(result.credits, options.settings.credits) } : f));
    });
    return () => {
      cancelled = true;
    };
  }, [showCredits, credits, actions, options.settings.credits]);

  const setForm = useCallback((update: (f: FormState) => FormState) => setFormState((f) => (f ? update(f) : f)), []);
  const clearError = useCallback((key: keyof QuickPayErrors) => setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e)), []);

  // Banks switched off in Settings are not offered, but the ones this transfer already uses stay in the list.
  const banks = useMemo(() => visibleBanks(options, [transfer.fromId, transfer.toId, form?.accountId ?? null]), [options, transfer.fromId, transfer.toId, form?.accountId]);
  const bankGroups = useMemo(() => groupBanks(banks), [banks]);

  /** Switch to Self Transfer: the amount and reason carry over, and the bank becomes the From bank (Debit) or To bank (Credit). */
  function startTransfer() {
    if (!form || transferOn) return;
    setTransfer((t) => ({
      fromId: form.type === "DEBIT" ? (form.accountId ?? t.fromId) : t.fromId === form.accountId ? null : t.fromId,
      toId: form.type === "CREDIT" ? (form.accountId ?? t.toId) : t.toId === form.accountId ? null : t.toId,
      amount: form.amount,
      reason: form.reason,
    }));
    setTransferErrors({});
    setFormError(null);
    setTransferOn(true);
  }

  /** Back to a Debit or Credit: the amount and reason carry over, and the bank is the From bank (Debit) or To bank (Credit). */
  function startEntry(type: "DEBIT" | "CREDIT") {
    if (!form) return;
    if (!transferOn) return setForm((f) => ({ ...f, type }));
    const bank = type === "DEBIT" ? transfer.fromId : transfer.toId;
    setForm((f) => ({
      ...f,
      type,
      amount: transfer.amount,
      reason: transfer.reason,
      accountId: bank ?? f.accountId,
      // As on the Credit button: a Credit has no Debt, no Credit History and no shopping portal.
      ...(type === "CREDIT" ? { creditsAdded: false, creditIds: [], shoppingPlatformId: null, ...(f.splitKind === "DEBT" ? { splitKind: null, shares: [] } : {}) } : {}),
    }));
    setErrors({});
    setFormError(null);
    setTransferOn(false);
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!form || !entry || saving) return;
    setFormError(null);
    if (transferOn) return saveAsTransfer();
    const input = toQuickPayInput(form);
    const checked = validateQuickPayInput(input);
    if (!checked.ok) return setErrors(checked.errors);
    setErrors({});

    setSaving(true);
    let result: Awaited<ReturnType<EditActions["saveEntry"]>>;
    try {
      result = await actions.saveEntry({ requestId: crypto.randomUUID(), entryId: entry.id, ...input, date, time });
    } catch {
      result = { ok: false, error: "Could not reach the server. Nothing was saved. Check your connection and try again." };
    }
    setSaving(false);
    if (!result.ok) {
      setErrors((result.fieldErrors ?? {}) as QuickPayErrors);
      setFormError(result.error);
      return;
    }
    onSaved();
    onClose();
  }

  async function saveAsTransfer() {
    if (!entry || !actions.saveTransfer) return;
    const checked = validateTransfer(transfer);
    if (!checked.ok) return setTransferErrors(checked.errors);
    setTransferErrors({});

    setSaving(true);
    let result: Awaited<ReturnType<NonNullable<EditActions["saveTransfer"]>>>;
    try {
      result = await actions.saveTransfer({ requestId: crypto.randomUUID(), entryId: entry.id, ...transfer, date, time });
    } catch {
      result = { ok: false, error: "Could not reach the server. Nothing was saved. Check your connection and try again." };
    }
    setSaving(false);
    if (!result.ok) {
      setTransferErrors((result.fieldErrors ?? {}) as TransferErrors);
      setFormError(result.error);
      return;
    }
    onSaved();
    onClose();
  }

  const transferBank = (which: "from" | "to") => {
    const value = which === "from" ? transfer.fromId : transfer.toId;
    const error = transferErrors[which];
    const label = which === "from" ? "From bank" : "To bank";
    return (
      <div className="min-w-0 flex-1 space-y-1">
        <label htmlFor={`edit-tr-${which}`} className={labelClass}>
          {label}
        </label>
        <CascadingSelect
          id={`edit-tr-${which}`}
          ariaLabel={label}
          groups={bankGroups}
          value={value}
          onChange={(v) => {
            setTransfer((t) => ({ ...t, [which === "from" ? "fromId" : "toId"]: v }));
            setTransferErrors((e) => ({ ...e, [which]: undefined }));
          }}
          placeholder="Choose a bank"
          searchPlaceholder="Search banks…"
          emptyText="No bank found."
          invalid={!!error}
          className="w-full min-w-0"
        />
        {error ? (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        ) : null}
      </div>
    );
  };

  return (
    <form onSubmit={save} noValidate className="space-y-4">
      <DialogHeader>
        <DialogTitle>Edit transaction</DialogTitle>
        <DialogDescription>Change anything and press Save. The totals and bank balances update straight away.</DialogDescription>
      </DialogHeader>

      {loadError ? (
        <p role="alert" className="text-sm text-destructive">
          {loadError}
        </p>
      ) : !form || !entry ? (
        <p className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Loading…
        </p>
      ) : (
        <>
          {transferOn ? (
            <div className="space-y-3">
              {/* Debit −, Credit + and Self Transfer, with Self Transfer chosen */}
              <div className="flex items-center gap-2" role="group" aria-label="Debit, Credit or Self Transfer">
                <TypeToggle value={null} onChange={startEntry} />
                <SelfTransferButton active onClick={() => undefined} />
              </div>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                {transferBank("from")}
                <ArrowRight className="mt-8 hidden size-4 shrink-0 text-muted-foreground sm:block" aria-hidden />
                {transferBank("to")}
              </div>
              <div className="grid gap-3 sm:grid-cols-[12rem_minmax(0,1fr)]">
                <div className="space-y-1">
                  <label htmlFor="edit-tr-amount" className={labelClass}>
                    Amount
                  </label>
                  <div className="flex overflow-hidden rounded-xl border border-amber-300 dark:border-amber-500/50 bg-amber-50/60 dark:bg-amber-500/15 focus-within:ring-3 focus-within:ring-amber-300/40 aria-[invalid=true]:border-destructive" aria-invalid={!!transferErrors.amount}>
                    <span aria-hidden className="flex w-9 items-center justify-center bg-amber-100/60 dark:bg-amber-500/15 text-base">
                      ₹
                    </span>
                    <Input
                      id="edit-tr-amount"
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder="0.00"
                      value={transfer.amount}
                      onChange={(e) => {
                        const amount = e.target.value;
                        setTransfer((t) => ({ ...t, amount }));
                        setTransferErrors((x) => ({ ...x, amount: undefined }));
                      }}
                      className="h-10 min-w-0 rounded-none border-0 bg-transparent px-2 text-lg font-semibold tabular-nums shadow-none focus-visible:ring-0"
                    />
                  </div>
                  {transferErrors.amount ? (
                    <p role="alert" className="text-xs text-destructive">
                      {transferErrors.amount}
                    </p>
                  ) : null}
                </div>
                <div className="space-y-1">
                  <label htmlFor="edit-tr-reason" className={labelClass}>
                    Reason
                  </label>
                  <Input
                    id="edit-tr-reason"
                    autoComplete="off"
                    placeholder="What was it for?"
                    maxLength={MAX_REASON_LENGTH}
                    value={transfer.reason}
                    onChange={(e) => {
                      const reason = e.target.value;
                      setTransfer((t) => ({ ...t, reason }));
                    }}
                    className="h-10 text-base sm:text-sm"
                  />
                </div>
              </div>
              <p className="text-xs text-muted-foreground">A self transfer is neither a debit nor a credit: it has no category, split or credits, and both banks&apos; balances change.</p>
            </div>
          ) : (
          <EntryFields
            form={form}
            setForm={setForm}
            errors={errors}
            clearError={clearError}
            options={options}
            idPrefix="edit"
            credits={credits}
            loadingCredits={loadingCredits}
            onToggleCredits={(on) => {
              setFormState((f) => (f ? { ...f, creditsAdded: on, creditIds: on ? f.creditIds : [] } : f));
              if (!on) setCredits(null);
            }}
            onAddCategory={adders.addCategory}
            onAddPerson={adders.addPerson}
            onSelfTransfer={canTransfer ? startTransfer : undefined}
          />
          )}
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground">
                Date
              </label>
              <DatePicker ariaLabel="Date" value={date} max={istDateOf(new Date())} onChange={setDate} className="h-10" />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground">
                Time
              </label>
              <TimePicker ariaLabel="Time" value={time} onChange={setTime} className="h-10" />
            </div>
          </div>
          {formError ? (
            <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {formError}
            </p>
          ) : null}
        </>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving || !form}>
          {saving ? <Loader2 className="animate-spin" /> : <Check />}
          {saving ? "Saving…" : "Save"}
        </Button>
      </DialogFooter>
    </form>
  );
}
