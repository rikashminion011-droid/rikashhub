"use client";

import { ChoiceControl } from "@/components/shared/choice-control";
import { SortableList } from "@/components/shared/sortable-list";
import { SearchSelect } from "@/components/shared/search-select";
import { Button } from "@/components/ui/button";
import { SettingCheck } from "@/features/life/components/label-list-editor";
import { SaveBar, SectionCard, useSection, type SettingsFormActions } from "@/features/quick-pay/components/settings-sections";
import type { QuickPaySettingsData } from "@/features/quick-pay/settings-model";
import { CHART_VIEWS, CHART_VIEW_LABEL, DASHBOARD_PARTS, DASHBOARD_PART_LABEL, DASHBOARD_PERIODS, DASHBOARD_PERIOD_LABEL, DASHBOARD_TILES, DASHBOARD_TILE_LABEL, IN_COLOR, MONTH_BASES, MONTH_BASIS_LABEL, OUT_COLOR, PALETTE, dashboardParts, type ChartView, type DashboardPeriodKind, type MonthBasis } from "../model";

/** Settings > Dashboard: what it opens on, which parts show and in what order, how each chart is drawn, and the colours. */
export function DashboardSettingsSection({ settings, actions, onSaved }: { settings: QuickPaySettingsData["dashboard"]; actions: SettingsFormActions; onSaved: (s: QuickPaySettingsData) => void }) {
  const { draft, setDraft, saving, error, dirty, save, reset } = useSection("dashboard", settings, actions, onSaved);
  const order = dashboardParts(draft);
  const on = (p: (typeof DASHBOARD_PARTS)[number]) => !draft.hidden.includes(p);
  const charts = draft.charts;
  const setChart = (patch: Partial<typeof charts>) => setDraft({ ...draft, charts: { ...charts, ...patch } });
  const color = (label: string, value: string, onChange: (c: string) => void) => (
    <label key={label} className="flex items-center gap-2 text-sm">
      <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="size-8 cursor-pointer rounded border-0 bg-transparent" />
      {label}
    </label>
  );
  return (
    <SectionCard title="Dashboard" description="What the Dashboard opens on, what it shows and in which order, and how its charts look." footer={<SaveBar dirty={dirty} saving={saving} error={error} onSave={save} onReset={reset} />}>
      <div className="space-y-6">
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold">Monthly means</legend>
          {MONTH_BASES.map((b) => (
            <label key={b} className="flex cursor-pointer items-center gap-2 text-sm">
              <input type="radio" name="month-basis" checked={draft.monthBasis === b} onChange={() => setDraft({ ...draft, monthBasis: b as MonthBasis })} className="size-4 accent-primary" />
              {MONTH_BASIS_LABEL[b]}
            </label>
          ))}
        </fieldset>
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold">Opens on</legend>
          <div className="flex flex-wrap gap-2">
            {DASHBOARD_PERIODS.map((p) => (
              <label key={p} className="flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm has-checked:border-primary has-checked:bg-primary/10">
                <input type="radio" name="period" checked={draft.period === p} onChange={() => setDraft({ ...draft, period: p as DashboardPeriodKind })} className="size-4 accent-primary" />
                {DASHBOARD_PERIOD_LABEL[p]}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="space-y-3">
          <p className="text-sm font-semibold">What shows, and in which order</p>
          <SortableList items={order.map((id) => ({ id, label: DASHBOARD_PART_LABEL[id] + (on(id) ? "" : " (hidden)") }))} onChange={(ids) => setDraft({ ...draft, order: ids as typeof draft.order })} />
          <div className="grid gap-2 sm:grid-cols-2">
            {DASHBOARD_PARTS.map((p) => (
              <SettingCheck key={p} checked={on(p)} onChange={(v) => setDraft({ ...draft, hidden: v ? draft.hidden.filter((h) => h !== p) : [...draft.hidden, p] })}>
                {DASHBOARD_PART_LABEL[p]}
              </SettingCheck>
            ))}
          </div>
        </div>

        {on("bills") ? (
          <div className="space-y-2">
            <p className="text-sm font-semibold">Boxes in &quot;{DASHBOARD_PART_LABEL.bills}&quot;</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {DASHBOARD_TILES.map((t) => (
                <SettingCheck key={t} checked={!draft.hiddenTiles.includes(t)} onChange={(v) => setDraft({ ...draft, hiddenTiles: v ? draft.hiddenTiles.filter((h) => h !== t) : [...draft.hiddenTiles, t] })}>
                  {DASHBOARD_TILE_LABEL[t]}
                </SettingCheck>
              ))}
            </div>
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <p className="text-sm font-semibold">{DASHBOARD_PART_LABEL.money}</p>
            <ChoiceControl label={`Chart of ${DASHBOARD_PART_LABEL.money}`} value={charts.money} onChange={(money) => setChart({ money })} choices={[{ value: "ring", label: "Ring" }, { value: "bar", label: "Bar" }]} />
          </div>
          <div className="space-y-1.5">
            <p className="text-sm font-semibold">{DASHBOARD_PART_LABEL.banks}</p>
            <ChoiceControl label={`Chart of ${DASHBOARD_PART_LABEL.banks}`} value={charts.banks} onChange={(banks) => setChart({ banks })} choices={[{ value: "ring", label: "Ring" }, { value: "bar", label: "Bar" }, { value: "list", label: "List only" }]} />
          </div>
          <div className="space-y-1.5">
            <p className="text-sm font-semibold">{DASHBOARD_PART_LABEL.spending}</p>
            <ChoiceControl label={`Chart of ${DASHBOARD_PART_LABEL.spending}`} value={charts.spending} onChange={(spending) => setChart({ spending })} choices={[{ value: "bars", label: "Upright bars" }, { value: "rows", label: "Lying bars" }, { value: "line", label: "Line" }]} />
          </div>
          <div className="space-y-1.5">
            <p className="text-sm font-semibold">{DASHBOARD_PART_LABEL.months}</p>
            <ChoiceControl label={`Chart of ${DASHBOARD_PART_LABEL.months}`} value={charts.months} onChange={(months) => setChart({ months })} choices={[{ value: "bars", label: "Bars" }, { value: "line", label: "Lines" }]} />
          </div>
          <label className="block space-y-1.5 text-sm">
            <span className="font-semibold">The Spending chart shows first</span>
            <SearchSelect value={draft.chart} onChange={(e) => setDraft({ ...draft, chart: e.target.value as ChartView })} className="h-9 w-full rounded-lg border border-input bg-background px-2">
              {CHART_VIEWS.map((v) => (
                <option key={v} value={v}>
                  {CHART_VIEW_LABEL[v]}
                </option>
              ))}
            </SearchSelect>
          </label>
        </div>

        <div className="space-y-3">
          <p className="text-sm font-semibold">Colours</p>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {color("Money in", draft.inColor, (inColor) => setDraft({ ...draft, inColor }))}
            {color("Money out", draft.outColor, (outColor) => setDraft({ ...draft, outColor }))}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-2">{draft.palette.map((c, i) => color(`Bank ${i + 1}`, c, (next) => setDraft({ ...draft, palette: draft.palette.map((x, n) => (n === i ? next : x)) })))}</div>
          <Button type="button" size="sm" variant="outline" onClick={() => setDraft({ ...draft, inColor: IN_COLOR, outColor: OUT_COLOR, palette: [...PALETTE] })}>
            Use the built-in colours
          </Button>
        </div>
      </div>
    </SectionCard>
  );
}
