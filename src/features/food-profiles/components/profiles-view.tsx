"use client";

import { ChevronLeft, ChevronRight, EyeOff, Pencil, Plus, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ChoiceControl } from "@/components/shared/choice-control";
import { DatePicker, MonthPicker } from "@/components/shared/date-picker";
import { ConfirmDialog } from "@/components/shared/option-dialogs";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Empty, Field, Stat, textareaClass } from "@/features/life/components/fields";
import { WEEKDAY_SHORT, datesBetween, weekdayOf } from "@/features/life/dates";
import { newLabelId } from "@/features/life/labels";
import type { LifeResult } from "@/features/life/result";
import { monthBounds } from "@/features/quick-pay/datetime";
import { shiftMonth } from "@/lib/date-range";
import { formatINR, paiseToDecimalString, parseAmountInput } from "@/lib/finance/money";
import { cn } from "@/lib/utils";
import type { ProfilesData } from "../actions";
import { FoodProfileSwitcher } from "./profile-switcher";
import { DEFAULT_CONFIG, monthSummary, type FoodProfile, type ProfileConfig, type ProfileEntry } from "../model";

type Act = (raw: unknown) => Promise<LifeResult<{ data: ProfilesData }>>;
export interface ProfileActions {
  load: Act;
  save: (raw: unknown) => Promise<LifeResult<{ data: ProfilesData; savedId: string }>>;
  hide: Act;
  remove: Act;
  toggle: Act;
  amount: Act;
}

/**
 * A food profile inside Monthly Food Tracking (chosen with the profile dropdown): its month of meals, its own meal slots and
 * totals. On a phone each day is a card; on a wide screen a table. "+ New profile" opens the form for a new one.
 */
