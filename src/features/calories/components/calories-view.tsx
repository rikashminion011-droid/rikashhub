"use client";

import { SearchSelect } from "@/components/shared/search-select";
import { Camera, Copy, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ChoiceControl } from "@/components/shared/choice-control";
import { DatePicker } from "@/components/shared/date-picker";
import { ConfirmDialog } from "@/components/shared/option-dialogs";
import { PageHeader } from "@/components/shared/page-header";
import { SuggestionPopup } from "@/components/shared/suggestion-popup";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DayNav } from "@/features/life/components/day-nav";
import { Empty, Field, selectClass } from "@/features/life/components/fields";
import { LabelPicker } from "@/features/life/components/label-picker";
import { LabelDot } from "@/features/life/components/label-list-editor";
import { WEEKDAY_SHORT, formatDay, plusDays, weekdayOf } from "@/features/life/dates";
import { offered } from "@/features/life/labels";
import type { LifeResult } from "@/features/life/result";
import { cn } from "@/lib/utils";
import type { CaloriesData } from "../actions";
import { PhotoDialog } from "./photo-dialog";
import { FOOD_SOURCES, FOOD_SOURCE_LABEL, NUTRIENTS, NUTRIENT_LABEL, NUTRIENT_UNIT, ZERO, addUp, nutritionFor, recipeNutrition, unitsOf, type CalorieEntry, type CaloriesSettings, type Ingredient, type Nutrition, type NutritionFood } from "../model";

type Act = (raw: unknown) => Promise<LifeResult<{ data: CaloriesData }>>;
export interface CaloriesActions {
  load: Act;
  saveFood: Act;
  deleteFood: Act;
  saveEntry: Act;
  deleteEntry: Act;
  copy: Act;
  savePhoto: Act;
}

const fmt = (v: number, nutrient: (typeof NUTRIENTS)[number] = "calories") => `${nutrient === "calories" ? Math.round(v) : Math.round(v * 10) / 10}${nutrient === "calories" ? "" : " g"}`;
const rangeFor = (date: string, days: number) => ({ from: plusDays(date, -(days - 1)), to: date });

