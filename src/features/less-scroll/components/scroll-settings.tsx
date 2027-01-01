"use client";

import { Plus, X } from "lucide-react";
import { useEffect, useState } from "react";
import { ChoiceControl } from "@/components/shared/choice-control";
import { SearchSelect } from "@/components/shared/search-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, selectClass } from "@/features/life/components/fields";
import { LabelListEditor, SettingCheck } from "@/features/life/components/label-list-editor";
import { NumberField } from "@/features/life/components/number-field";
import { SaveBar, SectionCard, useSection, type SettingsFormActions } from "@/features/quick-pay/components/settings-sections";
import type { QuickPaySettingsData } from "@/features/quick-pay/settings-model";
import { parseAmountInput } from "@/lib/finance";
import { rewardGoalsAction } from "../actions";
import { REWARD_RULES, REWARD_RULE_LABEL, type ScrollSettings } from "../model";

export function ScrollSettingsSection({ settings, actions, onSaved }: { settings: ScrollSettings; actions: SettingsFormActions; onSaved: (s: QuickPaySettingsData) => void }) {
  const { draft, setDraft, saving, error, dirty, save, reset } = useSection("scroll", settings, actions, onSaved);
  const [goals, setGoals] = useState<{ id: string; name: string }[] | null>(null);
  const [amount, setAmount] = useState(String(settings.rewards.amountPaise / 100));
  useEffect(() => {
    void rewardGoalsAction().then((r) => setGoals(r.ok ? r.goals : []));
  }, []);

  const { checkins, windDown, focus, rewards } = draft;
  const setTimes = (times: string[]) => setDraft({ ...draft, checkins: { ...checkins, times } });
  const shownAmount = (parseAmountInput(amount) ?? 0) === rewards.amountPaise ? amount : String(rewards.amountPaise / 100);

  return (
    <SectionCard title="Break and focus" description="When the Break page speaks up, the focus timer, check-ins, things to do instead, phone-down time and rewards." footer={<SaveBar dirty={dirty} saving={saving} error={error} onSave={save} onReset={reset} />}>
      <div className="flex flex-wrap gap-6">
        <Field label="Break: tell me after (minutes of play)" className="[&>span]:block">
          <NumberField label="Break: tell me after, in minutes" value={draft.breakMinutes} max={180} onChange={(breakMinutes) => setDraft({ ...draft, breakMinutes })} />
        </Field>
        <div className="space-y-1">
          <span className="block text-xs font-medium text-muted-foreground">Break: how to tell me</span>
          <ChoiceControl label="How Break tells me" value={draft.breakAlert} onChange={(breakAlert) => setDraft({ ...draft, breakAlert })} choices={[{ value: "POPUP" as const, label: "Pop-up (stop or play on)" }, { value: "NOTIFY" as const, label: "Notification only" }]} />
        </div>
        <Field label="Focus round (minutes)" className="[&>span]:block">
          <NumberField label="Focus round in minutes" value={focus.minutes} max={120} onChange={(minutes) => setDraft({ ...draft, focus: { ...focus, minutes } })} />
        </Field>
        <Field label="Break after a round (minutes)" className="[&>span]:block">
          <NumberField label="Break after a round in minutes" value={focus.rest} max={60} onChange={(rest) => setDraft({ ...draft, focus: { ...focus, rest } })} />
        </Field>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-semibold">Check-ins</p>
        <SettingCheck checked={checkins.enabled} onChange={(enabled) => setDraft({ ...draft, checkins: { ...checkins, enabled } })}>
          Ask &ldquo;What did you open your phone for?&rdquo; every day at
        </SettingCheck>
        <div className="flex flex-wrap items-center gap-2">
          {checkins.times.map((t, i) => (
            <span key={i} className="flex items-center gap-0.5">
              <Input type="time" aria-label={`Check-in time ${i + 1}`} value={t} onChange={(e) => setTimes(checkins.times.map((x, j) => (j === i ? e.target.value : x)))} className="w-32 text-base sm:text-sm" />
              {checkins.times.length > 1 ? (
                <Button type="button" size="icon-sm" variant="ghost" aria-label={`Remove check-in time ${i + 1}`} onClick={() => setTimes(checkins.times.filter((_, j) => j !== i))}>
                  <X />
                </Button>
              ) : null}
            </span>
          ))}
          {checkins.times.length < 8 ? (
            <Button type="button" size="sm" variant="outline" onClick={() => setTimes([...checkins.times, ["21:00", "13:00", "17:00", "19:00", "22:00", "08:00", "11:00", "15:00"].find((t) => !checkins.times.includes(t)) ?? "12:00"])}>
              <Plus /> Add a time
            </Button>
          ) : null}
        </div>
        <p className="text-xs text-muted-foreground">Check-ins pop up while My Hub is open.</p>
      </div>

      <LabelListEditor title="Things to do instead" items={draft.swaps} saved={settings.swaps} onChange={(swaps) => setDraft({ ...draft, swaps })} placeholder="e.g. Water the plants" colors={false} defaults={false} hint="A check-in suggests one of these at random. Tapping it counts as a win." />

      <div className="space-y-2">
        <p className="text-sm font-semibold">Night wind-down</p>
        <SettingCheck checked={windDown.enabled} onChange={(enabled) => setDraft({ ...draft, windDown: { ...windDown, enabled } })}>
          Put the phone down at a set time every night
        </SettingCheck>
        <div className="flex flex-wrap gap-6">
          <Field label="Phone down at" className="[&>span]:block">
            <Input type="time" value={windDown.time} onChange={(e) => setDraft({ ...draft, windDown: { ...windDown, time: e.target.value } })} className="w-32 text-base sm:text-sm" />
          </Field>
          <Field label="Remind me before (minutes)" className="[&>span]:block">
            <NumberField label="Remind me before, in minutes" value={windDown.remindBefore} max={180} onChange={(remindBefore) => setDraft({ ...draft, windDown: { ...windDown, remindBefore } })} />
          </Field>
          <Field label="Still on time if late by (minutes)" className="[&>span]:block">
            <NumberField label="Still on time if late by, in minutes" value={windDown.grace} max={120} onChange={(grace) => setDraft({ ...draft, windDown: { ...windDown, grace } })} />
          </Field>
        </div>
        <p className="text-xs text-muted-foreground">The streak compares this time with when Sleep Tracker says you went to bed.</p>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-semibold">Rewards</p>
        <div className="flex flex-wrap items-end gap-6">
          <Field label="Add money to" className="w-60">
            <SearchSelect aria-label="Savings goal for rewards" value={rewards.goalId ?? ""} onChange={(e) => setDraft({ ...draft, rewards: { ...rewards, goalId: e.target.value || null } })} className={selectClass}>
              <option value="">No rewards</option>
              {(goals ?? []).map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </SearchSelect>
          </Field>
          <Field label="Amount (₹)" className="[&>span]:block">
            <Input
              inputMode="decimal"
              value={shownAmount}
              onChange={(e) => {
                setAmount(e.target.value);
                setDraft({ ...draft, rewards: { ...rewards, amountPaise: parseAmountInput(e.target.value) ?? 0 } });
              }}
              className="w-24 text-base sm:text-sm"
            />
          </Field>
          <div className="space-y-1">
            <span className="block text-xs font-medium text-muted-foreground">For each</span>
            <ChoiceControl label="Reward for" value={rewards.rule} onChange={(rule) => setDraft({ ...draft, rewards: { ...rewards, rule } })} choices={REWARD_RULES.map((r) => ({ value: r, label: REWARD_RULE_LABEL[r] }))} />
          </div>
        </div>
        <p className="text-xs text-muted-foreground">{goals?.length === 0 ? "You have no savings goals yet. Add one in My Savings first." : "A good day is one at or under your scroll limit; a focus hour is each full hour of finished focus rounds in a day. The amount is written into the goal in My Savings. It does not move money between your bank accounts."}</p>
      </div>
    </SectionCard>
  );
}