export function ProfilesView({ today, initialMonth, initialProfileId, initial, actions, startNew = false, builtInName }: { today: string; initialMonth: string; initialProfileId: string | null; initial: ProfilesData; actions: ProfileActions; startNew?: boolean; builtInName?: string }) {
  const router = useRouter();
  const [data, setData] = useState(initial);
  const [profileId, setProfileIdState] = useState(initialProfileId);
  const setProfileId = (id: string | null) => {
    setProfileIdState(id);
    router.replace(id ? `/food?profile=${id}` : "/food", { scroll: false });
  };
  const [month, setMonth] = useState(initialMonth);
  const [editing, setEditing] = useState<FoodProfile | "new" | null>(startNew ? "new" : null);
  const [deleting, setDeleting] = useState<FoodProfile | null>(null);
  const [entry, setEntry] = useState<ProfileEntry | null>(null);
  const loaded = useRef(`${initialProfileId}|${initialMonth}`);
  const profile = data.profiles.find((p) => p.id === profileId) ?? null;

  useEffect(() => {
    const key = `${profileId}|${month}`;
    if (key === loaded.current) return;
    loaded.current = key;
    void actions.load({ profileId, month }).then((r) => (r.ok ? setData(r.data) : toast.error(r.error)));
  }, [profileId, month, actions]);

  async function run(act: Act, raw: object, ok?: string): Promise<string | null> {
    const r = await act({ profileId, month, ...raw });
    if (!r.ok) {
      toast.error(r.error);
      return r.error;
    }
    setData(r.data);
    if (ok) toast.success(ok);
    return null;
  }

  const bounds = monthBounds(month)!;
  const days = datesBetween(bounds.from, bounds.to);
  const visible = data.profiles.filter((p) => !p.hidden || p.id === profileId);
  const meals = profile ? profile.config.meals.filter((m) => m.enabled || data.entries.some((e) => e.mealId === m.id)) : [];
  const summary = profile ? monthSummary(profile.config, data.entries, month) : null;

  return (
    <>
      <PageHeader
        title="Monthly Food Tracking"
        description={profile ? `${profile.name}: its own meals and totals.${profile.config.subscription.enabled ? " Paid by subscription." : ""}` : undefined}
        actions={
          <>
            <FoodProfileSwitcher profiles={visible} current={profileId} builtInName={builtInName} />
            <Button variant="outline" onClick={() => setEditing("new")}>
              <Plus /> <span className="hidden sm:inline">New profile</span>
            </Button>
          </>
        }
      />
      {!profile ? (
        <Empty>{data.profiles.length === 0 ? "No other profiles yet. Make one (Outside Food, a hotel, office food) with its own meals and prices." : "Choose a profile above."}</Empty>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-1.5">
            <Button size="icon" variant="outline" aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}>
              <ChevronLeft />
            </Button>
            <MonthPicker value={month} onChange={(m) => m && setMonth(m)} ariaLabel="Month" />
            <Button size="icon" variant="outline" aria-label="Next month" onClick={() => setMonth(shiftMonth(month, 1))}>
              <ChevronRight />
            </Button>
            <Button variant="ghost" size="sm" className="ml-auto" onClick={() => setEditing(profile)}>
              <Pencil /> Edit profile
            </Button>
            <Button variant="ghost" size="sm" onClick={() => void run(actions.hide, { targetId: profile.id, hidden: !profile.hidden }, profile.hidden ? "Shown again." : "Hidden from the list.")}>
              <EyeOff /> {profile.hidden ? "Show" : "Hide"}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setDeleting(profile)}>
              <Trash2 /> Delete
            </Button>
          </div>
          {summary ? (
            <div className="mb-4 grid gap-3 sm:grid-cols-4">
              <Stat label="Meals this month" value={summary.mealCount} hint={summary.meals.filter((m) => m.count).map((m) => `${m.name} ${m.count}`).join(" · ")} />
              <Stat label="Paid per meal" value={formatINR(summary.paidPaise)} />
              <Stat label="Subscription" value={formatINR(summary.subscriptionPaise)} hint={profile.config.subscription.enabled ? `${formatINR(profile.config.subscription.amount)} ${profile.config.subscription.period === "MONTHLY" ? "a month" : "a week"}` : "none"} />
              <Stat label="Total" value={formatINR(summary.totalPaise)} hint={summary.perMealPaise !== null ? `${formatINR(summary.perMealPaise)} a meal` : undefined} />
            </div>
          ) : null}
          {/* Phones: one card a day, its meals as buttons that wrap, so nothing scrolls sideways. */}
          <ul className="space-y-2 md:hidden">
            {days.map((d) => {
              const list = data.entries.filter((e) => e.date === d);
              return (
                <li key={d} className={cn("rounded-xl border bg-card p-2.5", d === today && "border-primary/60")}>
                  <div className="mb-1.5 flex items-center justify-between text-sm">
                    <span className="font-semibold tabular-nums">
                      {+d.slice(8, 10)} <span className="text-xs font-normal text-muted-foreground">{WEEKDAY_SHORT[weekdayOf(d)]}</span>
                    </span>
                    <span className="tabular-nums">{list.length ? formatINR(list.reduce((s, e) => s + e.amountPaise, 0)) : ""}</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {meals.map((m) => {
                      const e = list.find((x) => x.mealId === m.id);
                      return (
                        <span key={m.id} className="inline-flex items-center">
                          <button type="button" disabled={d > today} aria-pressed={!!e} aria-label={`${m.name} on ${d}`} onClick={() => void run(actions.toggle, { date: d, mealId: m.id })} className={cn("h-9 rounded-lg border px-2.5 text-xs font-medium tabular-nums disabled:opacity-30", e ? "border-transparent text-white" : "hover:bg-muted")} style={e ? { backgroundColor: m.color } : undefined}>
                            {m.name}
                            {e ? ` · ${e.covered ? "sub" : formatINR(e.amountPaise)}` : ""}
                          </button>
                          {e ? (
                            <button type="button" aria-label={`Change ${m.name} on ${d}`} onClick={() => setEntry(e)} className="rounded p-1 text-muted-foreground hover:text-foreground">
                              <Pencil className="size-3.5" />
                            </button>
                          ) : null}
                        </span>
                      );
                    })}
                  </div>
                  {list.some((e) => e.notes) ? <p className="mt-1 truncate text-xs text-muted-foreground">{list.map((e) => e.notes).filter(Boolean).join(" · ")}</p> : null}
                </li>
              );
            })}
          </ul>
          <div className="hidden overflow-x-auto rounded-2xl border bg-card md:block">
            <table className="w-full text-sm">
              <thead className="border-b">
                <tr>
                  <th className="px-3 py-2 text-left font-semibold">Day</th>
                  {meals.map((m) => (
                    <th key={m.id} className="px-2 py-2 text-center font-semibold">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="size-2.5 rounded-full" style={{ backgroundColor: m.color }} />
                        {m.name}
                      </span>
                      <span className="block text-[11px] font-normal text-muted-foreground">{profile.config.subscription.enabled && profile.config.subscription.covers.includes(m.id) ? "covered" : formatINR(m.price)}</span>
                    </th>
                  ))}
                  <th className="px-3 text-right font-semibold">Day total</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {days.map((d) => {
                  const list = data.entries.filter((e) => e.date === d);
                  return (
                    <tr key={d} className={cn(d === today && "bg-primary/5")}>
                      <td className="px-3 py-1 whitespace-nowrap tabular-nums">
                        {+d.slice(8, 10)} <span className="text-xs text-muted-foreground">{WEEKDAY_SHORT[weekdayOf(d)]}</span>
                      </td>
                      {meals.map((m) => {
                        const e = list.find((x) => x.mealId === m.id);
                        return (
                          <td key={m.id} className="px-1 py-1 text-center">
                            <div className="inline-flex items-center gap-0.5">
                              <button type="button" disabled={d > today} aria-pressed={!!e} aria-label={`${m.name} on ${d}`} onClick={() => void run(actions.toggle, { date: d, mealId: m.id })} className={cn("h-7 min-w-16 rounded-md border px-2 text-xs font-medium tabular-nums disabled:opacity-30", e ? "border-transparent text-white" : "hover:bg-muted")} style={e ? { backgroundColor: m.color } : undefined}>
                                {e ? (e.covered ? "✓ sub" : formatINR(e.amountPaise)) : ""}
                              </button>
                              {e ? (
                                <button type="button" aria-label={`Change ${m.name} on ${d}`} onClick={() => setEntry(e)} className="rounded p-0.5 text-muted-foreground hover:text-foreground">
                                  <Pencil className="size-3" />
                                </button>
                              ) : null}
                            </div>
                          </td>
                        );
                      })}
                      <td className="px-3 text-right tabular-nums">{list.length ? formatINR(list.reduce((s, e) => s + e.amountPaise, 0)) : ""}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
      {editing ? (
        <ProfileDialog key={editing === "new" ? "new" : editing.id} profile={editing === "new" ? null : editing} today={today} onClose={() => {
          setEditing(null);
          // Closing a new profile that was never saved goes back to Monthly Subscription.
          if (!profile) router.replace("/food");
        }} onSave={async (input) => {
          const r = await actions.save({ editId: editing === "new" ? null : editing.id, profile: input, month });
          if (!r.ok) return r.error;
          setData(r.data);
          loaded.current = `${r.savedId}|${month}`;
          setProfileId(r.savedId);
          setEditing(null);
          toast.success("Profile saved.");
          return null;
        }} />
      ) : null}
      {entry ? <AmountDialog entry={entry} onClose={() => setEntry(null)} onSave={async (amount, notes) => {
        const err = await run(actions.amount, { entryId: entry.id, amount, notes }, "Saved.");
        if (!err) setEntry(null);
        return err;
      }} /> : null}
      <ConfirmDialog open={deleting !== null} onOpenChange={(o) => !o && setDeleting(null)} title={`Delete ${deleting?.name ?? "profile"}?`} description="The profile and all its meals are removed. Monthly Subscription is not changed." confirmLabel="Delete" onConfirm={async () => {
        const err = await run(actions.remove, { targetId: deleting!.id }, "Profile deleted.");
        if (!err) setProfileId(null);
        return err;
      }} />
    </>
  );
}

function AmountDialog({ entry, onClose, onSave }: { entry: ProfileEntry; onClose: () => void; onSave: (amount: number, notes: string) => Promise<string | null> }) {
  const [amount, setAmount] = useState(paiseToDecimalString(entry.amountPaise));
  const [notes, setNotes] = useState(entry.notes);
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <form className="space-y-3" onSubmit={async (e) => {
          e.preventDefault();
          const p = parseAmountInput(amount || "0");
          if (p === null || p < 0) return setError("Enter an amount.");
          setError(await onSave(p, notes));
        }}>
          <DialogHeader>
            <DialogTitle>Change this meal</DialogTitle>
            <DialogDescription>{entry.covered ? "Covered by the subscription; add an amount only for an extra." : "What you paid for it."}</DialogDescription>
          </DialogHeader>
          <Field label="Amount">
            <Input autoFocus inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className="text-base" />
          </Field>
          <Field label="Notes">
            <Input value={notes} onChange={(e) => setNotes(e.target.value)} className="text-base sm:text-sm" />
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

function ProfileDialog({ profile, today, onClose, onSave }: { profile: FoodProfile | null; today: string; onClose: () => void; onSave: (input: { name: string; config: ProfileConfig }) => Promise<string | null> }) {
  const [name, setName] = useState(profile?.name ?? "");
  const [config, setConfig] = useState<ProfileConfig>(profile?.config ?? structuredClone(DEFAULT_CONFIG));
  const [prices, setPrices] = useState<Record<string, string>>(() => Object.fromEntries(config.meals.map((m) => [m.id, paiseToDecimalString(m.price)])));
  const [subAmount, setSubAmount] = useState(paiseToDecimalString(config.subscription.amount));
  const [newMeal, setNewMeal] = useState("");
  const [error, setError] = useState<string | null>(null);
  const savedIds = new Set(profile?.config.meals.map((m) => m.id) ?? []);
  const sub = config.subscription;
  const setMeal = (id: string, patch: Partial<ProfileConfig["meals"][number]>) => setConfig({ ...config, meals: config.meals.map((m) => (m.id === id ? { ...m, ...patch } : m)) });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
        <form className="space-y-4" onSubmit={async (e) => {
          e.preventDefault();
          const meals = config.meals.map((m) => ({ ...m, price: parseAmountInput(prices[m.id] || "0") ?? -1 }));
          if (meals.some((m) => m.price < 0)) return setError("A meal price is not a number.");
          const amount = parseAmountInput(subAmount || "0");
          if (amount === null) return setError("The subscription amount is not a number.");
          setError(await onSave({ name, config: { ...config, meals, subscription: { ...sub, amount } } }));
        }}>
          <DialogHeader>
            <DialogTitle>{profile ? "Edit profile" : "New food profile"}</DialogTitle>
            <DialogDescription>Its own meal types and prices, and a subscription if you pay a fixed amount.</DialogDescription>
          </DialogHeader>
          <Field label="Profile name">
            <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Pandias Hotel" className="text-base sm:text-sm" />
          </Field>
          <div className="space-y-2">
            <p className="text-sm font-semibold">Meal types</p>
            <ul className="divide-y rounded-xl border">
              {config.meals.map((m) => (
                <li key={m.id} className="flex items-center gap-2 px-3 py-1.5">
                  <Checkbox aria-label={`${m.name} is offered`} checked={m.enabled} onCheckedChange={(v) => setMeal(m.id, { enabled: v === true })} />
                  <input type="color" aria-label={`Colour of ${m.name}`} value={m.color} onChange={(e) => setMeal(m.id, { color: e.target.value })} className="size-7 cursor-pointer rounded border-0 bg-transparent" />
                  <Input aria-label={`Name of ${m.name}`} value={m.name} onChange={(e) => setMeal(m.id, { name: e.target.value })} className="h-8 min-w-0 flex-1 text-base sm:text-sm" />
                  <Input aria-label={`Price of ${m.name}`} inputMode="decimal" value={prices[m.id] ?? ""} onChange={(e) => setPrices({ ...prices, [m.id]: e.target.value })} className="h-8 w-24 text-base sm:text-sm" />
                  {!savedIds.has(m.id) && config.meals.length > 1 ? (
                    <Button type="button" size="icon-sm" variant="ghost" aria-label={`Remove ${m.name}`} onClick={() => setConfig({ ...config, meals: config.meals.filter((x) => x.id !== m.id) })}>
                      <X />
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
            <div className="flex gap-2">
              <Input aria-label="New meal type" placeholder="New meal type, e.g. Evening Tea" value={newMeal} onChange={(e) => setNewMeal(e.target.value)} className="h-9 text-base sm:text-sm" />
              <Button type="button" size="sm" variant="outline" onClick={() => {
                if (!newMeal.trim()) return;
                const id = newLabelId();
                setConfig({ ...config, meals: [...config.meals, { id, name: newMeal.trim(), price: 0, color: "#64748b", enabled: true }] });
                setPrices({ ...prices, [id]: "0" });
                setNewMeal("");
              }}>
                <Plus /> Add
              </Button>
            </div>
          </div>
          <div className="space-y-2 rounded-xl border p-3">
            <label className="flex items-center gap-2 text-sm font-semibold">
              <Checkbox checked={sub.enabled} onCheckedChange={(v) => setConfig({ ...config, subscription: { ...sub, enabled: v === true } })} />
              Subscription (a fixed amount)
            </label>
            {sub.enabled ? (
              <>
                <div className="grid gap-2 sm:grid-cols-3">
                  <Field label="Amount">
                    <Input inputMode="decimal" value={subAmount} onChange={(e) => setSubAmount(e.target.value)} className="text-base sm:text-sm" />
                  </Field>
                  <Field label="Every">
                    <ChoiceControl label="Every" value={sub.period} onChange={(period) => setConfig({ ...config, subscription: { ...sub, period } })} choices={[{ value: "MONTHLY", label: "Month" }, { value: "WEEKLY", label: "Week" }]} />
                  </Field>
                  <Field label="From">
                    <DatePicker value={sub.startDate ?? today} onChange={(d) => setConfig({ ...config, subscription: { ...sub, startDate: d || null } })} ariaLabel="Subscription starts" />
                  </Field>
                </div>
                <p className="text-xs text-muted-foreground">Meals it covers (they cost nothing extra):</p>
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  {config.meals.map((m) => (
                    <label key={m.id} className="flex items-center gap-1.5 text-sm">
                      <Checkbox checked={sub.covers.includes(m.id)} onCheckedChange={(v) => setConfig({ ...config, subscription: { ...sub, covers: v === true ? [...sub.covers, m.id] : sub.covers.filter((x) => x !== m.id) } })} />
                      {m.name}
                    </label>
                  ))}
                </div>
              </>
            ) : null}
          </div>
          <Field label="Notes">
            <textarea value={config.notes} onChange={(e) => setConfig({ ...config, notes: e.target.value })} className={textareaClass} />
          </Field>
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button type="submit">{profile ? "Save changes" : "Add profile"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
