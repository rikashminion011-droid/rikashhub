"use client";

import { SearchSelect } from "@/components/shared/search-select";
import { CalendarDays, ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { notifyDataChanged } from "@/features/quick-pay/components/period-context";
import { formatINR, parseAmountInput } from "@/lib/finance";
import { cn } from "@/lib/utils";
import type { FoodActions } from "../actions";
import { formatDateTime } from "../format";
import { MAX_NOTES_LENGTH, MEALS, MEAL_LABEL, NIL_NOTES, foodKey, mealForTime, priceNotes, validateFoodEntry, type Meal } from "../pricing";
import { Checkbox } from "@/components/ui/checkbox";
import type { FoodEntryRow, FoodPricing } from "../types";
import { PeriodDateRow } from "@/features/quick-pay/components/period-date-row";
import { CycleButton } from "@/features/quick-pay/components/cycle-button";
import { nextSwitch } from "@/features/quick-pay/switching";
import { BUILT_IN_PROFILE } from "@/features/food-profiles/components/profile-switcher";
import { isCovered, type FoodProfile } from "@/features/food-profiles/model";
import type { SwitchSettings } from "@/features/quick-pay/settings-model";
import type { QuickAddActions, QuickPayActions } from "@/features/quick-pay/actions";
import type { EntryPrefill } from "@/features/quick-pay/components/quick-entry-form";
import { PrefilledEntryDialog } from "@/features/quick-pay/components/prefilled-entry-dialog";

type TransactionActions = QuickPayActions & QuickAddActions;

/**
 * "Add this to the transactions", above Save. When it is ticked, saving the meal opens the Quick Entry pop-up with the food notes as
 * the Reason and the meal's amount, to choose the rest and save it as a transaction too.
 */
function AddToTransactions({ checked, onChange, prefill, actions, onClose }: { checked: boolean; onChange: (on: boolean) => void; prefill: EntryPrefill | null; actions: TransactionActions; onClose: () => void }) {
  return (
    <>
      <label className="flex w-fit cursor-pointer items-center gap-2 text-sm font-medium">
        <Checkbox checked={checked} onCheckedChange={(next) => onChange(next === true)} aria-describedby="food-add-tx-hint" />
        Add this to the transactions
      </label>
      {checked ? <p id="food-add-tx-hint" className="-mt-1 text-xs text-muted-foreground">After Save, a transaction opens with these notes and amount.</p> : null}
      <PrefilledEntryDialog actions={actions} prefill={prefill} title="Add to transactions" onClose={onClose} />
    </>
  );
}

const newRequestId = () => crypto.randomUUID();
/** The same separators the server uses to split notes into items, kept so the chosen name replaces only that item. */
const SEPARATORS = /([,+/;\n]+)/;
const rupees = (paise: number) => (paise / 100).toFixed(2).replace(/\.00$/, "");

/**
 * Food Rent (food entry): a meal, what you had and its amount on one line, plus Save (the total spent on food for the chosen
 * period is in the header above the tabs). The meal is picked from the time of day (9 am to 12 pm Tiffin,
 * 12 pm to 5:30 pm Lunch, after that Dinner). The amount is worked out from your Customize list (else the meal's default
 * price) and can be changed by hand; the server works it out again when no amount is typed.
 */
function MonthlyFoodEntry({ actions, notesSwitch, today, nilLabel, transactionActions }: { actions: FoodActions; notesSwitch: SwitchSettings; /** YYYY-MM-DD in India time. */ today: string; nilLabel: string; transactionActions?: TransactionActions }) {
  const router = useRouter();
  const [pricing, setPricing] = useState<FoodPricing | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  // The latest entries of the chosen meal, so a usual item can be picked again.
  const [recent, setRecent] = useState<FoodEntryRow[]>([]);
  const [meal, setMeal] = useState<Meal>(() => mealForTime(new Date()));
  // The day the meal is saved on, like the date of a payment. Stays chosen for the next entry.
  const [date, setDate] = useState(today);
  const [notes, setNotes] = useState("");
  // Nil: no meal was eaten. The notes become Nil and the amount zero.
  const [nil, setNil] = useState(false);
  // The amount is calculated until you type your own.
  const [amount, setAmount] = useState("");
  const [amountTyped, setAmountTyped] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // One id per entry being typed: a retried or double-clicked Save can never record it twice.
  const [requestId, setRequestId] = useState(newRequestId);
  const [addToTx, setAddToTx] = useState(false);
  const [txPrefill, setTxPrefill] = useState<EntryPrefill | null>(null);

  // Loaded when the form first appears; re-loaded each time you come back to this tab so prices changed elsewhere are used.
  useEffect(() => {
    let cancelled = false;
    const load = () => {
      void actions.getPricing().then((result) => {
        if (cancelled) return;
        if (result.ok) {
          setPricing(result.pricing);
          setLoadError(null);
        } else setLoadError(result.error);
      });
    };
    load();
    const onVisible = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [actions]);

  // The latest entries of the chosen meal. They follow the meal, which starts from the time of day.
  useEffect(() => {
    let cancelled = false;
    void actions.getRecent({ meal }).then((r) => {
      if (!cancelled && r.ok) setRecent(r.entries);
    });
    return () => {
      cancelled = true;
    };
  }, [actions, meal]);

  const quote = useMemo(() => {
    if (!pricing || notes.trim() === "") return null;
    const chosen = pricing.meals[meal];
    const custom = new Map(chosen.items.map((i) => [foodKey(i.name), i.pricePaise]));
    return priceNotes(notes, custom, chosen.defaultPaise);
  }, [pricing, meal, notes]);

  const shownAmount = nil ? "0" : amountTyped ? amount : quote ? rupees(quote.totalPaise) : "";
  // Several priced items fit a typed word: the person picks the right one.
  const nameByKey = useMemo(() => new Map((pricing?.meals[meal].items ?? []).map((i) => [foodKey(i.name), i.name])), [pricing, meal]);
  const unsure = quote?.items.filter((i) => i.choices && i.choices.length > 1) ?? [];

  // The latest different foods of this meal (a day without a meal is not one).
  const recentNames = recent.filter((r, i) => foodKey(r.notes) !== "nil" && recent.findIndex((x) => foodKey(x.notes) === foodKey(r.notes)) === i).slice(0, 6);

  async function save() {
    if (saving) return;
    const checked = validateFoodEntry({ meal, notes: nil ? NIL_NOTES : notes });
    if (!checked.ok) {
      setError(checked.errors.notes ?? checked.errors.meal ?? "Check the entry.");
      return;
    }
    if (!nil && amountTyped && parseAmountInput(amount) === null) {
      setError("Enter the amount like 60 or 60.50.");
      return;
    }
    setError(null);
    setSaving(true);
    let result: Awaited<ReturnType<FoodActions["saveEntry"]>>;
    try {
      result = await actions.saveEntry({ requestId, meal: checked.meal, notes: checked.notes, ...(amountTyped && !nil ? { amount } : {}), ...(date !== today ? { date } : {}) });
    } catch {
      result = { ok: false, error: "Could not reach the server. Nothing was saved. Check your connection and press Save again." };
    }
    setSaving(false);

    if (!result.ok) {
      setError(result.error);
      toast.error(result.error);
      return;
    }
    toast.success(`Saved ${formatINR(result.entry.amountPaise)} · ${MEAL_LABEL[result.entry.meal]}`, {
      description: `${result.entry.notes} is now in Monthly Food Tracking.`,
      action: { label: "View", onClick: () => router.push("/food") },
    });
    // A meal that cost something opens the transaction pop-up when "Add this to the transactions" is ticked.
    if (addToTx && transactionActions && !nil && result.entry.amountPaise > 0) setTxPrefill({ reason: result.entry.notes, amountPaise: result.entry.amountPaise, date });
    setAddToTx(false);
    setNotes("");
    setNil(false);
    setAmount("");
    setAmountTyped(false);
    setRequestId(newRequestId());
    notifyDataChanged();
    void actions.getRecent({ meal }).then((r) => r.ok && setRecent(r.entries));
  }

  return (
    <div className="space-y-5">
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        className="space-y-3"
      >
        <PeriodDateRow ariaLabel="Choose the date of this meal" date={date} onDate={setDate} today={today} />
        <div className="flex flex-wrap items-start gap-3">
          <div className="basis-full">
            <div role="radiogroup" aria-label="Meal" id="food-meal" className="grid grid-cols-3 gap-1.5">
              {MEALS.map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={meal === m}
                  onClick={() => {
                    setMeal(m);
                    setError(null);
                  }}
                  className={cn("h-10 rounded-lg border px-3 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50", meal === m ? "border-primary bg-primary text-primary-foreground" : "border-input bg-background hover:bg-muted")}
                >
                  {MEAL_LABEL[m]}
                </button>
              ))}
            </div>
          </div>
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex h-5 items-center gap-3">
              <label htmlFor="food-notes" className="text-sm font-semibold">Notes</label>
              <label className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold" title="No meal was eaten">
                <Checkbox
                  checked={nil}
                  onCheckedChange={(next) => {
                    setNil(next === true);
                    setError(null);
                  }}
                  aria-label={`${nilLabel}: no meal was eaten`}
                />
                {nilLabel}
              </label>
            </div>
            <div className="flex items-center gap-2">
            <Input
              id="food-notes"
              value={nil ? nilLabel : notes}
              disabled={nil}
              maxLength={MAX_NOTES_LENGTH}
              placeholder="e.g. Fish Gravy"
              autoComplete="off"
              aria-invalid={!!error}
              aria-describedby="food-hint"
              list="food-items"
              onChange={(e) => {
                setNotes(e.target.value);
                setError(null);
              }}
              className="h-10 min-w-0 flex-1 text-base sm:text-sm"
            />
            {notesSwitch.enabled ? (
              <CycleButton
                label="Switch to the next food item"
                disabled={nil || (pricing?.meals[meal].items.length ?? 0) < 1}
                onClick={() => {
                  const items = pricing?.meals[meal].items ?? [];
                  const current = items.find((i) => foodKey(i.name) === foodKey(notes))?.id ?? null;
                  const next = nextSwitch(notesSwitch, items.map((i) => i.id), current);
                  const chosen = items.find((i) => i.id === next);
                  if (chosen) {
                    setNotes(chosen.name);
                    setAmountTyped(false);
                    setError(null);
                  }
                }}
              />
            ) : null}
            </div>
            {/* The items you priced for this meal are offered as you type; picking one fills in its price */}
            <datalist id="food-items">
              {(pricing?.meals[meal].items ?? []).map((item) => (
                <option key={item.id} value={item.name} />
              ))}
            </datalist>
          </div>

          <div className="w-28 space-y-1.5">
            <label htmlFor="food-amount" className="flex h-5 items-center text-sm font-semibold">Amount</label>
            <div className="relative">
              <span aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-sm text-muted-foreground">₹</span>
              <Input
                id="food-amount"
                inputMode="decimal"
                autoComplete="off"
                placeholder="0"
                value={shownAmount}
                disabled={nil}
                onChange={(e) => {
                  setAmount(e.target.value);
                  setAmountTyped(true);
                  setError(null);
                }}
                className="h-10 pl-6 text-right text-base tabular-nums sm:text-sm"
              />
            </div>
          </div>
        </div>

        {recentNames.length > 0 ? (
          <div role="group" className="flex flex-wrap gap-1.5" aria-label={`Recent ${MEAL_LABEL[meal]} entries`}>
            {recentNames.map((r) => {
              const chosen = !nil && foodKey(notes) === foodKey(r.notes);
              return (
                <button
                  key={r.id}
                  type="button"
                  title={`${formatINR(r.amountPaise)}, ${formatDateTime(new Date(r.occurredAt))}`}
                  aria-pressed={chosen}
                  onClick={() => {
                    setNil(false);
                    setNotes(r.notes);
                    setAmountTyped(false);
                    setError(null);
                  }}
                  className={cn("min-h-8 max-w-full truncate rounded-full border px-3 py-1 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50", chosen ? "border-primary bg-primary/10 font-medium" : "bg-card hover:bg-muted")}
                >
                  {r.notes}
                </button>
              );
            })}
          </div>
        ) : null}
        {transactionActions ? <AddToTransactions checked={addToTx && !nil} onChange={setAddToTx} prefill={txPrefill} actions={transactionActions} onClose={() => setTxPrefill(null)} /> : null}
        {unsure.map((item) => (
          <div key={item.name} className="flex flex-wrap items-center gap-2 text-sm" role="group" aria-label={`Which ${item.name}?`}>
            <span className="text-muted-foreground">“{item.name}” fits more than one item. Which one?</span>
            {item.choices!.map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  const chosen = nameByKey.get(key) ?? key;
                  setNotes((n) => n.split(SEPARATORS).map((part) => (foodKey(part) === foodKey(item.name) ? chosen : part)).join(""));
                  setAmountTyped(false);
                }}
                className="min-h-9 rounded-full border bg-card px-3 py-1 text-sm font-medium hover:bg-muted"
              >
                {nameByKey.get(key) ?? key}
              </button>
            ))}
          </div>
        ))}
        <p id="food-hint" aria-live="polite" className={cn("min-h-5 text-sm", error || loadError ? "text-destructive" : "text-muted-foreground")}>
          {error ??
            loadError ??
            (quote && quote.items.length > 0
              ? `${quote.items.map((i) => `${i.name} ${formatINR(i.pricePaise)}${i.custom ? "" : " (default)"}`).join(" + ")} = ${formatINR(quote.totalPaise)}${amountTyped ? " · amount changed by you" : ""}`
              : pricing
                ? `${MEAL_LABEL[meal]} default price ${formatINR(pricing.meals[meal].defaultPaise)}. Type an item to see its price.`
                : "Loading prices…")}
        </p>
        <div className="flex justify-end">
          <Button type="submit" size="lg" disabled={saving} className="h-10 min-w-36 px-6">
            {saving ? <Loader2 className="animate-spin" /> : null}
            {saving ? "Saving…" : "Save"}
          </Button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link href="/food/settings" className="inline-block text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
            Customize food items and prices
          </Link>
          <Link href="/food" className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border bg-card px-3 py-1.5 text-sm font-medium text-primary outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50">
            <CalendarDays className="size-4 shrink-0" aria-hidden /> Monthly Food Tracking
          </Link>
        </div>
      </form>
    </div>
  );
}

