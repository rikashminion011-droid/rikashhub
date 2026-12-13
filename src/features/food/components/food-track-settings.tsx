"use client";

import { SearchSelect } from "@/components/shared/search-select";
import { Loader2, Plus, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { FoodProfile } from "@/features/food-profiles/model";
import type { LifeResult } from "@/features/life/result";
import { SaveBar, SectionCard, useSection, type SettingsFormActions } from "@/features/quick-pay/components/settings-sections";
import type { QuickPaySettingsData } from "@/features/quick-pay/settings-model";
import { cn } from "@/lib/utils";
import { MEALS, MEAL_LABEL, type Meal } from "../pricing";
import { WEEKDAY_LABEL, type DefaultNilRule } from "../track";

const chip = "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm has-checked:border-primary has-checked:bg-primary/10";

/**
 * Settings › Food › Monthly Food Tracking: the built-in profile's name, your word for Nil, meals that are Nil by default on a
 * weekday, and which days the page and its report show.
 */
export function FoodTrackSettingsSection({ settings, actions, onSaved }: { settings: QuickPaySettingsData["foodTrack"]; actions: SettingsFormActions; onSaved: (s: QuickPaySettingsData) => void }) {
  const { draft, setDraft, saving, error, dirty, save, reset } = useSection("foodTrack", settings, actions, onSaved);
  const [ruleDay, setRuleDay] = useState(1);
  const [ruleMeals, setRuleMeals] = useState<Meal[]>([]);
  const [date, setDate] = useState("");

  function addRule() {
    if (ruleMeals.length === 0) return toast.error("Pick at least one meal.");
    const rest = draft.defaultNil.filter((r) => r.weekday !== ruleDay);
    const merged = new Set([...(draft.defaultNil.find((r) => r.weekday === ruleDay)?.meals ?? []), ...ruleMeals]);
    const rule: DefaultNilRule = { id: `d${ruleDay}`, weekday: ruleDay, meals: MEALS.filter((m) => merged.has(m)) };
    setDraft({ ...draft, defaultNil: [...rest, rule].sort((a, b) => ((a.weekday + 6) % 7) - ((b.weekday + 6) % 7)) });
    setRuleMeals([]);
  }

  return (
    <SectionCard
      title="Monthly Food Tracking"
      description="Names, the word for a meal not eaten, meals that are Nil by default, and which days the page shows. Saved meals and their amounts never change, so the totals and the report stay the same."
      footer={<SaveBar dirty={dirty} saving={saving} error={error} onSave={save} onReset={reset} />}
    >
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1.5 text-sm">
            <span className="font-medium">Name of the built-in profile</span>
            <Input value={draft.builtInName} maxLength={60} onChange={(e) => setDraft({ ...draft, builtInName: e.target.value })} className="text-base sm:text-sm" />
            <span className="block text-xs text-muted-foreground">The day-by-day meals from Quick Entry. Your own profiles are renamed below.</span>
          </label>
          <label className="block space-y-1.5 text-sm">
            <span className="font-medium">Word for a meal not eaten</span>
            <Input value={draft.nilLabel} maxLength={20} onChange={(e) => setDraft({ ...draft, nilLabel: e.target.value })} placeholder="Nil" className="text-base sm:text-sm" />
            <span className="block text-xs text-muted-foreground">Shown instead of Nil everywhere, e.g. Leave or Skip. Typing it, or Nil, still means no meal and no amount.</span>
          </label>
        </div>

        <section className="space-y-2">
          <h3 className="text-sm font-medium">{draft.nilLabel || "Nil"} by default</h3>
          <p className="text-xs text-muted-foreground">On these weekdays an empty meal shows as {draft.nilLabel || "Nil"}, with no amount. A meal you record still wins.</p>
          {draft.defaultNil.length === 0 ? (
            <p className="rounded-lg border border-dashed px-3 py-3 text-center text-sm text-muted-foreground">None yet.</p>
          ) : (
            <ul className="divide-y rounded-lg border">
              {draft.defaultNil.map((r) => (
                <li key={r.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                  <span className="w-24 font-medium">Every {WEEKDAY_LABEL[r.weekday]}</span>
                  <span className="flex-1 text-muted-foreground">{r.meals.map((m) => MEAL_LABEL[m]).join(", ")}</span>
                  <Button type="button" size="icon-sm" variant="ghost" aria-label={`Remove every ${WEEKDAY_LABEL[r.weekday]}`} onClick={() => setDraft({ ...draft, defaultNil: draft.defaultNil.filter((x) => x.id !== r.id) })}>
                    <Trash2 />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/40 p-2">
            <SearchSelect aria-label="Weekday" value={ruleDay} onChange={(e) => setRuleDay(Number(e.target.value))} className="h-9 rounded-lg border border-input bg-background px-2 text-sm">
              {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                <option key={d} value={d}>
                  Every {WEEKDAY_LABEL[d]}
                </option>
              ))}
            </SearchSelect>
            {MEALS.map((m) => (
              <label key={m} className={chip}>
                <input type="checkbox" className="size-4 accent-primary" checked={ruleMeals.includes(m)} onChange={(e) => setRuleMeals(e.target.checked ? [...ruleMeals, m] : ruleMeals.filter((x) => x !== m))} />
                {MEAL_LABEL[m]}
              </label>
            ))}
            <Button type="button" size="sm" variant="outline" onClick={addRule}>
              <Plus /> Add
            </Button>
          </div>
        </section>

        <section className="space-y-3">
          <h3 className="text-sm font-medium">Days on the page</h3>
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-primary" checked={draft.showAllDays} onChange={(e) => setDraft({ ...draft, showAllDays: e.target.checked })} />
            Show every day of the period, even a day with nothing saved
          </label>
          <div className="space-y-1.5">
            <p className="text-sm">Hide these weekdays</p>
            <div className="flex flex-wrap gap-2">
              {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                <label key={d} className={chip}>
                  <input type="checkbox" className="size-4 accent-primary" checked={draft.hiddenWeekdays.includes(d)} onChange={(e) => setDraft({ ...draft, hiddenWeekdays: e.target.checked ? [...draft.hiddenWeekdays, d] : draft.hiddenWeekdays.filter((x) => x !== d) })} />
                  {WEEKDAY_LABEL[d].slice(0, 3)}
                </label>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <p className="text-sm">Hide these dates</p>
            <div className="flex flex-wrap items-center gap-2">
              <Input type="date" aria-label="Date to hide" value={date} onChange={(e) => setDate(e.target.value)} className="h-9 w-44 text-base sm:text-sm" />
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!date || draft.hiddenDates.includes(date)}
                onClick={() => {
                  setDraft({ ...draft, hiddenDates: [...draft.hiddenDates, date].sort() });
                  setDate("");
                }}
              >
                <Plus /> Hide date
              </Button>
            </div>
            {draft.hiddenDates.length > 0 ? (
              <ul className="flex flex-wrap gap-1.5">
                {draft.hiddenDates.map((d) => (
                  <li key={d} className="inline-flex items-center gap-1 rounded-full border bg-muted/40 py-0.5 pr-1 pl-2.5 text-xs">
                    {d}
                    <button type="button" aria-label={`Show ${d} again`} className="rounded-full p-0.5 hover:bg-muted" onClick={() => setDraft({ ...draft, hiddenDates: draft.hiddenDates.filter((x) => x !== d) })}>
                      <X className="size-3" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          <p className="text-xs text-muted-foreground">A hidden day with a paid meal still shows, so the total always adds up. Hidden days are not counted in Meal Records.</p>
        </section>
      </div>
    </SectionCard>
  );
}

type SaveProfile = (raw: unknown) => Promise<LifeResult<{ savedId: string }>>;

/** Your own food profiles (Outside Food…): rename each one and set the price of each of its meals. */
export function ProfilePricesSection({ load, save }: { load: () => Promise<LifeResult<{ profiles: FoodProfile[] }>>; save: SaveProfile }) {
  const [profiles, setProfiles] = useState<FoodProfile[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    void load().then((r) => !cancelled && setProfiles(r.ok ? r.profiles : []));
    return () => {
      cancelled = true;
    };
  }, [load]);

  return (
    <SectionCard title="Your profiles: names and meal prices" description="Rename a profile, its meals, and change what each meal costs. Meals already ticked keep the amount they were saved with." footer={null}>
      {profiles === null ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Loading…
        </p>
      ) : profiles.length === 0 ? (
        <p className="text-sm text-muted-foreground">No profiles of your own yet. Make one from the profile dropdown on Monthly Food Tracking.</p>
      ) : (
        <div className="space-y-4">
          {profiles.map((p) => (
            <ProfileCard key={p.id} profile={p} save={save} onSaved={(next) => setProfiles(profiles.map((x) => (x.id === next.id ? next : x)))} />
          ))}
        </div>
      )}
    </SectionCard>
  );
}

function ProfileCard({ profile, save, onSaved }: { profile: FoodProfile; save: SaveProfile; onSaved: (p: FoodProfile) => void }) {
  const [name, setName] = useState(profile.name);
  const [meals, setMeals] = useState(() => profile.config.meals.map((m) => ({ ...m, rupees: String(m.price / 100) })));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = name !== profile.name || meals.some((m, i) => m.name !== profile.config.meals[i]!.name || Math.round(Number(m.rupees) * 100) !== profile.config.meals[i]!.price);

  async function submit() {
    const priced = meals.map(({ rupees, ...m }) => ({ ...m, price: Math.round(Number(rupees) * 100) }));
    if (priced.some((m) => !Number.isFinite(m.price) || m.price < 0)) return setError("Type each price like 60 or 60.50.");
    setBusy(true);
    setError(null);
    const config = { ...profile.config, meals: priced };
    const r = await save({ editId: profile.id, profile: { name: name.trim(), config }, month: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }).slice(0, 7) });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    onSaved({ ...profile, name: name.trim(), config });
    toast.success(`${name.trim()} saved.`);
  }

  return (
    <div className="space-y-3 rounded-xl border p-3">
      <label className="block space-y-1 text-sm">
        <span className="font-medium">Profile name</span>
        <Input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} className="text-base sm:max-w-sm sm:text-sm" />
      </label>
      <ul className="space-y-2">
        {meals.map((m, i) => (
          <li key={m.id} className={cn("flex flex-wrap items-center gap-2", !m.enabled && "opacity-60")}>
            <span className="size-3 rounded-full" style={{ backgroundColor: m.color }} aria-hidden />
            <Input aria-label="Meal name" value={m.name} maxLength={40} onChange={(e) => setMeals(meals.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} className="h-9 min-w-32 flex-1 text-base sm:max-w-56 sm:text-sm" />
            <div className="relative w-28">
              <span aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-xs text-muted-foreground">₹</span>
              <Input aria-label={`Price of ${m.name}`} inputMode="decimal" value={m.rupees} onChange={(e) => setMeals(meals.map((x, j) => (j === i ? { ...x, rupees: e.target.value } : x)))} className="h-9 pl-6 text-right text-base tabular-nums sm:text-sm" />
            </div>
          </li>
        ))}
      </ul>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      <Button type="button" size="sm" disabled={!dirty || busy || !name.trim()} onClick={() => void submit()}>
        {busy ? <Loader2 className="animate-spin" /> : null} Save {profile.name}
      </Button>
    </div>
  );
}

/** Both sections together, for the Customize Food page. */
export function FoodTrackPanel({ initial, actions, load, save }: { initial: QuickPaySettingsData["foodTrack"]; actions: SettingsFormActions; load: () => Promise<LifeResult<{ profiles: FoodProfile[] }>>; save: SaveProfile }) {
  const [track, setTrack] = useState(initial);
  return (
    <div className="space-y-6">
      <FoodTrackSettingsSection key={JSON.stringify(track)} settings={track} actions={actions} onSaved={(s) => setTrack(s.foodTrack)} />
      <ProfilePricesSection load={load} save={save} />
    </div>
  );
}