export function CaloriesView({ today, settings, initialDate, initial, actions, photos }: { /** Whether photos can be read (a paid service, set up by the owner). */ photos: boolean; today: string; settings: CaloriesSettings; initialDate: string; initial: CaloriesData; actions: CaloriesActions }) {
  const [tab, setTab] = useState<"diary" | "library">("diary");
  const [date, setDate] = useState(initialDate);
  const [data, setData] = useState(initial);
  const [entry, setEntry] = useState<{ sessionId: string; entry: CalorieEntry | null } | null>(null);
  const [photo, setPhoto] = useState(false);
  const [copying, setCopying] = useState(false);
  const range = useMemo(() => rangeFor(date, settings.stripDays), [date, settings.stripDays]);
  const loaded = useRef(JSON.stringify(rangeFor(initialDate, settings.stripDays)));

  useEffect(() => {
    const key = JSON.stringify(range);
    if (key === loaded.current) return;
    loaded.current = key;
    void actions.load(range).then((r) => (r.ok ? setData(r.data) : toast.error(r.error)));
  }, [range, actions]);

  async function run(act: Act, raw: object, ok?: string): Promise<string | null> {
    const r = await act({ ...raw, range });
    if (!r.ok) {
      toast.error(r.error);
      return r.error;
    }
    setData(r.data);
    if (ok) toast.success(ok);
    return null;
  }

  const dayEntries = data.entries.filter((e) => e.date === date);
  const total = addUp(dayEntries);
  const strip = Array.from({ length: settings.stripDays }, (_, i) => plusDays(range.from, i));

  return (
    <>
      <PageHeader title="Calories" />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <ChoiceControl label="Show" value={tab} onChange={setTab} choices={[{ value: "diary", label: "Food diary" }, { value: "library", label: `Food library (${data.foods.length})` }]} />
        {tab === "diary" ? <DayNav date={date} onChange={setDate} today={today} /> : null}
        {tab === "diary" ? (
          <Button variant="outline" size="sm" onClick={() => setCopying(true)}>
            <Copy /> Copy from a day
          </Button>
        ) : null}
        {tab === "diary" ? (
          <Button size="sm" onClick={() => setPhoto(true)}>
            <Camera /> Photo
          </Button>
        ) : null}
      </div>
      {tab === "library" ? (
        <Library foods={data.foods} settings={settings} run={run} actions={actions} />
      ) : (
        <>
          {/* Date cards */}
          <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
            {strip.map((d) => {
              const kcal = addUp(data.entries.filter((e) => e.date === d)).calories;
              const share = settings.targets.calories ? kcal / settings.targets.calories : 0;
              return (
                <button key={d} type="button" onClick={() => setDate(d)} aria-pressed={d === date} className={cn("flex min-w-20 flex-col items-center rounded-xl border bg-card px-2 py-1.5 text-xs transition-colors hover:bg-muted", d === date && "border-primary ring-2 ring-primary/30")}>
                  <span className="text-muted-foreground">{WEEKDAY_SHORT[weekdayOf(d)]} {+d.slice(8, 10)}</span>
                  <span className={cn("text-base font-semibold tabular-nums", kcal === 0 ? "text-muted-foreground" : share > 1.1 ? "text-destructive" : share >= 0.9 ? "text-emerald-600 dark:text-emerald-400" : "")}>{Math.round(kcal)}</span>
                  <span className="text-[10px] text-muted-foreground">kcal{d === today ? " · today" : ""}</span>
                </button>
              );
            })}
          </div>
          <Totals total={total} settings={settings} />
          <div className="grid gap-3 lg:grid-cols-2">
            {offered(settings.sessions, null).concat(settings.sessions.filter((s) => !s.enabled && dayEntries.some((e) => e.sessionId === s.id))).map((s) => {
              const list = dayEntries.filter((e) => e.sessionId === s.id);
              const sum = addUp(list);
              return (
                <section key={s.id} className="rounded-2xl border bg-card p-3">
                  <header className="mb-2 flex items-center gap-2">
                    <LabelDot color={s.color} />
                    <h2 className="font-semibold">{s.name}</h2>
                    <span className="text-sm tabular-nums text-muted-foreground">{Math.round(sum.calories)} kcal</span>
                    <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setEntry({ sessionId: s.id, entry: null })}>
                      <Plus /> Add
                    </Button>
                  </header>
                  {list.length === 0 ? <p className="text-xs text-muted-foreground">Nothing yet.</p> : null}
                  <ul className="divide-y text-sm">
                    {list.map((e) => (
                      <li key={e.id} className="flex items-center gap-2 py-1.5">
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium">{e.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {e.quantity} {e.unit}
                            {settings.showMacros ? ` · P ${fmt(e.protein, "protein")} · C ${fmt(e.carbs, "carbs")} · F ${fmt(e.fat, "fat")}` : ""}
                            {e.valueSource !== "CALCULATED" ? ` · ${e.valueSource === "MANUAL" ? "typed" : "estimated"}` : ""}
                          </p>
                        </div>
                        <span className="tabular-nums">{Math.round(e.calories)}</span>
                        <Button size="icon-sm" variant="ghost" aria-label={`Edit ${e.name}`} onClick={() => setEntry({ sessionId: s.id, entry: e })}>
                          <Pencil />
                        </Button>
                        <Button size="icon-sm" variant="ghost" aria-label={`Delete ${e.name}`} onClick={() => void run(actions.deleteEntry, { entryId: e.id })}>
                          <Trash2 />
                        </Button>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        </>
      )}
      {entry ? (
        <EntryDialog key={entry.entry?.id ?? `new-${entry.sessionId}`} sessionId={entry.sessionId} entry={entry.entry} date={date} foods={data.foods} settings={settings} onClose={() => setEntry(null)} onSave={async (raw) => {
          const err = await run(actions.saveEntry, raw, "Saved.");
          if (!err) setEntry(null);
          return err;
        }} />
      ) : null}
      {photo ? (
        <PhotoDialog
          ready={photos}
          settings={settings}
          sessionId={offered(settings.sessions, null)[0]?.id ?? ""}
          onClose={() => setPhoto(false)}
          onSave={async (sessionId, foods) => {
            const entries = foods.map((f) => ({ date, sessionId, foodId: null, name: f.name, quantity: f.quantity, unit: f.unit, servingSize: null, valueSource: "ESTIMATED", notes: null, calories: f.calories, protein: f.protein, carbs: f.carbs, fat: f.fat, fibre: f.fibre }));
            const err = await run(actions.savePhoto, { entries }, "Added.");
            if (!err) setPhoto(false);
            return err;
          }}
        />
      ) : null}
      {copying ? <CopyDialog date={date} today={today} sessions={settings.sessions} onClose={() => setCopying(false)} onCopy={async (from, sessionId) => {
        const err = await run(actions.copy, { from, to: date, sessionId }, "Copied.");
        if (!err) setCopying(false);
        return err;
      }} /> : null}
    </>
  );
}

function Totals({ total, settings }: { total: Nutrition; settings: CaloriesSettings }) {
  const t = settings.targets;
  const pct = t.calories ? Math.min(100, (total.calories / t.calories) * 100) : 0;
  return (
    <div className="mb-4 rounded-2xl border bg-card p-4">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <p className="text-2xl font-bold tabular-nums">{Math.round(total.calories)}</p>
        <p className="text-sm text-muted-foreground">{t.calories ? `of ${t.calories} kcal · ${Math.max(0, Math.round(t.calories - total.calories))} left` : "kcal"}</p>
      </div>
      {t.calories ? (
        <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-muted">
          <div className={cn("h-full rounded-full", total.calories > t.calories ? "bg-destructive" : "bg-primary")} style={{ width: `${pct}%` }} />
        </div>
      ) : null}
      {settings.showMacros ? (
        <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
          {NUTRIENTS.filter((k) => k !== "calories").map((k) => (
            <div key={k}>
              <dt className="text-xs text-muted-foreground">{NUTRIENT_LABEL[k]}</dt>
              <dd className="font-semibold tabular-nums">
                {fmt(total[k], k)}
                {t[k] ? <span className="font-normal text-muted-foreground"> / {t[k]} g</span> : null}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
    </div>
  );
}

function NutritionInputs({ values, onChange }: { values: Record<(typeof NUTRIENTS)[number], string>; onChange: (k: (typeof NUTRIENTS)[number], v: string) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
      {NUTRIENTS.map((k) => (
        <Field key={k} label={`${NUTRIENT_LABEL[k]} (${NUTRIENT_UNIT[k]})`}>
          <Input inputMode="decimal" value={values[k]} onChange={(e) => onChange(k, e.target.value)} className="text-base sm:text-sm" />
        </Field>
      ))}
    </div>
  );
}

const toText = (n: Nutrition) => Object.fromEntries(NUTRIENTS.map((k) => [k, String(n[k])])) as Record<(typeof NUTRIENTS)[number], string>;
const fromText = (t: Record<(typeof NUTRIENTS)[number], string>) => Object.fromEntries(NUTRIENTS.map((k) => [k, Number(t[k]) || 0])) as Nutrition;

function EntryDialog({ sessionId: initialSession, entry, date, foods, settings, onClose, onSave }: { sessionId: string; entry: CalorieEntry | null; date: string; foods: NutritionFood[]; settings: CaloriesSettings; onClose: () => void; onSave: (raw: object) => Promise<string | null> }) {
  const [sessionId, setSessionId] = useState(initialSession);
  const [query, setQuery] = useState(entry?.name ?? "");
  const [foodId, setFoodId] = useState<string | null>(entry?.foodId ?? null);
  const [quantity, setQuantity] = useState(String(entry?.quantity ?? ""));
  const [unit, setUnit] = useState(entry?.unit ?? settings.units[0]!);
  const [values, setValues] = useState(toText(entry ?? ZERO));
  const [typed, setTyped] = useState(entry ? entry.valueSource !== "CALCULATED" : false);
  const [notes, setNotes] = useState(entry?.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [listOpen, setListOpen] = useState(true);
  const foodBox = useRef<HTMLDivElement>(null);
  const food = foods.find((f) => f.id === foodId) ?? null;
  const matches = query && !food ? foods.filter((f) => f.name.toLowerCase().includes(query.toLowerCase())).slice(0, 8) : [];
  const calculated = food ? nutritionFor(food, Number(quantity), unit) : null;
  const shown = !typed && calculated ? toText(calculated) : values;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            const n = fromText(shown);
            const err = await onSave({ entryId: entry?.id ?? null, entry: { date: entry?.date ?? date, sessionId, foodId, name: food?.name ?? query, quantity: Number(quantity), unit, servingSize: food?.servingSize ? `${food.servingName || "serving"} = ${food.servingSize} ${food.basisUnit}` : null, valueSource: !typed && calculated ? "CALCULATED" : "MANUAL", notes: notes || null, ...n } });
            setBusy(false);
            setError(err);
          }}
        >
          <DialogHeader>
            <DialogTitle>{entry ? "Edit entry" : "Add food"}</DialogTitle>
            <DialogDescription>Pick a food from your library to work the values out, or type them.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-[1fr_10rem]">
            <Field label="Food">
              <div ref={foodBox} className="relative">
                <Search className="absolute top-2.5 left-2 size-4 text-muted-foreground" />
                <Input autoFocus value={query} onChange={(e) => { setQuery(e.target.value); setFoodId(null); setListOpen(true); }} placeholder="Search your library or type a name" className="pl-7 text-base sm:text-sm" />
                <SuggestionPopup open={listOpen && matches.length > 0} onClose={() => setListOpen(false)} anchor={foodBox}>
                  <ul>
                    {matches.map((f) => (
                      <li key={f.id}>
                        <button type="button" onClick={() => { setFoodId(f.id); setQuery(f.name); setUnit(f.servingSize ? f.servingName || "serving" : f.basisUnit); setQuantity(f.servingSize ? "1" : String(f.basisAmount)); setTyped(false); }} className="flex w-full justify-between gap-2 px-3 py-1.5 text-left text-sm hover:bg-muted">
                          <span className="truncate">{f.name}</span>
                          <span className="shrink-0 text-xs text-muted-foreground">{Math.round(f.calories)} kcal / {f.basisAmount} {f.basisUnit}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </SuggestionPopup>
              </div>
            </Field>
            <Field label="Meal">
              <LabelPicker label="Meal" list={settings.sessions} value={sessionId} onChange={setSessionId} none={null} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Quantity">
              <Input inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} className="text-base sm:text-sm" />
            </Field>
            <Field label="Unit">
              <SearchSelect value={unit} onChange={(e) => setUnit(e.target.value)} className={selectClass}>
                {[...new Set([...(food ? unitsOf(food) : []), ...settings.units, unit])].map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </SearchSelect>
            </Field>
          </div>
          {food && !calculated ? <p className="text-xs text-amber-700 dark:text-amber-400">This food&apos;s values are per {food.basisUnit}{food.servingSize ? ` or ${food.servingName || "serving"}` : ""}; type the values for {unit}.</p> : null}
          <NutritionInputs values={shown} onChange={(k, v) => { setValues({ ...shown, [k]: v }); setTyped(true); }} />
          {typed && calculated ? (
            <button type="button" className="text-xs text-primary underline" onClick={() => setTyped(false)}>
              Use the values from the library again
            </button>
          ) : null}
          <Field label="Notes">
            <Input value={notes} onChange={(e) => setNotes(e.target.value)} className="text-base sm:text-sm" />
          </Field>
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button type="submit" disabled={busy}>
              {entry ? "Save changes" : "Add"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CopyDialog({ date, today, sessions, onClose, onCopy }: { date: string; today: string; sessions: CaloriesSettings["sessions"]; onClose: () => void; onCopy: (from: string, sessionId: string | null) => Promise<string | null> }) {
  const [from, setFrom] = useState(plusDays(date, -1));
  const [sessionId, setSessionId] = useState("");
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Copy to {formatDay(date)}</DialogTitle>
          <DialogDescription>Copies what you ate on another day, or one meal of it.</DialogDescription>
        </DialogHeader>
        <Field label="From">
          <DatePicker value={from} onChange={setFrom} ariaLabel="Copy from" max={today} />
        </Field>
        <Field label="Meal">
          <SearchSelect value={sessionId} onChange={(e) => setSessionId(e.target.value)} className={selectClass}>
            <option value="">The whole day</option>
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </SearchSelect>
        </Field>
        <DialogFooter>
          <Button onClick={() => void onCopy(from, sessionId || null)}>Copy</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Library({ foods, settings, run, actions }: { foods: NutritionFood[]; settings: CaloriesSettings; run: (a: Act, raw: object, ok?: string) => Promise<string | null>; actions: CaloriesActions }) {
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<NutritionFood | "new" | null>(null);
  const [deleting, setDeleting] = useState<NutritionFood | null>(null);
  const list = foods.filter((f) => f.name.toLowerCase().includes(query.toLowerCase()));
  return (
    <>
      <div className="mb-3 flex flex-wrap gap-2">
        <div className="relative w-full max-w-xs">
          <Search className="absolute top-2.5 left-2 size-4 text-muted-foreground" />
          <Input aria-label="Search the library" placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-7 text-base sm:text-sm" />
        </div>
        <Button onClick={() => setEditing("new")}>
          <Plus /> Add food
        </Button>
      </div>
      {list.length === 0 ? (
        <Empty>{foods.length === 0 ? "Your library is empty. Add the foods you eat with their values from the label (per 100 g, per piece…), and recipes made from them." : "No food matches."}</Empty>
      ) : (
        <div className="table-wrap-cards overflow-x-auto rounded-2xl border bg-card">
          <table className="table-cards w-full text-sm">
            <thead className="border-b text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left font-medium">Food</th>
                <th className="px-2 text-left font-medium">Per</th>
                {NUTRIENTS.map((k) => (
                  <th key={k} className="px-2 text-right font-medium">
                    {NUTRIENT_LABEL[k]}
                  </th>
                ))}
                <th className="px-2 text-left font-medium">Source</th>
                <th />
              </tr>
            </thead>
            <tbody className="divide-y">
              {list.map((f) => (
                <tr key={f.id}>
                  <td className="px-3 py-1.5 font-medium">{f.name}</td>
                  <td className="px-2 whitespace-nowrap text-muted-foreground" data-label="Per">
                    {f.basisAmount} {f.basisUnit}
                    {f.servingSize ? ` · ${f.servingName || "serving"} = ${f.servingSize} ${f.basisUnit}` : ""}
                  </td>
                  {NUTRIENTS.map((k) => (
                    <td key={k} className="px-2 text-right tabular-nums" data-label={NUTRIENT_LABEL[k]}>
                      {k === "calories" ? Math.round(f[k]) : f[k]}
                    </td>
                  ))}
                  <td className="px-2 text-xs text-muted-foreground" data-label="Source">{FOOD_SOURCE_LABEL[f.source]}</td>
                  <td className="px-1 whitespace-nowrap" data-actions>
                    <Button size="icon-sm" variant="ghost" aria-label={`Edit ${f.name}`} onClick={() => setEditing(f)}>
                      <Pencil />
                    </Button>
                    <Button size="icon-sm" variant="ghost" aria-label={`Delete ${f.name}`} onClick={() => setDeleting(f)}>
                      <Trash2 />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editing ? <FoodDialog key={editing === "new" ? "new" : editing.id} food={editing === "new" ? null : editing} foods={foods} settings={settings} onClose={() => setEditing(null)} onSave={async (raw) => {
        const err = await run(actions.saveFood, raw, "Food saved.");
        if (!err) setEditing(null);
        return err;
      }} /> : null}
      <ConfirmDialog open={deleting !== null} onOpenChange={(o) => !o && setDeleting(null)} title={`Delete ${deleting?.name ?? "food"}?`} description="It leaves the library. Days you already logged keep their values." confirmLabel="Delete" onConfirm={() => run(actions.deleteFood, { foodId: deleting!.id }, "Deleted.")} />
    </>
  );
}

function FoodDialog({ food, foods, settings, onClose, onSave }: { food: NutritionFood | null; foods: NutritionFood[]; settings: CaloriesSettings; onClose: () => void; onSave: (raw: object) => Promise<string | null> }) {
  const [name, setName] = useState(food?.name ?? "");
  const [source, setSource] = useState(food?.source ?? "MANUAL");
  const [basisAmount, setBasisAmount] = useState(String(food?.basisAmount ?? 100));
  const [basisUnit, setBasisUnit] = useState(food?.basisUnit ?? "g");
  const [servingSize, setServingSize] = useState(food?.servingSize ? String(food.servingSize) : "");
  const [servingName, setServingName] = useState(food?.servingName ?? "");
  const [values, setValues] = useState(toText(food ?? ZERO));
  const [ingredients, setIngredients] = useState<Ingredient[]>(food?.ingredients ?? []);
  const [pick, setPick] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const others = foods.filter((f) => f.id !== food?.id);
  const recipe = source === "RECIPE" ? recipeNutrition(ingredients, foods).total : null;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            const err = await onSave({ foodId: food?.id ?? null, food: { name, source, basisAmount: Number(basisAmount), basisUnit, servingSize: servingSize ? Number(servingSize) : null, servingName: servingName || null, ingredients: source === "RECIPE" ? ingredients : null, ...(recipe ?? fromText(values)) } });
            setBusy(false);
            setError(err);
          }}
        >
          <DialogHeader>
            <DialogTitle>{food ? "Edit food" : "Add food"}</DialogTitle>
            <DialogDescription>Values for the amount you set below, as on the label.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
            <Field label="Name">
              <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} className="text-base sm:text-sm" />
            </Field>
            <Field label="Values are">
              <SearchSelect value={source} onChange={(e) => setSource(e.target.value as typeof source)} className={selectClass}>
                {FOOD_SOURCES.map((s) => (
                  <option key={s} value={s}>
                    {FOOD_SOURCE_LABEL[s]}
                  </option>
                ))}
              </SearchSelect>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Field label={source === "RECIPE" ? "Batch makes" : "Values per"}>
              <Input inputMode="decimal" value={basisAmount} onChange={(e) => setBasisAmount(e.target.value)} className="text-base sm:text-sm" />
            </Field>
            <Field label="Unit">
              <SearchSelect value={basisUnit} onChange={(e) => setBasisUnit(e.target.value)} className={selectClass}>
                {[...new Set([...settings.units, basisUnit])].map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </SearchSelect>
            </Field>
            <Field label="Serving name">
              <Input value={servingName} onChange={(e) => setServingName(e.target.value)} placeholder="e.g. cup" className="text-base sm:text-sm" />
            </Field>
            <Field label={`Serving size (${basisUnit})`}>
              <Input inputMode="decimal" value={servingSize} onChange={(e) => setServingSize(e.target.value)} placeholder="optional" className="text-base sm:text-sm" />
            </Field>
          </div>
          {source === "RECIPE" ? (
            <div className="space-y-2 rounded-xl border p-3">
              <p className="text-sm font-semibold">Ingredients (the whole batch)</p>
              {ingredients.map((ing, i) => {
                const f = foods.find((x) => x.id === ing.foodId);
                return (
                  <div key={i} className="flex items-center gap-2 text-sm">
                    <span className="min-w-0 flex-1 truncate">{f?.name ?? "Removed food"}</span>
                    <Input aria-label="Amount" inputMode="decimal" value={String(ing.amount)} onChange={(e) => setIngredients(ingredients.map((x, j) => (j === i ? { ...x, amount: Number(e.target.value) || 0 } : x)))} className="h-8 w-24" />
                    <span className="w-12 text-muted-foreground">{f?.basisUnit}</span>
                    <Button type="button" size="icon-sm" variant="ghost" aria-label="Remove ingredient" onClick={() => setIngredients(ingredients.filter((_, j) => j !== i))}>
                      <Trash2 />
                    </Button>
                  </div>
                );
              })}
              <SearchSelect aria-label="Add an ingredient" value={pick} onChange={(e) => { const f = others.find((x) => x.id === e.target.value); if (f) setIngredients([...ingredients, { foodId: f.id, amount: f.basisAmount }]); setPick(""); }} className={selectClass}>
                <option value="">Add an ingredient from your library…</option>
                {others.filter((f) => f.source !== "RECIPE").map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </SearchSelect>
              {recipe ? <p className="text-xs text-muted-foreground">Whole batch: {Math.round(recipe.calories)} kcal · P {fmt(recipe.protein, "protein")} · C {fmt(recipe.carbs, "carbs")} · F {fmt(recipe.fat, "fat")}. Set &quot;Batch makes&quot; to how many servings it makes.</p> : null}
            </div>
          ) : (
            <NutritionInputs values={values} onChange={(k, v) => setValues({ ...values, [k]: v })} />
          )}
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button type="submit" disabled={busy}>
              {food ? "Save changes" : "Add food"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
