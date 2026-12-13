"use client";

import { SearchSelect } from "@/components/shared/search-select";
import { SaveBar, SectionCard, useSection, type SettingsFormActions } from "@/features/quick-pay/components/settings-sections";
import type { QuickPaySettingsData } from "@/features/quick-pay/settings-model";
import { CHART_VIEWS, CHART_VIEW_LABEL, DASHBOARD_PERIODS, DASHBOARD_PERIOD_LABEL, MONTH_BASES, MONTH_BASIS_LABEL, type ChartView, type DashboardPeriodKind, type MonthBasis } from "../model";

/** Settings > Dashboard: what Monthly means, the period the Dashboard opens on, and what its chart shows first. */
export function DashboardSettingsSection({ settings, actions, onSaved }: { settings: QuickPaySettingsData["dashboard"]; actions: SettingsFormActions; onSaved: (s: QuickPaySettingsData) => void }) {
  const { draft, setDraft, saving, error, dirty, save, reset } = useSection("dashboard", settings, actions, onSaved);
  return (
    <SectionCard title="Dashboard" description="The Dashboard has one date filter. Choose what it opens on; the choice on the page itself still wins while you are there." footer={<SaveBar dirty={dirty} saving={saving} error={error} onSave={save} onReset={reset} />}>
      <div className="space-y-5">
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Monthly means</legend>
          {MONTH_BASES.map((b) => (
            <label key={b} className="flex cursor-pointer items-center gap-2 text-sm">
              <input type="radio" name="month-basis" checked={draft.monthBasis === b} onChange={() => setDraft({ ...draft, monthBasis: b as MonthBasis })} className="size-4 accent-primary" />
              {MONTH_BASIS_LABEL[b]}
            </label>
          ))}
        </fieldset>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Opens on</legend>
          <div className="flex flex-wrap gap-2">
            {DASHBOARD_PERIODS.map((p) => (
              <label key={p} className="flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm has-checked:border-primary has-checked:bg-primary/10">
                <input type="radio" name="period" checked={draft.period === p} onChange={() => setDraft({ ...draft, period: p as DashboardPeriodKind })} className="size-4 accent-primary" />
                {DASHBOARD_PERIOD_LABEL[p]}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="block space-y-1.5 text-sm">
          <span className="font-medium">The Spending chart shows first</span>
          <SearchSelect value={draft.chart} onChange={(e) => setDraft({ ...draft, chart: e.target.value as ChartView })} className="h-9 w-full max-w-xs rounded-lg border border-input bg-background px-2">
            {CHART_VIEWS.map((v) => (
              <option key={v} value={v}>
                {CHART_VIEW_LABEL[v]}
              </option>
            ))}
          </SearchSelect>
        </label>
      </div>
    </SectionCard>
  );
}
