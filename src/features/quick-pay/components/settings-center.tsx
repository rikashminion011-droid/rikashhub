"use client";

import { withFour } from "@/features/sleep/tracking";
import { SearchSelect } from "@/components/shared/search-select";
import { DashboardSettingsSection } from "@/features/dashboard/components/dashboard-settings";
import { Banknote, ArrowLeftRight, HandCoins, Settings2, Soup, Tags, UsersRound, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { ChoiceControl } from "@/components/shared/choice-control";
import { DateRangePicker } from "@/components/shared/date-picker";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { FoodSettingsActions } from "@/features/food/components/food-settings";
import { FoodSettings } from "@/features/food/components/food-settings";
import { FoodTrackSettingsSection, ProfilePricesSection } from "@/features/food/components/food-track-settings";
import { listFoodProfilesAction, saveProfileAction as saveFoodProfileAction } from "@/features/food-profiles/actions";
import type { FoodPricing } from "@/features/food/types";
import { METHOD_KINDS, type MethodKind } from "@/features/expenses/types";
import type { UserActions } from "@/features/users/actions";
import { PeopleManager } from "@/features/users/components/people-manager";
import type { PersonRow } from "@/features/users/types";
import { moveRangeByMonths } from "@/lib/date-range";
import { cn } from "@/lib/utils";
import type { addBankAction, addCategoryAction, addSubBankAction, addSubCategoryAction, removeBankAction, removeCategoryAction, renameBankAction, renameCategoryAction, setKeywordsAction } from "../actions";
import { sharedCategories } from "../availability";
import { formatLongDate } from "../date-format";
import { DATE_PAGES, datesInMonth, type DateDefaults, type DatePage, type DateRepeat, type GeneralDateDefault, type HdfcDateDefault, type QuickPaySettingsData } from "../settings-model";
import { SETTINGS_MODULES, SETTINGS_PAGES, type SettingsPage, type SettingsTab } from "../settings-tabs";
import type { BankOption, BankTreeNode, CategoryTreeNode, QuickPayOptions } from "../types";
import { DueWidgetSettingsSection } from "@/features/native-app/components/due-widget-settings";
import { SleepWidgetSettingsSection } from "@/features/native-app/components/sleep-widget-settings";
import { GrocerySettingsSection } from "@/features/grocery/components/grocery-settings";
import { LifeSettings, isLifeSettingsPage } from "@/features/life/components/life-settings";
import { searchSettings } from "../settings-search";
import { CategoryListEditor } from "./settings-category-list";
import { GeneralSettingsSection, type GeneralPage } from "@/features/general/components/general-settings";
import { DropdownsSection } from "@/features/general/components/dropdowns";
import { LockSettingsSection } from "@/features/native-app/components/lock-settings";
import { WidgetsSettingsSection } from "@/features/native-app/components/widgets-settings";
import type { saveProfileAction } from "@/features/general/actions";
import type { ProfileData } from "@/features/general/server";
import { PortalCardsSettings, type PortalCardActions } from "@/features/credit-portal/components/portal-cards-settings";
import type { PortalRow } from "@/features/credit-portal/server/service";
import { BankVisibilitySection, DebtSection, DefaultChoice, MemoryCategories, SwitchSection } from "./settings-quick-entry";
import { CreditsSection, FieldsSection, SplitSection, type SettingsFormActions } from "./settings-sections";
import { TreeEditor, type TreeNode, type TreeResult } from "./tree-editor";

export interface SettingsActions extends SettingsFormActions {
  addBank: typeof addBankAction;
  addSubBank: typeof addSubBankAction;
  renameBank: typeof renameBankAction;
  removeBank: typeof removeBankAction;
  addCategory: typeof addCategoryAction;
  addSubCategory: typeof addSubCategoryAction;
  renameCategory: typeof renameCategoryAction;
  removeCategory: typeof removeCategoryAction;
  setKeywords: typeof setKeywordsAction;
  people: Pick<UserActions, "addPerson" | "renamePerson" | "removePerson">;
  food: FoodSettingsActions;
  saveProfile: typeof saveProfileAction;
  portals: PortalCardActions;
}

const SECTIONS: { id: SettingsTab; label: string; hint: string; icon: LucideIcon }[] = [
  { id: "categories", label: "Categories", hint: "Names, reasons, order and actions", icon: Tags },
  { id: "banks", label: "Through", hint: "Banks and the default", icon: Banknote },
  { id: "switch", label: "Switch", hint: "The ⇄ icon beside dropdowns", icon: ArrowLeftRight },
  { id: "split", label: "Split", hint: "People, percentages, fields", icon: UsersRound },
  { id: "debt", label: "Debt", hint: "Debt Management page", icon: HandCoins },
  { id: "food", label: "Food Entry", hint: "Items and prices", icon: Soup },
  { id: "general", label: "General", hint: "Labels, defaults, credit history", icon: Settings2 },
];

const kindLabel = (kind: MethodKind) => METHOD_KINDS.find((k) => k.value === kind)?.label ?? "Other";
const bankNodes = (tree: BankTreeNode[]): TreeNode[] => tree.map((n) => ({ id: n.id, name: n.name, children: n.accounts, badge: kindLabel(n.kind) }));

/** The banks you can pick: a main file without accounts, or each account under one (as "GPay → HDFC"). */
const leavesOf = (tree: BankTreeNode[]): BankOption[] =>
  tree.flatMap((main) => (main.accounts.length === 0 ? [{ id: main.id, label: main.name, mainName: main.name, mainId: main.id, name: main.name }] : main.accounts.map((a) => ({ id: a.id, label: `${main.name} → ${a.name}`, mainName: main.name, mainId: main.id, name: a.name }))));

/**
 * Settings: choose a page at the top, then one section at a time. Quick Entry has Categories, Through, Switch,
 * Split, Debt and Food Entry (and General for labels and Credit History). Everything saved here is used by Quick Entry,
 * the edit pop-up, Add Bulk and Debt Management straight away. The other pages are listed for later.
 */
export function SettingsCenter({
  initialTab,
  initialPage = "quick-entry",
  banks: initialBanks,
  categories: initialCategories,
  creditCategories: initialCreditCategories,
  people,
  options,
  gpaySettings,
  food,
  profile,
  pages,
  portals,
  actions,
}: {
  initialTab: SettingsTab;
  /** Your name, phone and date of birth (Settings > General). */
  profile: ProfileData;
  /** The pages you can open, for the start page and the phone footer. */
  pages: GeneralPage[];
  /** The Credit Portal's cards (Settings > Credit Portal). */
  portals: PortalRow[];
  /** The page chosen at the top when Settings opens (?page=…). */
  initialPage?: SettingsPage;
  banks: BankTreeNode[];
  categories: CategoryTreeNode[];
  /** The categories for a Credit (money in), a separate list from the Debit ones. */
  creditCategories: CategoryTreeNode[];
  people: PersonRow[];
  options: QuickPayOptions;
  /** The settings Transaction History uses (its own, following Quick Entry where none were set). */
  gpaySettings: QuickPaySettingsData;
  food: FoodPricing;
  actions: SettingsActions;
}) {
  const [page, setPage] = useState<SettingsPage>(initialPage);
  const formActions = { save: (raw: unknown) => actions.save({ ...(raw as object), scope: "quick-entry" }), reset: (raw: unknown) => actions.reset({ ...(raw as object), scope: "quick-entry" }) } as Pick<SettingsActions, "save" | "reset">;
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [query, setQuery] = useState("");
  const hits = searchSettings(query);
  const [bankTree, setBankTree] = useState(initialBanks);
  const [categories, setCategories] = useState(initialCategories);
  const [creditTree, setCreditTree] = useState(initialCreditCategories);
  // Which list of categories is open: a Debit has one set, a Credit another.
  const [catKind, setCatKind] = useState<"DEBIT" | "CREDIT">("DEBIT");
  // Quick Entry and Transaction History each have their own settings; the page chosen above decides which are shown and saved.
  const [quickSettings, setQuickSettings] = useState<QuickPaySettingsData>(options.settings);
  const [gpayOwn, setGpayOwn] = useState<QuickPaySettingsData>(gpaySettings);
  const scope = page === "gpay" ? "gpay" : "quick-entry";
  const settings = scope === "gpay" ? gpayOwn : quickSettings;
  const setSettings = scope === "gpay" ? setGpayOwn : setQuickSettings;
  // Saving and resetting go to the settings of the chosen page.
  const scoped: SettingsActions = { ...actions, save: (raw) => actions.save({ ...(raw as object), scope }), reset: (raw) => actions.reset({ ...(raw as object), scope }) };
  const [newKind, setNewKind] = useState<MethodKind>("BANK");

  function choose(next: SettingsTab) {
    setTab(next);
    window.history.replaceState(null, "", `?tab=${next}`);
  }

  function bankResult(result: { ok: true; tree: BankTreeNode[] } | { ok: false; error: string }): TreeResult {
    if (!result.ok) return { ok: false, error: result.error };
    setBankTree(result.tree);
    return { ok: true, nodes: bankNodes(result.tree) };
  }

  // The sections read these (banks and categories may have changed), with the saved settings merged in.
  const bankOptions = leavesOf(bankTree);
  const categoryOptions = categories.flatMap((m) => [
    { id: m.id, label: m.name, mainName: m.name, name: m.name, isSub: false },
    ...m.subs.map((s) => ({ id: s.id, label: `${m.name} → ${s.name}`, mainName: m.name, name: s.name, isSub: true })),
  ]);
  const toOptions = (tree: CategoryTreeNode[]) =>
    tree.flatMap((m) => [
      { id: m.id, label: m.name, mainName: m.name, name: m.name, isSub: false },
      ...m.subs.map((s) => ({ id: s.id, label: `${m.name} → ${s.name}`, mainName: m.name, name: s.name, isSub: true })),
    ]);
  // A Debit and a Credit share one list of categories (the Debit and Credit tabs below still manage them separately).
  const sharedOptions = sharedCategories(categoryOptions, toOptions(creditTree));
  const liveOptions: QuickPayOptions = { ...options, settings, banks: bankOptions, categories: sharedOptions, creditCategories: sharedOptions };
  const shownTree = catKind === "CREDIT" ? creditTree : categories;

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5">
      {/* Search every page's settings */}
      <div className="relative">
        <input
          type="search"
          aria-label="Search settings"
          placeholder="Search settings (snooze, units, split, sticky notes…)"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="h-10 w-full rounded-lg border border-input bg-background px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:text-sm"
        />
        {query.trim() ? (
          <ul className="absolute inset-x-0 top-full z-30 mt-1 max-h-72 overflow-y-auto rounded-lg border bg-popover p-1 shadow-lg">
            {hits.length === 0 ? <li className="px-3 py-2 text-sm text-muted-foreground">No setting matches.</li> : null}
            {hits.map((h) => (
              <li key={h.label}>
                <button
                  type="button"
                  onClick={() => {
                    setPage(h.page);
                    if (h.tab) choose(h.tab);
                    setQuery("");
                  }}
                  className="w-full rounded-md px-3 py-1.5 text-left text-sm hover:bg-muted"
                >
                  {h.label}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {/* Which page is being customized */}
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="settings-page" className="text-sm font-semibold">
          Customize
        </label>
        <SearchSelect
          id="settings-page"
          value={page}
          onChange={(e) => setPage(e.target.value as SettingsPage)}
          className="h-10 min-w-56 rounded-lg border border-input bg-background px-3 text-base font-medium outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:text-sm"
        >
          {SETTINGS_MODULES.map((m) => (
            <optgroup key={m.id} label={m.label}>
              {SETTINGS_PAGES.filter((p) => p.module === m.id).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                  {p.id === "general" ? " (start here)" : ""}
                </option>
              ))}
            </optgroup>
          ))}
        </SearchSelect>
      </div>

      {page !== "quick-entry" && page !== "gpay" && DATE_PAGE_OF[page] ? (
        <DateDefaultsCard key={page} page={DATE_PAGE_OF[page]} dates={quickSettings.dates} actions={actions} onSaved={setQuickSettings} />
      ) : null}
      {page === "monthly-due" ? <DueWidgetSettingsSection settings={quickSettings.dueWidget} actions={formActions} onSaved={setQuickSettings} /> : null}
      {page === "credit-portal" ? <PortalCardsSettings initial={portals} actions={actions.portals} /> : null}
      {page === "general" ? (
        <GeneralSettingsSection key="general" settings={quickSettings.general} profile={profile} pages={pages} actions={formActions} saveProfile={actions.saveProfile} onSaved={setQuickSettings} />
      ) : page === "dashboard" ? (
        <DashboardSettingsSection settings={quickSettings.dashboard} actions={formActions} onSaved={setQuickSettings} />
      ) : page === "widgets" ? (
        <WidgetsSettingsSection settings={quickSettings} accounts={bankOptions.filter((b) => bankTree.find((n) => n.id === b.mainId)?.kind !== "CREDIT_LINE")} actions={formActions} onSaved={setQuickSettings} />
      ) : page === "lock" ? (
        <LockSettingsSection pages={pages} />
      ) : page === "dropdowns" ? (
        <DropdownsSection
          settings={quickSettings}
          actions={formActions}
          onSaved={setQuickSettings}
          onOpen={(to, sub) => {
            setPage(to);
            if (sub) choose(sub);
          }}
        />
      ) : page === "grocery" ? (
        <GrocerySettingsSection settings={quickSettings.grocery} actions={{ save: (raw) => actions.save({ ...(raw as object), scope: "quick-entry" }), reset: (raw) => actions.reset({ ...(raw as object), scope: "quick-entry" }) }} onSaved={setQuickSettings} />
      ) : isLifeSettingsPage(page) ? (
        <>
          <LifeSettings page={page} settings={quickSettings} actions={{ save: (raw) => actions.save({ ...(raw as object), scope: "quick-entry" }), reset: (raw) => actions.reset({ ...(raw as object), scope: "quick-entry" }) }} onSaved={setQuickSettings} />
          {page === "sleep" ? <SleepWidgetSettingsSection settings={quickSettings.sleepWidget} sleepActions={withFour(quickSettings.sleepTrack).actions} actions={formActions} onSaved={setQuickSettings} /> : null}
        </>
      ) : page !== "quick-entry" && page !== "gpay" ? (
        <PageSettingsCard
          page={page}
          onOpenDebt={() => {
            setPage("quick-entry");
            choose("debt");
          }}
        />
      ) : (
        <>
          {page === "gpay" ? (
            <p className="rounded-lg bg-muted/60 px-3 py-2 text-sm text-muted-foreground">These settings are for Transaction History, its edit pop-up and its Add Bulk only; Quick Entry is not changed. A section you have not changed here follows Quick Entry. Categories and the bank list themselves are shared by every page.</p>
          ) : null}
          {/* Sections, as horizontal tabs */}
          <nav aria-label="Quick Entry settings sections" className="-mx-1 overflow-x-auto px-1 sm:mx-0 sm:px-0">
            <ul role="tablist" className="flex w-max gap-1.5 rounded-xl bg-muted p-1 sm:w-fit">
              {SECTIONS.map(({ id, label, icon: Icon }) => (
                <li key={id} className="shrink-0">
                  <button
                    type="button"
                    role="tab"
                    id={`tab-${id}`}
                    aria-selected={tab === id}
                    aria-controls="settings-panel"
                    onClick={() => choose(id)}
                    className={cn(
                      "flex h-9 items-center gap-2 rounded-lg px-3.5 text-sm font-semibold whitespace-nowrap outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
                      tab === id ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-background hover:text-foreground",
                    )}
                  >
                    <Icon className="size-4 shrink-0" aria-hidden />
                    {label}
                  </button>
                </li>
              ))}
            </ul>
          </nav>

          <div key={scope} id="settings-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className="min-w-0 max-w-3xl space-y-4">
            {tab === "categories" ? (
              <>
                {/* A Debit (money out) and a Credit (money in) have different categories */}
                <div role="radiogroup" aria-label="Which categories" className="flex w-fit gap-1 rounded-xl bg-muted p-1">
                  {(
                    [
                      ["DEBIT", "Debit categories"],
                      ["CREDIT", "Credit categories"],
                    ] as const
                  ).map(([kind, label]) => (
                    <button
                      key={kind}
                      type="button"
                      role="radio"
                      aria-checked={catKind === kind}
                      onClick={() => setCatKind(kind)}
                      className={cn("h-9 rounded-lg px-4 text-sm font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50", catKind === kind ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-background hover:text-foreground")}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <Card className="overflow-visible">
                  <CardHeader>
                    <CardTitle>{catKind === "CREDIT" ? "Credit categories" : "Debit categories"}</CardTitle>
                    <CardDescription>
                      Everything about a category in one place: its name, the reasons that pick it when typed in Quick Entry (typing Tiffin selects Food), its place in the order, and what choosing it does. A category you choose yourself is never replaced by a reason.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-5">
                    {catKind === "DEBIT" ? <DefaultChoice kind="category" settings={settings.fields} options={liveOptions} actions={scoped} onSaved={setSettings} /> : null}
                    <MemoryCategories settings={settings.categories} actions={scoped} onSaved={setSettings} />
                    <CategoryListEditor
                      key={`categories-${catKind}-${scope}-${settings.categories.memory}`}
                      kind={catKind}
                      tree={shownTree}
                      shared={sharedOptions}
                      settings={settings.categories}
                      options={liveOptions}
                      presets={settings.split.presets}
                      categoryActions={{ add: actions.addCategory, rename: actions.renameCategory, remove: actions.removeCategory, setKeywords: actions.setKeywords }}
                      formActions={scoped}
                      onTree={catKind === "CREDIT" ? setCreditTree : setCategories}
                      onSaved={setSettings}
                    />
                  </CardContent>
                </Card>
              </>
            ) : null}

            {tab === "banks" ? (
              <>
                <Card className="overflow-visible">
                  <CardHeader>
                    <CardTitle>Through</CardTitle>
                    <CardDescription>Main bank names and the sub-banks under them, for example GPay → HDFC, SBI, ICICI. Add, rename or delete them; every dropdown updates as soon as you do.</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-5">
                    <DefaultChoice kind="bank" settings={settings.fields} options={liveOptions} actions={scoped} onSaved={setSettings} />
                    <TreeEditor
                      key="banks"
                      initialNodes={bankNodes(bankTree)}
                      nouns={{ main: "main bank", sub: "sub-bank" }}
                      actions={{
                        addMain: async (name) => bankResult(await actions.addBank({ name, kind: newKind })),
                        addSub: async (mainId, name) => bankResult(await actions.addSubBank({ mainId, name })),
                        rename: async (id, name) => bankResult(await actions.renameBank({ id, name })),
                        remove: async (id) => bankResult(await actions.removeBank({ id })),
                      }}
                      mainExtra={
                        <div role="radiogroup" aria-label="Type of the new main bank" className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="text-muted-foreground">Type:</span>
                          {METHOD_KINDS.map((k) => (
                            <button
                              key={k.value}
                              type="button"
                              role="radio"
                              aria-checked={newKind === k.value}
                              onClick={() => setNewKind(k.value)}
                              className={cn("h-7 rounded-full border px-3 outline-none focus-visible:ring-3 focus-visible:ring-ring/50", newKind === k.value ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-muted")}
                            >
                              {k.label}
                            </button>
                          ))}
                        </div>
                      }
                    />
                  </CardContent>
                </Card>
                <BankVisibilitySection target={scope === "gpay" ? "Transaction History" : "Quick Entry"} key={bankOptions.map((b) => b.id).join(",")} settings={settings.banks} banks={bankOptions} actions={scoped} onSaved={setSettings} />
              </>
            ) : null}

            {tab === "switch" ? <SwitchSection key={bankOptions.length} settings={settings.switch} options={liveOptions} banks={bankOptions} actions={scoped} onSaved={setSettings} /> : null}

            {tab === "split" ? (
              <>
                <PeopleManager initialPeople={people} actions={actions.people} />
                <SplitSection settings={settings.split} options={liveOptions} actions={scoped} onSaved={setSettings} />
              </>
            ) : null}

            {tab === "debt" ? <DebtSection settings={settings.debt} options={liveOptions} percentOptions={settings.split.percentOptions} actions={scoped} onSaved={setSettings} /> : null}

            {tab === "food" ? (
              <>
                <p className="text-sm text-muted-foreground">Add food items under Tiffin, Lunch and Dinner with their own prices, and set each meal&apos;s default price. Food Entry and Monthly Food Tracking use them straight away: choosing Fish Gravy under Lunch fills in its price, and anything else uses the meal&apos;s default.</p>
                <FoodSettings initial={food} actions={actions.food} />
                <FoodTrackSettingsSection settings={settings.foodTrack} actions={actions} onSaved={setSettings} />
                <ProfilePricesSection load={listFoodProfilesAction} save={saveFoodProfileAction} />
              </>
            ) : null}

            {tab === "general" ? (
              <>
                <FieldsSection settings={settings.fields} options={liveOptions} actions={scoped} onSaved={setSettings} />
                <CreditsSection settings={settings.credits} actions={scoped} onSaved={setSettings} />
              </>
            ) : null}
          </div>
        </>
      )}
    </div>
  );
}

/** The Customize page each set of default dates belongs to. */
const DATE_PAGE_OF: Partial<Record<SettingsPage, DatePage>> = { "credit-portal": "creditPortal", "monthly-due": "monthlyDue", debt: "debt", shopping: "shopping" };

const GENERAL_LABEL: Record<GeneralDateDefault, string> = { month: "Current month", all: "All time", custom: "Custom dates" };
const HDFC_LABEL: Record<HdfcDateDefault, string> = { cycle: "Current billing cycle", all: "All time", custom: "Custom dates" };

const rangeText = (r: { from: string; to: string }) => `${formatLongDate(r.from)} to ${formatLongDate(r.to)}`;

/** Dates that move, as they are today and counted from this month, so the card always shows what the page shows. */
function asOfDay(d: DateDefaults[DatePage], today: string): DateDefaults[DatePage] {
  const month = today.slice(0, 7);
  const general = d.general === "custom" && d.repeat !== "always" && d.anchor ? { ...datesInMonth(d.from, d.to, d.repeat, d.anchor, today), anchor: month } : {};
  const h = d.hdfc === "custom" && d.hrepeat !== "always" && d.hanchor ? datesInMonth(d.hfrom, d.hto, d.hrepeat, d.hanchor, today) : null;
  return { ...d, ...general, ...(h ? { hfrom: h.from, hto: h.to, hanchor: month } : {}) };
}

/**
 * The dates a page opens on (its Month / Dates filter and, where there is one, the HDFC statement date): the current month or
 * billing cycle, All time, or Custom dates chosen here. Saved to the account, so they apply on every device and after signing in
 * again, until changed here. Saving custom dates asks whether they stay the same always or move on every month. A month or dates chosen on the page itself still win while you are there.
 */
function DateDefaultsCard({ page, dates, actions, onSaved }: { page: DatePage; dates: DateDefaults; actions: SettingsActions; onSaved: (s: QuickPaySettingsData) => void }) {
  const info = DATE_PAGES.find((p) => p.id === page)!;
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const month = today.slice(0, 7);
  const saved = asOfDay(dates[page], today);
  const [draft, setDraft] = useState(saved);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  // The question asked on Save: what each set of custom dates does as months pass. Null while it is closed.
  const [asking, setAsking] = useState<{ general: DateRepeat; hdfc: DateRepeat } | null>(null);
  const customGeneral = draft.general === "custom" && draft.from !== "" && draft.to !== "";
  const customHdfc = info.hdfc && draft.hdfc === "custom" && draft.hfrom !== "" && draft.hto !== "";
  // Asked about new or changed custom dates; dates that were already saved keep their answer until "Change" is pressed.
  const askGeneral = customGeneral && (saved.general !== "custom" || draft.from !== saved.from || draft.to !== saved.to);
  const askHdfc = customHdfc && (saved.hdfc !== "custom" || draft.hfrom !== saved.hfrom || draft.hto !== saved.hto);
  // New dates start on "Current custom month"; saved ones on their own answer.
  const openQuestion = () => setAsking({ general: askGeneral ? "current" : draft.repeat, hdfc: askHdfc ? "current" : draft.hrepeat });

  function pressSave() {
    if (draft.general === "custom" && (!draft.from || !draft.to)) return setError("Choose the From and To dates.");
    if (info.hdfc && draft.hdfc === "custom" && (!draft.hfrom || !draft.hto)) return setError("Choose the HDFC From and To dates.");
    if (askGeneral || askHdfc) {
      setError(null);
      return openQuestion();
    }
    void save({ general: draft.repeat, hdfc: draft.hrepeat });
  }

  async function save(repeat: { general: DateRepeat; hdfc: DateRepeat }) {
    setSaving(true);
    setError(null);
    // Dates are kept only for the choices that use them. The ones that move are counted from this month.
    const value: DateDefaults[DatePage] = {
      ...draft,
      ...(draft.general === "custom" ? { repeat: repeat.general, anchor: repeat.general === "always" ? "" : month } : { from: "", to: "", repeat: "always", anchor: "" }),
      ...(draft.hdfc === "custom" ? { hrepeat: repeat.hdfc, hanchor: repeat.hdfc === "always" ? "" : month } : { hfrom: "", hto: "", hrepeat: "always", hanchor: "" }),
    };
    const result = await actions.save({ section: "dates", value: { ...dates, [page]: value }, scope: "quick-entry" });
    setSaving(false);
    setAsking(null);
    if (!result.ok) return setError(result.error);
    setDraft(asOfDay(result.settings.dates[page], today));
    onSaved(result.settings);
    toast.success(`${info.label} will now open on ${GENERAL_LABEL[value.general].toLowerCase()}.`);
  }

  const row = "flex flex-col gap-1.5 text-sm font-medium sm:flex-row sm:items-center sm:justify-between";
  return (
    <Card>
      <CardHeader>
        <CardTitle>Default dates</CardTitle>
        <CardDescription>What {info.label} shows when it opens. Saved to your account, so it stays after a refresh, on other devices and after you sign in again. The ‹ › arrows, Month, Dates and All time on the page still change it for the moment.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <div className={row}>
            Date filter
            <ChoiceControl label="Date filter" choices={(Object.keys(GENERAL_LABEL) as GeneralDateDefault[]).map((v) => ({ value: v, label: page === "creditPortal" && v === "month" ? "Current month (HDFC: cycle)" : GENERAL_LABEL[v] }))} value={draft.general} onChange={(general) => setDraft({ ...draft, general })} />
          </div>
          {draft.general === "custom" ? (
            <div className={row}>
              <span className="text-muted-foreground">From and To</span>
              <DateRangePicker from={draft.from} to={draft.to} ariaLabel={`${info.label} default From and To dates`} className="w-full sm:w-80" onChange={(r) => setDraft({ ...draft, from: r.from, to: r.to })} />
            </div>
          ) : null}
          {customGeneral && !askGeneral ? (
            <RepeatNote repeat={draft.repeat} onChange={openQuestion} />
          ) : null}
        </div>
        {info.hdfc ? (
          <div className="space-y-2">
            <div className={row}>
              HDFC statement date
              <ChoiceControl label="HDFC statement date" choices={(Object.keys(HDFC_LABEL) as HdfcDateDefault[]).map((v) => ({ value: v, label: HDFC_LABEL[v] }))} value={draft.hdfc} onChange={(hdfc) => setDraft({ ...draft, hdfc })} />
            </div>
            {draft.hdfc === "custom" ? (
              <div className={row}>
                <span className="text-muted-foreground">HDFC From and To</span>
                <DateRangePicker from={draft.hfrom} to={draft.hto} ariaLabel={`${info.label} default HDFC From and To dates`} className="w-full sm:w-80" onChange={(r) => setDraft({ ...draft, hfrom: r.from, hto: r.to })} />
              </div>
            ) : null}
            {customHdfc && !askHdfc ? (
              <RepeatNote repeat={draft.hrepeat} onChange={openQuestion} />
            ) : null}
          </div>
        ) : null}
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        <button type="button" onClick={pressSave} disabled={!dirty || saving} className="h-10 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground outline-none hover:bg-primary/90 focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50">
          {saving ? "Saving…" : "Save default dates"}
        </button>
        <Dialog open={asking !== null} onOpenChange={(open) => !open && !saving && setAsking(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Use these dates always, or change them every month?</DialogTitle>
              <DialogDescription>Every month moves the dates to match the month, so you set them only once.</DialogDescription>
            </DialogHeader>
            {asking ? (
              <div className="space-y-5">
                {customGeneral ? <RepeatChoice label={info.hdfc ? "Date filter" : ""} from={draft.from} to={draft.to} value={asking.general} onChange={(general) => setAsking({ ...asking, general })} /> : null}
                {customHdfc ? <RepeatChoice label="HDFC statement date" from={draft.hfrom} to={draft.hto} value={asking.hdfc} onChange={(hdfc) => setAsking({ ...asking, hdfc })} /> : null}
              </div>
            ) : null}
            <DialogFooter>
              <Button type="button" variant="outline" disabled={saving} onClick={() => setAsking(null)}>
                Cancel
              </Button>
              <Button type="button" disabled={saving} onClick={() => asking && void save(asking)}>
                {saving ? "Saving…" : "Save"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  );
}

/** What saved custom dates do as months pass, with a way to change it. */
function RepeatNote({ repeat, onChange }: { repeat: DateRepeat; onChange: () => void }) {
  return (
    <p className="text-xs text-muted-foreground sm:text-right">
      {repeat === "monthly" ? "Changes every month." : repeat === "current" ? "Current custom month: moves on when it ends." : "Always these dates."}{" "}
      <button type="button" onClick={onChange} className="font-medium text-foreground underline underline-offset-4">
        Change
      </button>
    </p>
  );
}

/** Always the same dates, or moved on every month: each answer shows the dates it gives. */
function RepeatChoice({ label, from, to, value, onChange }: { label: string; from: string; to: string; value: DateRepeat; onChange: (v: DateRepeat) => void }) {
  const nextMonth = moveRangeByMonths(from, to, 1);
  const choices: { value: DateRepeat; title: string; text: string }[] = [
    { value: "always", title: "Always these dates", text: `Every month shows ${rangeText({ from, to })}.` },
    { value: "current", title: "Current custom month", text: `${rangeText({ from, to })} until ${formatLongDate(to)} is over, then ${rangeText(nextMonth)}, and so on.` },
    { value: "monthly", title: "Every month", text: `This month ${rangeText({ from, to })}, next month ${rangeText(nextMonth)}.` },
  ];
  return (
    <fieldset className="space-y-2">
      <legend className={cn("text-sm font-medium", !label && "sr-only")}>{label || "Custom dates"}</legend>
      {choices.map((c) => (
        <label key={c.value} className={cn("flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm has-focus-visible:ring-3 has-focus-visible:ring-ring/50", value === c.value && "border-primary bg-primary/5")}>
          <input type="radio" name={`repeat-${label}`} checked={value === c.value} onChange={() => onChange(c.value)} className="mt-0.5 size-4 accent-primary outline-none" />
          <span>
            <span className="block font-medium">{c.title}</span>
            <span className="block text-xs text-muted-foreground">{c.text}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

const PAGE_NOTES: Record<string, { text: string; links: { href: string; label: string }[] }> = {
  food: { text: "Food items, their prices and the default price of Tiffin, Lunch and Dinner. A typed word finds an item by part of its name (Fish finds Fish Gravy).", links: [{ href: "/food/settings", label: "Open food items and prices" }] },
  shopping: { text: "Shopping platforms (D Mart, AP Supermarket and any you add). Choose a platform on the Shopping Records page, then use its menu to rename or delete it, or pick + New Shopping Platform. Each one appears in Quick Entry under Shopping Portals.", links: [{ href: "/shopping", label: "Open Shopping Records" }] },
  "credit-portal": { text: "Credit portals (HDFC, Slice, Amazon Pay Later, Flipkart Pay Later and any you add), with their card information. Use the portal list and Card Information on the Credit Portal page.", links: [{ href: "/credit-cards", label: "Open Credit Portal" }] },
  "monthly-due": { text: "My Due counts everything recorded for the person in your recipient list who has your profile name (General, Profile). Monthly expenses and bills are added on the Monthly Due page, inside their own rows.", links: [{ href: "/monthly-due", label: "Open Monthly Due" }] },
};

/** Pages whose settings live on the page itself: what they are, and a link straight there. Debt Management opens its own section here. */
function PageSettingsCard({ page, onOpenDebt }: { page: SettingsPage; onOpenDebt: () => void }) {
  const title = SETTINGS_PAGES.find((p) => p.id === page)?.label;
  if (page === "debt") {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          <CardDescription>Which columns show, which people are listed, whether settled people are hidden and the default debt percentage. The Debt section is shared with Quick Entry.</CardDescription>
        </CardHeader>
        <CardContent>
          <button type="button" onClick={onOpenDebt} className="text-sm font-medium underline underline-offset-4">
            Open the Debt section
          </button>
        </CardContent>
      </Card>
    );
  }
  const note = PAGE_NOTES[page];
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{note?.text ?? "Nothing to set up here yet."}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-4">
        {note?.links.map((l) => (
          <a key={l.href} href={l.href} className="text-sm font-medium underline underline-offset-4">
            {l.label}
          </a>
        ))}
      </CardContent>
    </Card>
  );
}
