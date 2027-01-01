"use client";

import { HandCoins, PiggyBank, Plus, ShoppingBag, UserCheck, Users, type LucideIcon } from "lucide-react";
import { Popover } from "@base-ui/react/popover";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { CascadingSelect } from "@/components/shared/cascading-select";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { flattenGroups, groupBanks, groupCategories } from "../cascade";
import { categoriesFor, keywordsFor, rememberedFor, switchBanks, visibleBanks } from "../availability";
import { withCategory, withCategoryAction, withKind, withReason, type FormState } from "../entry-state";
import { nextSwitch } from "../switching";
import { SuggestionPopup } from "@/components/shared/suggestion-popup";
import { OthersInput } from "@/components/shared/others-input";
import { isOthersName } from "@/lib/others";
import type { QuickPayOptions, RecentCredit } from "../types";
import { MAX_REASON_LENGTH, type EntryType, type QuickPayErrors } from "../validation";
import { CreditsPanel } from "./credits-panel";
import { RecentChips } from "./recent-chips";
import { CycleButton } from "./cycle-button";
import { InlineAdd, type AddResult } from "./inline-add";
import { PersonChips } from "./person-chips";
import { SplitControl } from "./split-control";
import { ReasonCategoryDialog } from "./reason-category-dialog";
import { SelfTransferItem } from "./transfer-dialog";
import { SelfTransferButton, TypeToggle } from "./type-toggle";

const SETTINGS = {
  banks: "/quick-pay/settings?tab=banks",
};

/** A link at the bottom of a dropdown that opens the right settings section in a new tab (so nothing typed is lost). */
function AddLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 rounded-md px-2.5 py-1.5 text-sm font-medium hover:bg-accent hover:text-accent-foreground">
      <Plus className="size-3.5" aria-hidden />
      {children}
    </a>
  );
}

const labelClass = "text-xs font-semibold text-muted-foreground max-sm:text-[11px]";
/** The box height used by every field here, so the boxes of a line are level with each other and with the buttons beside them. */
const boxClass = "h-9";

/** What an option icon opens. */
type Choice = "SAVE" | "DEBT" | "SPLIT" | "CREDITED" | "SHOPPING";

/**
 * One option under Amount, as an icon alone (its name is in the tooltip and for screen readers). Pressing it puts the option on
 * and opens its pop-up; it is lit while on, and pressing it again opens the pop-up, where Remove takes it off.
 */
function OptionIcon({ on, disabled = false, label, detail, icon: Icon, onAdd, onOpen }: { on: boolean; disabled?: boolean; label: string; detail: string; icon: LucideIcon; onAdd: () => void; onOpen: () => void }) {
  const name = on ? `${label}: ${detail}` : label;
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-haspopup="dialog"
      aria-label={name}
      title={name}
      disabled={disabled}
      onClick={on ? onOpen : onAdd}
      className={cn(
        "flex h-10 min-w-0 flex-1 items-center justify-center rounded-lg border transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-40 sm:h-9",
        on ? "border-primary bg-primary text-primary-foreground" : "border-input bg-background text-muted-foreground hover:bg-muted hover:text-foreground",
      )}
    >
      <Icon className="size-5" aria-hidden />
    </button>
  );
}

/**
 * The fields of an entry, laid out compactly so they fit a phone with little scrolling:
 *   the date (from the page, via `top`)
 *   Through, its switch icon and the banks used last
 *   Amount with − Debit, + Credit, ⇄ Self Transfer
 *   Save to, Debt to (Credited By for a Credit), Split, Shopping Portals: one line of icons, each opening a pop-up
 *   Reason (with its Category tick) · Category, then the category switch and the categories used last
 * Credit History is no longer a tick box: double-click the Debit (−) button, or press and hold it on a phone.
 * Used by Quick Entry and by the edit pop-up.
 */