const PROFILE_KEY = "rikash-food-profile";

/**
 * Quick Entry's Food Entry. A profile dropdown at the top: Monthly Subscription (the usual Tiffin, Lunch and Dinner with their
 * prices) or another profile (Outside Food…), which shows that profile's own meal slots. The choice is kept on this device.
 */
export function FoodEntryForm({ actions, notesSwitch, today, names = { builtInName: BUILT_IN_PROFILE, nilLabel: "Nil" }, transactionActions }: { actions: FoodActions; notesSwitch: SwitchSettings; /** YYYY-MM-DD in India time. */ today: string; names?: { builtInName: string; nilLabel: string }; /** Shows "Add this to the transactions". */ transactionActions?: TransactionActions }) {
  const [profiles, setProfiles] = useState<FoodProfile[]>([]);
  const [profileId, setProfileId] = useState<string>("");
  useEffect(() => {
    if (!actions.listProfiles) return;
    let cancelled = false;
    void actions.listProfiles().then((r) => {
      if (cancelled || !r.ok) return;
      setProfiles(r.profiles);
      const saved = window.localStorage.getItem(PROFILE_KEY) ?? "";
      if (r.profiles.some((p) => p.id === saved)) setProfileId(saved);
    });
    return () => {
      cancelled = true;
    };
  }, [actions]);
  const profile = profiles.find((p) => p.id === profileId) ?? null;
  const chooseProfile = (id: string) => {
    setProfileId(id);
    window.localStorage.setItem(PROFILE_KEY, id);
  };
  /** The arrows go round: after the last profile comes the first. */
  const stepProfile = (by: -1 | 1) => {
    const all = ["", ...profiles.map((p) => p.id)];
    chooseProfile(all[(all.indexOf(profileId) + by + all.length) % all.length]!);
  };
  return (
    <div className="space-y-3">
      {profiles.length > 0 ? (
        <div className="flex items-center gap-1.5">
          <Button type="button" size="icon" variant="outline" aria-label="Previous profile" onClick={() => stepProfile(-1)}>
            <ChevronLeft />
          </Button>
          <SearchSelect aria-label="Profile" value={profileId} onChange={(e) => chooseProfile(e.target.value)} className="h-9 min-w-0 flex-1 rounded-lg border border-input bg-background px-2 text-base font-semibold sm:text-sm">
            <option value="">{names.builtInName}</option>
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </SearchSelect>
          <Button type="button" size="icon" variant="outline" aria-label="Next profile" onClick={() => stepProfile(1)}>
            <ChevronRight />
          </Button>
        </div>
      ) : null}
      {profile && actions.recordProfileMeal ? <ProfileMealEntry key={profile.id} profile={profile} record={actions.recordProfileMeal} today={today} transactionActions={transactionActions} /> : <MonthlyFoodEntry actions={actions} notesSwitch={notesSwitch} today={today} nilLabel={names.nilLabel} transactionActions={transactionActions} />}
    </div>
  );
}