export function EntryFields({
  form,
  setForm,
  errors,
  clearError,
  options,
  idPrefix,
  credits,
  loadingCredits,
  onToggleCredits,
  onAddCategory,
  onAddPerson,
  onSelfTransfer,
  onAssignReason,
  top,
  lock,
}: {
  form: FormState;
  setForm: (update: (f: FormState) => FormState) => void;
  errors: QuickPayErrors;
  clearError: (key: keyof QuickPayErrors) => void;
  options: QuickPayOptions;
  idPrefix: string;
  credits: RecentCredit[] | null;
  loadingCredits: boolean;
  onToggleCredits: (on: boolean) => void;
  /** Adds a category right here (no trip to Settings). Resolves with the new id. */
  onAddCategory: (name: string, type: EntryType) => Promise<AddResult>;
  /** Adds a person right here. Resolves with the new id. */
  onAddPerson: (name: string) => Promise<AddResult>;
  /** When given, the Through list ends with a Self Transfer item and a Self Transfer button sits beside Debit and Credit. */
  onSelfTransfer?: () => void;
  /** When given, a small checkbox in the Reason box opens a pop-up that puts the reason under a category. */
  onAssignReason?: (reason: string, type: EntryType, input: { categoryId: string | null; newCategory?: string }) => Promise<{ ok: true; categoryId: string } | { ok: false; error: string }>;
  /** What goes above the fields, normally the date. */
  top?: ReactNode;
  /** Fields that cannot be changed (the amount, the kind and the bank of a bank statement row being linked). */
  lock?: { amount?: boolean; type?: boolean; bank?: boolean };
}) {
  const labels = options.settings.fields.labels;
  // Banks switched off in Settings are not offered (the one already on the entry still is).
  const banks = useMemo(() => visibleBanks(options, [form.accountId]), [options, form.accountId]);
  const bankGroups = useMemo(() => groupBanks(banks), [banks]);
  // Beside the box there is little room: only the account's own name ("Canara"), the whole name on hover and for screen readers.
  const bankChips = useMemo(() => banks.map((b) => ({ value: b.id, label: b.name, title: b.label })), [banks]);
  // The Quick Switch (⇄) has its own list and order (Settings > Through > Payment methods).
  const quickSwitch = useMemo(() => switchBanks(options), [options]);
  const switches = options.settings.switch;
  // A Debit and a Credit share one list of categories.
  const categoryList = categoriesFor(options, form.type);
  const categoryGroups = useMemo(() => groupCategories(categoryList), [categoryList]);
  // A category or bank named Others asks what it was.
  const categoryIsOthers = isOthersName(categoryList.find((c) => c.id === form.categoryId)?.name);
  const chosenBank = options.banks.find((b) => b.id === form.accountId);
  const bankIsOthers = Boolean(chosenBank && (isOthersName(chosenBank.name) || isOthersName(chosenBank.mainName)));
  const showCredits = form.type === "DEBIT" && form.creditsAdded;
  const isDebit = form.type === "DEBIT";
  const [reasonFocus, setReasonFocus] = useState(false);
  const reasonBox = useRef<HTMLDivElement>(null);
  const [reasonDialog, setReasonDialog] = useState(false);
  // The pop-up that is open: what an option asks for.
  // It keeps its contents while it fades away, so it never flashes empty.
  const [choice, setShownChoice] = useState<Choice | null>(null);
  const [choiceOpen, setChoiceOpen] = useState(false);
  const setChoice = (next: Choice | null) => {
    if (next) setShownChoice(next);
    setChoiceOpen(next !== null);
  };
  const [creditsOpen, setCreditsOpen] = useState(false);
  // Credited By is ticked when a person (or what "Others" was) is on the entry, or while it is being chosen.
  const [creditedTick, setCreditedTick] = useState(false);
  const creditedOpen = !isDebit && (creditedTick || form.creditedById !== null || !!form.others?.creditedBy);
  const hasGoals = (options.savingsGoals?.length ?? 0) > 0;
  const debitRef = useRef<HTMLButtonElement>(null);
  // A mistake in the people or their shares is shown where it can be fixed.
  const splitProblem = errors.split || errors.splitValue;
  const [shownProblem, setShownProblem] = useState(false);
  if (Boolean(splitProblem) !== shownProblem) {
    setShownProblem(Boolean(splitProblem));
    if (splitProblem && form.splitKind) setChoice(form.splitKind);
  }
  // Reasons used often, narrowed by what is typed. A reason that is already typed in full is not offered again.
  const suggestions = useMemo(() => {
    const typed = form.reason.trim().toLowerCase();
    return options.frequentReasons.filter((r) => r.toLowerCase() !== typed && (typed === "" || r.toLowerCase().includes(typed))).slice(0, 6);
  }, [options.frequentReasons, form.reason]);
  const remembered = useMemo(() => {
    const ids = rememberedFor(options, form.reason, form.type);
    return ids.length > 1 ? ids.slice(0, 6) : [];
  }, [options, form.reason, form.type]);
  const id = (name: string) => `${idPrefix}-${name}`;

  /** Changes an option; putting it on opens its pop-up, taking it off closes it. */
  const tick = (which: Choice, on: boolean, change: (f: FormState) => FormState) => {
    setForm(change);
    if (which === "DEBT" || which === "SPLIT") {
      clearError("split");
      clearError("splitValue");
    }
    setChoice(on ? which : null);
  };
  const setKind = (kind: "SPLIT" | "DEBT", on: boolean) => tick(kind, on, (f) => withKind(f, on ? kind : null, options.settings, options.settings.split.defaultPartyId));
  /** Puts an option on (and opens its pop-up), or takes it off. */
  const toggle = (which: Choice, on: boolean) => {
    if (which === "DEBT" || which === "SPLIT") return setKind(which, on);
    if (which === "SAVE") return tick(which, on, (f) => ({ ...f, saveToGoalId: on ? (f.saveToGoalId ?? options.savingsGoals![0]!.id) : null }));
    if (which === "SHOPPING") return tick(which, on, (f) => ({ ...f, shoppingPlatformId: on ? (f.shoppingPlatformId ?? options.shoppingPlatforms[0]!.id) : null }));
    setCreditedTick(on);
    tick(which, on, (f) => (on ? f : { ...f, creditedById: null, others: { ...f.others, creditedBy: "" } }));
  };
  /** Closing a pop-up keeps what was chosen; a Split, Debt or Credited By with nobody chosen is taken off again. */
  const closeChoice = () => {
    if (form.splitKind !== null && choice === form.splitKind && form.shares.length === 0) setKind(form.splitKind, false);
    if (choice === "CREDITED" && !form.creditedById && !form.others?.creditedBy?.trim()) setCreditedTick(false);
    setChoice(null);
  };
  const personName = (personId: string) => options.persons.find((p) => p.id === personId)?.name ?? "Person";
  const goalName = options.savingsGoals?.find((g) => g.id === form.saveToGoalId)?.name ?? "";
  const sharedWith = form.shares.map((x) => personName(x.partyId)).join(", ") || "Choose people";
  const portalName = options.shoppingPlatforms.find((p) => p.id === form.shoppingPlatformId)?.name ?? "";
  const choiceTitle = choice === null ? "" : { SAVE: "Save to", DEBT: "Debt to", SPLIT: labels.split, CREDITED: "Credited By", SHOPPING: "Shopping Portals" }[choice];

  /** Double-click (or hold) on Debit: the recent credits to attach. Works from Credit too, by switching to Debit first. */
  const openHistory = () => {
    if (!isDebit) setForm((f) => ({ ...f, type: "DEBIT" }));
    setForm((f) => ({ ...f, creditManual: true }));
    if (!form.creditsAdded || !isDebit) onToggleCredits(true);
    setCreditsOpen(true);
  };
  const closeHistory = () => {
    setCreditsOpen(false);
    // Closing without choosing a credit means none is attached.
    if (form.creditsAdded && form.creditIds.length === 0) onToggleCredits(false);
  };

  return (
    <div className="space-y-2.5 max-sm:space-y-1.5">
      {top}

      {/* Through with its switch, and the banks used last beside it */}
      <div id={id("field-bank")} inert={lock?.bank} className={cn("scroll-mt-24 space-y-1 max-sm:space-y-0.5", lock?.bank && "opacity-60")}>
        <label htmlFor={id("bank")} className={labelClass}>
          {labels.bank}
        </label>
        <div className="flex items-center gap-1.5">
          <CascadingSelect
            id={id("bank")}
            triggerClassName={boxClass}
            ariaLabel={labels.bank}
            groups={bankGroups}
            value={form.accountId}
            onChange={(v) => {
              setForm((f) => ({ ...f, accountId: v }));
              clearError("bank");
            }}
            placeholder="Choose a bank"
            searchPlaceholder="Search banks…"
            emptyText="No bank found. Use Add Details to create one."
            invalid={!!errors.bank}
            footer={
              <>
                {onSelfTransfer ? <SelfTransferItem onOpen={onSelfTransfer} /> : null}
                <AddLink href={SETTINGS.banks}>Add Details</AddLink>
              </>
            }
            className="min-w-0 flex-1"
          />
          {switches.bank.enabled ? (
            <CycleButton
              label="Switch to the next bank"
              disabled={quickSwitch.length < 2}
              onClick={() => {
                setForm((f) => ({ ...f, accountId: nextSwitch(switches.bank, quickSwitch.map((b) => b.id), f.accountId) }));
                clearError("bank");
              }}
            />
          ) : null}
          <RecentChips
            field="bank"
            bare
            className="w-[36%] shrink-0 gap-1"
            options={bankChips}
            selected={form.accountId}
            onPick={(v) => {
              setForm((f) => ({ ...f, accountId: v }));
              clearError("bank");
            }}
          />
        </div>
        {bankIsOthers ? <OthersInput label={labels.bank} value={form.others?.bank ?? ""} onChange={(v) => setForm((f) => ({ ...f, others: { ...f.others, bank: v } }))} /> : null}
      </div>
      {errors.bank ? (
        <p role="alert" className="-mt-2 text-xs text-destructive">
          {errors.bank}
        </p>
      ) : null}

      {/* Amount with Debit (−), Credit (+) and Self Transfer beside it; what else the entry is for is an icon each */}
      <div className="grid items-start gap-2 sm:grid-cols-2 sm:gap-3">
        <div id={id("field-amount")} className="min-w-0 scroll-mt-24 space-y-1 max-sm:space-y-0.5">
          <label htmlFor={id("amount")} className={labelClass}>
            {labels.amount}
          </label>
          <div className="flex items-center gap-1.5" role="group" aria-label="Amount, Debit or Credit, Self Transfer">
          <div
            className="flex min-w-0 flex-1 overflow-hidden rounded-lg border border-primary/40 bg-background focus-within:ring-3 focus-within:ring-primary/25 aria-[invalid=true]:border-destructive"
            aria-invalid={!!errors.amount}
          >
            <span aria-hidden className="flex w-8 items-center justify-center bg-muted text-sm text-primary">
              ₹
            </span>
            <Input
              id={id("amount")}
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              value={form.amount}
              readOnly={lock?.amount}
              aria-invalid={!!errors.amount}
              aria-describedby={errors.amount ? id("error-amount") : undefined}
              onChange={(e) => {
                const value = e.target.value;
                setForm((f) => ({ ...f, amount: value }));
                clearError("amount");
              }}
              className="h-9 min-w-0 rounded-none border-0 bg-transparent px-2 text-base font-semibold tabular-nums shadow-none focus-visible:ring-0"
            />
          </div>
            <div inert={lock?.type} className={lock?.type ? "opacity-60" : undefined}>
            <TypeToggle
              value={form.type}
              debitRef={debitRef}
              historyOn={isDebit && form.creditIds.length > 0}
              onDebitHistory={openHistory}
              onChange={(t) =>
                setForm((f) => ({
                  ...f,
                  type: t,
                  // A Credit has no Debt, no Credit History and no shopping portal.
                  ...(t === "CREDIT" ? { creditsAdded: false, creditIds: [], shoppingPlatformId: null, ...(f.splitKind === "DEBT" ? { splitKind: null, shares: [] } : {}) } : {}),
                }))
              }
            />
            </div>
            {onSelfTransfer ? <SelfTransferButton onClick={onSelfTransfer} /> : null}
          </div>
          {errors.amount ? (
            <p id={id("error-amount")} role="alert" className="text-xs text-destructive">
              {errors.amount}
            </p>
          ) : null}
        </div>
        <div role="group" aria-label="More options" className="flex gap-1.5 sm:mt-6">
          {hasGoals ? <OptionIcon label="Save to" icon={PiggyBank} detail={goalName} on={!!form.saveToGoalId} onOpen={() => setChoice("SAVE")} onAdd={() => toggle("SAVE", true)} /> : null}
          {isDebit ? (
            <OptionIcon label="Debt to" icon={HandCoins} detail={sharedWith} on={form.splitKind === "DEBT"} disabled={form.splitKind === "SPLIT"} onOpen={() => setChoice("DEBT")} onAdd={() => toggle("DEBT", true)} />
          ) : (
            <OptionIcon label="Credited By" icon={UserCheck} detail={form.creditedById ? personName(form.creditedById) : form.others?.creditedBy || "Others"} on={creditedOpen} onOpen={() => setChoice("CREDITED")} onAdd={() => toggle("CREDITED", true)} />
          )}
          <OptionIcon label={labels.split} icon={Users} detail={sharedWith} on={form.splitKind === "SPLIT"} disabled={form.splitKind === "DEBT"} onOpen={() => setChoice("SPLIT")} onAdd={() => toggle("SPLIT", true)} />
          {isDebit && options.shoppingPlatforms.length > 0 ? <OptionIcon label="Shopping Portals" icon={ShoppingBag} detail={portalName} on={form.shoppingPlatformId !== null} onOpen={() => setChoice("SHOPPING")} onAdd={() => toggle("SHOPPING", true)} /> : null}
        </div>
      </div>

      {/* The pop-up of the icon just pressed: its people, saving or portal */}
      <Dialog open={choiceOpen} onOpenChange={(open) => !open && closeChoice()}>
        <DialogContent className="sm:max-w-md [&>*]:min-w-0">
          <DialogHeader>
            <DialogTitle>{choiceTitle}</DialogTitle>
            {choice === "SAVE" ? <DialogDescription>{isDebit ? "This debit counts as spent for this saving on My Savings, so its goal moves forward (and no other)." : "This credit is added to this saving on My Savings (and no other)."}</DialogDescription> : null}
            {choice === "SHOPPING" ? <DialogDescription>Saving the entry adds this purchase to Shopping Records as Pending. Add the image, recipients and items there.</DialogDescription> : null}
          </DialogHeader>
          {choice === "CREDITED" ? (
            <div className="space-y-2">
              <PersonChips
                ariaLabel="Credited by"
                single
                noneLabel="Others"
                people={options.persons}
                selected={form.creditedById ? [form.creditedById] : []}
                onChange={(ids) => setForm((f) => ({ ...f, creditedById: ids[0] ?? null }))}
                onAddPerson={onAddPerson}
              />
              {!form.creditedById ? <OthersInput label="Credited by" placeholder="Others – who? e.g. Local Vegetable Shop" value={form.others?.creditedBy ?? ""} onChange={(v) => setForm((f) => ({ ...f, others: { ...f.others, creditedBy: v } }))} /> : null}
            </div>
          ) : null}
          {choice === "SAVE" && form.saveToGoalId && hasGoals ? <PersonChips ariaLabel="Save to savings" single people={options.savingsGoals!} selected={[form.saveToGoalId]} onChange={(ids) => setForm((f) => ({ ...f, saveToGoalId: ids[0] ?? f.saveToGoalId }))} /> : null}
          {(choice === "DEBT" || choice === "SPLIT") && form.splitKind ? <SplitControl chips form={form} setForm={setForm} options={options} errors={errors} clearError={clearError} idPrefix={idPrefix} onAddPerson={onAddPerson} /> : null}
          {choice === "SHOPPING" && form.shoppingPlatformId !== null ? (
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <PersonChips
                  ariaLabel="Shopping platform"
                  single
                  people={options.shoppingPlatforms}
                  selected={[form.shoppingPlatformId]}
                  // One portal stays chosen while this is ticked: tapping the chosen one again changes nothing.
                  onChange={(ids) => setForm((f) => ({ ...f, shoppingPlatformId: ids[0] ?? f.shoppingPlatformId }))}
                />
              </div>
              {switches.shopping.enabled ? (
                <CycleButton
                  label="Switch to the next shopping platform"
                  disabled={options.shoppingPlatforms.length < 2}
                  onClick={() => setForm((f) => ({ ...f, shoppingPlatformId: nextSwitch(switches.shopping, options.shoppingPlatforms.map((p) => p.id), f.shoppingPlatformId) }))}
                />
              ) : null}
            </div>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => choice && toggle(choice, false)}>
              Remove
            </Button>
            <Button type="button" onClick={closeChoice}>
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reason (its Category tick beside the name) and Category on one line; the category switch and the ones used last below */}
      <div className="grid grid-cols-2 gap-2">
        <div className="min-w-0 space-y-1 max-sm:space-y-0.5">
          <div className="flex h-5 items-center gap-1.5">
            <label htmlFor={id("reason")} className={labelClass}>
              {labels.reason}
            </label>
            {onAssignReason && (reasonDialog || form.reason.trim() !== "") ? (
              <span title="Choose which category this reason belongs to" className="flex">
                <Checkbox checked={reasonDialog} onCheckedChange={(next) => setReasonDialog(next === true)} aria-label="Put this reason under a category" />
              </span>
            ) : null}
          </div>
          <div ref={reasonBox}>
            <Input
              id={id("reason")}
              autoComplete="off"
              placeholder="What was it for?"
              maxLength={MAX_REASON_LENGTH}
              value={form.reason}
              onFocus={() => setReasonFocus(true)}
              onBlur={() => setReasonFocus(false)}
              onChange={(e) => {
                const value = e.target.value;
                setReasonFocus(true);
                setForm((f) => withCategoryAction(withReason(f, value, keywordsFor(options, f.type), rememberedFor(options, value, f.type)), options, f.categoryId));
              }}
              className={cn(boxClass, "text-base sm:text-sm")}
            />
            <SuggestionPopup open={reasonFocus && suggestions.length > 0} onClose={() => setReasonFocus(false)} anchor={reasonBox}>
              <ul role="listbox" aria-label="Reasons you use often" className="p-1">
                {suggestions.map((r) => (
                  <li key={r} role="option" aria-selected={false}>
                    <button
                      type="button"
                      onClick={() => {
                        setForm((f) => withCategoryAction(withReason(f, r, keywordsFor(options, f.type), rememberedFor(options, r, f.type)), options, f.categoryId));
                        setReasonFocus(false);
                      }}
                      className="flex min-h-10 w-full items-center rounded-md px-2.5 py-1.5 text-left text-base hover:bg-accent hover:text-accent-foreground sm:min-h-8 sm:text-sm"
                    >
                      {r}
                    </button>
                  </li>
                ))}
              </ul>
            </SuggestionPopup>
          </div>
        </div>
        <div className="min-w-0 space-y-1 max-sm:space-y-0.5">
          <label htmlFor={id("category")} className={cn(labelClass, "flex h-5 items-center")}>
            {labels.category}
            {form.categoryAuto ? <span className="ml-1 font-normal text-primary">· auto</span> : null}
          </label>
          <div className="flex items-center gap-1.5">
            <div className="min-w-0 flex-1">
              <CascadingSelect
                id={id("category")}
                triggerClassName={boxClass}
                ariaLabel={labels.category}
                groups={categoryGroups}
                value={form.categoryId}
                onChange={(v) => setForm((f) => withCategoryAction(withCategory(f, v), options, f.categoryId))}
                placeholder="Optional"
                searchPlaceholder="Search categories…"
                emptyText="No category found. Add one below."
                clearable
                footer={
                  <InlineAdd
                    label="New category"
                    placeholder="Add a category…"
                    onAdd={async (name) => {
                      const result = await onAddCategory(name, form.type);
                      if (result.ok) setForm((f) => withCategoryAction(withCategory(f, result.id), options, f.categoryId));
                      return result;
                    }}
                  />
                }
              />
            </div>
          </div>
          {categoryIsOthers ? <OthersInput label={labels.category} value={form.others?.category ?? ""} onChange={(v) => setForm((f) => ({ ...f, others: { ...f.others, category: v } }))} /> : null}
        </div>
        {remembered.length > 0 ? (
          <div role="group" aria-label="Categories this reason has had" className="col-span-2 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-muted-foreground">Used before</span>
            {remembered.map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={form.categoryId === c}
                onClick={() => setForm((f) => withCategoryAction(withCategory(f, c), options, f.categoryId))}
                className={cn("max-w-44 truncate rounded-full border px-2.5 py-1 text-xs outline-none focus-visible:ring-3 focus-visible:ring-ring/50", form.categoryId === c ? "border-primary bg-primary/10 font-medium" : "bg-card text-muted-foreground hover:bg-muted hover:text-foreground")}
              >
                {categoryList.find((x) => x.id === c)?.label}
              </button>
            ))}
          </div>
        ) : null}
        <div className="col-span-2 flex items-center gap-2">
          {switches.category.enabled ? (
            <CycleButton
              label="Switch to the next category"
              disabled={categoryList.filter((c) => !c.isSub).length < 2}
              onClick={() => setForm((f) => withCategoryAction(withCategory(f, nextSwitch(switches.category, categoryList.filter((c) => !c.isSub).map((c) => c.id), f.categoryId)), options, f.categoryId))}
            />
          ) : null}
          <RecentChips field="category" bare options={flattenGroups(categoryGroups)} selected={form.categoryId} onPick={(v) => setForm((f) => withCategoryAction(withCategory(f, v), options, f.categoryId))} />
        </div>
      </div>

      {/* Credit History: opens beside the Debit button (double-click, or press and hold) */}
      <Popover.Root open={creditsOpen && showCredits} onOpenChange={(open) => !open && closeHistory()}>
        <Popover.Portal>
          <Popover.Positioner anchor={() => debitRef.current} side="bottom" align="start" sideOffset={6} collisionPadding={8} className="isolate z-[70]">
            <Popover.Popup data-popup="" className="w-[min(26rem,calc(100vw-1rem))] rounded-xl border bg-popover p-3 text-popover-foreground shadow-xl outline-none">
              <CreditsPanel
                credits={credits}
                loading={loadingCredits}
                selected={form.creditIds}
                onChoose={(creditId, on) => setForm((f) => ({ ...f, creditManual: true, creditIds: on ? [creditId] : [] }))}
                canCycle={switches.credit.enabled}
                onCycle={() =>
                  setForm((f) => {
                    const next = nextSwitch(switches.credit, (credits ?? []).filter((c) => c.type === "CREDIT").map((c) => c.id), f.creditIds[0] ?? null);
                    return next ? { ...f, creditManual: true, creditIds: [next] } : f;
                  })
                }
                source={options.settings.credits.source}
                debitAmount={form.amount}
                onTurnOff={() => {
                  setForm((f) => ({ ...f, creditManual: true, creditIds: [] }));
                  onToggleCredits(false);
                  setCreditsOpen(false);
                }}
              />
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>

      {onAssignReason ? (
        <ReasonCategoryDialog
          open={reasonDialog}
          onOpenChange={setReasonDialog}
          reason={form.reason.trim()}
          categories={categoryList}
          currentId={form.categoryId}
          onAssign={async (input) => {
            const done = await onAssignReason(form.reason.trim(), form.type, input);
            if (!done.ok) return done.error;
            setForm((f) => withCategoryAction(withCategory(f, done.categoryId), options, f.categoryId));
            return null;
          }}
        />
      ) : null}
    </div>
  );
}