/** A meal for another profile: its meal slots, the date, what was eaten and the amount (its price unless typed). */
function ProfileMealEntry({ profile, record, today, transactionActions }: { profile: FoodProfile; record: NonNullable<FoodActions["recordProfileMeal"]>; today: string; transactionActions?: TransactionActions }) {
  const router = useRouter();
  const meals = profile.config.meals.filter((m) => m.enabled);
  const [mealId, setMealId] = useState(meals[0]?.id ?? "");
  const [date, setDate] = useState(today);
  const [notes, setNotes] = useState("");
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [addToTx, setAddToTx] = useState(false);
  const [txPrefill, setTxPrefill] = useState<EntryPrefill | null>(null);
  const meal = meals.find((m) => m.id === mealId);
  const covered = meal ? isCovered(profile.config, meal.id, date) : false;

  async function save() {
    if (saving || !meal) return;
    const typed = amount.trim() === "" ? null : parseAmountInput(amount);
    if (amount.trim() !== "" && typed === null) return setError("Enter the amount like 60 or 60.50.");
    setError(null);
    setSaving(true);
    const r = await record({ profileId: profile.id, date, mealId: meal.id, notes, amount: typed });
    setSaving(false);
    if (!r.ok) {
      setError(r.error);
      return void toast.error(r.error);
    }
    toast.success(`Saved ${formatINR(r.amountPaise)} · ${meal.name}`, { description: `In ${profile.name}.`, action: { label: "View", onClick: () => router.push(`/food?profile=${profile.id}`) } });
    if (addToTx && transactionActions && r.amountPaise > 0) setTxPrefill({ reason: notes.trim() || meal.name, amountPaise: r.amountPaise, date });
    setAddToTx(false);
    setNotes("");
    setAmount("");
    notifyDataChanged();
  }

  if (meals.length === 0) return <p className="text-sm text-muted-foreground">This profile has no meal slots turned on. Add some in Monthly Food Tracking.</p>;
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      className="space-y-3"
    >
      <PeriodDateRow ariaLabel="Choose the date of this meal" date={date} onDate={setDate} today={today} />
      <div role="radiogroup" aria-label="Meal" className="grid grid-cols-3 gap-1.5">
        {meals.map((m) => (
          <button key={m.id} type="button" role="radio" aria-checked={mealId === m.id} onClick={() => setMealId(m.id)} className={cn("h-10 truncate rounded-lg border px-2 text-sm font-medium", mealId === m.id ? "border-transparent text-white" : "border-input bg-background hover:bg-muted")} style={mealId === m.id ? { backgroundColor: m.color } : undefined}>
            {m.name}
          </button>
        ))}
      </div>
      <div className="flex items-end gap-3">
        <label className="min-w-0 flex-1 space-y-1.5 text-sm font-semibold">
          Notes
          <Input value={notes} maxLength={500} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Parotta, Chicken Gravy" className="h-10 text-base font-normal sm:text-sm" />
        </label>
        <label className="w-28 space-y-1.5 text-sm font-semibold">
          Amount
          <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={covered ? "covered" : meal ? rupees(meal.price) : ""} className="h-10 text-base font-normal sm:text-sm" />
        </label>
      </div>
      {transactionActions ? <AddToTransactions checked={addToTx} onChange={setAddToTx} prefill={txPrefill} actions={transactionActions} onClose={() => setTxPrefill(null)} /> : null}
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : <p className="text-xs text-muted-foreground">{covered ? "Covered by the subscription: leave Amount empty unless you paid extra." : "Leave Amount empty to use the meal's price."}</p>}
      <div className="flex justify-end">
        <Button type="submit" size="lg" disabled={saving} className="h-10 min-w-36 px-6">
          {saving ? <Loader2 className="animate-spin" /> : null}
          {saving ? "Saving…" : "Save"}
        </Button>
      </div>
    </form>
  );
}
