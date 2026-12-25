"use client";

import { Flame, Loader2, Moon, PiggyBank, Settings2, Sprout } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { DatePicker } from "@/components/shared/date-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Stat } from "@/features/life/components/fields";
import { WEEKDAY_SHORT, formatDay, formatDuration, formatTime, weekdayOf } from "@/features/life/dates";
import { formatINR } from "@/lib/finance";
import { cn } from "@/lib/utils";
import type { saveScrollDayAction } from "../actions";
import { dayStreak, scrollStreak, scrollWeek, underLimit, type ScrollData, type ScrollSettings } from "../model";

const SETTINGS_HREF = "/quick-pay/settings?page=scroll";
const days = (n: number, what = "day") => `${n} ${what}${n === 1 ? "" : "s"}`;

/** "Scroll time" on the Challenges page: type in today's minutes, see them against the limit, the streak and the week. */
export function ScrollPanel({ today, settings, initial, save }: { today: string; settings: ScrollSettings; initial: ScrollData; save: typeof saveScrollDayAction }) {
  const [data, setData] = useState(initial);
  const [date, setDate] = useState(today);
  const minutesOn = (d: string, from = data) => from.days.find((x) => x.date === d)?.minutes;
  const [text, setText] = useState(String(minutesOn(today, initial) ?? ""));
  const [busy, setBusy] = useState(false);

  const day = data.days.find((d) => d.date === date) ?? null;
  const limit = day && date !== today ? day.limitMinutes : settings.limitMinutes;
  const over = day ? day.minutes > limit : false;
  const streak = scrollStreak(data.days, today);
  const bed = dayStreak(new Set(data.onTime), new Set(data.late), today);
  const week = scrollWeek(data.days, date);

  function choose(d: string) {
    if (!d || d > today) return;
    setDate(d);
    setText(String(minutesOn(d) ?? ""));
  }

  async function submit(minutes: number | null) {
    setBusy(true);
    const r = await save({ date, minutes });
    setBusy(false);
    if (!r.ok) return void toast.error(r.error);
    setData(r.data);
    if (minutes === null) setText("");
    const goal = r.data.goal?.name ?? "your savings goal";
    if (r.rewardPaise > 0) toast.success(`Saved. ${formatINR(r.rewardPaise)} added to ${goal}.`);
    else if (r.rewardPaise < 0) toast.success(`Saved. ${formatINR(-r.rewardPaise)} taken back from ${goal}.`);
    else toast.success("Saved.");
  }

  return (
    <section aria-labelledby="scroll-time" className="mb-6 rounded-2xl border bg-card p-4">
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 id="scroll-time" className="text-base font-semibold">
          Scroll time
        </h2>
        <span className="flex items-center gap-1 text-sm text-muted-foreground">
          <Flame className={cn("size-4", streak > 0 && "text-amber-600")} aria-hidden /> {streak > 0 ? `${days(streak)} under the limit` : "No streak yet"}
        </span>
        <Link href={SETTINGS_HREF} className="ml-auto flex items-center gap-1 text-xs font-medium text-primary underline-offset-4 hover:underline">
          <Settings2 className="size-3.5" aria-hidden /> Limit, check-ins and rewards
        </Link>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-4">
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!/^\d{1,4}$/.test(text.trim())) return void toast.error("Type the minutes as a number.");
              void submit(Number(text));
            }}
          >
            <div className="space-y-1">
              <span className="block text-xs font-medium text-muted-foreground">Day</span>
              <DatePicker value={date} onChange={choose} max={today} ariaLabel="Day of the scroll time" />
            </div>
            <label className="space-y-1">
              <span className="block text-xs font-medium text-muted-foreground">Minutes scrolled</span>
              <Input inputMode="numeric" value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. 45" className="w-28 text-base sm:text-sm" />
            </label>
            <Button type="submit" disabled={busy}>
              {busy ? <Loader2 className="animate-spin" /> : null} Save
            </Button>
            {day ? (
              <Button type="button" variant="ghost" disabled={busy} onClick={() => void submit(null)}>
                Clear
              </Button>
            ) : null}
          </form>
          <div className="space-y-1.5">
            <div className="h-3 overflow-hidden rounded-full bg-muted" role="img" aria-label={day ? `${day.minutes} of ${limit} minutes` : `Nothing typed in, limit ${limit} minutes`}>
              <div className={cn("h-full rounded-full", over ? "bg-red-500" : "bg-emerald-500")} style={{ width: `${day ? Math.min(100, limit > 0 ? (day.minutes / limit) * 100 : day.minutes > 0 ? 100 : 0) : 0}%` }} />
            </div>
            <p className="text-sm text-muted-foreground">
              {day ? (
                <>
                  <span className={cn("font-semibold", over ? "text-red-600" : "text-emerald-700 dark:text-emerald-400")}>{formatDuration(day.minutes)}</span> of {formatDuration(limit)}. {over ? `${formatDuration(day.minutes - limit)} over.` : `${formatDuration(limit - day.minutes)} left.`}
                </>
              ) : (
                `Your limit is ${formatDuration(limit)}. Your phone's Digital Wellbeing or Screen Time shows the minutes.`
              )}
            </p>
          </div>
        </div>
        <WeekChart week={week} selected={date} limit={settings.limitMinutes} today={today} onPick={choose} />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Stat
          label="Did something else instead"
          value={
            <span className="flex items-center gap-1.5">
              <Sprout className="size-4 text-emerald-600" aria-hidden /> {data.swapsThisWeek} this week
            </span>
          }
          hint={settings.checkins.enabled ? `${data.swapsTotal} in all. Check-ins at ${settings.checkins.times.map(formatTime).join(", ")}` : "Check-ins are off. Turn them on in Settings."}
        />
        <Stat
          label="Phone down on time"
          value={
            <span className="flex items-center gap-1.5">
              <Moon className="size-4 text-indigo-500" aria-hidden /> {settings.windDown.enabled ? days(bed, "night") : "Off"}
            </span>
          }
          hint={settings.windDown.enabled ? `In bed by ${formatTime(settings.windDown.time)}, from Sleep Tracker` : "Set a phone-down time in Settings."}
        />
        <Stat
          label="Earned for scrolling less"
          value={
            <span className="flex items-center gap-1.5">
              <PiggyBank className="size-4 text-pink-500" aria-hidden /> {formatINR(data.rewardPaise)}
            </span>
          }
          hint={data.goal ? `${formatINR(settings.rewards.amountPaise)} at a time to ${data.goal.name}` : "Choose a savings goal in Settings to start."}
        />
      </div>
    </section>
  );
}

/** Seven bars, Monday to Sunday, with the limit as a line. Tapping a day chooses it. */
function WeekChart({ week, selected, limit, today, onPick }: { week: ReturnType<typeof scrollWeek>; selected: string; limit: number; today: string; onPick: (d: string) => void }) {
  const top = Math.max(limit * 1.25, ...week.days.map((d) => d.day?.minutes ?? 0), 10);
  const diff = week.averageMinutes !== null && week.previousMinutes !== null ? week.averageMinutes - week.previousMinutes : null;
  return (
    <div>
      <p className="mb-2 text-xs text-muted-foreground">
        {week.averageMinutes === null ? "Nothing typed in this week." : `${formatDuration(week.averageMinutes)} a day on average`}
        {diff === null ? "" : diff === 0 ? ", the same as the week before." : `, ${formatDuration(Math.abs(diff))} ${diff < 0 ? "less" : "more"} than the week before.`}
      </p>
      <div className="relative">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 z-10 border-t border-dashed border-foreground/40" style={{ top: `${(1 - limit / top) * 7}rem` }}>
          <span className="absolute right-0 bottom-0 text-[10px] text-muted-foreground">limit {formatDuration(limit)}</span>
        </div>
        <ul className="grid grid-cols-7 gap-1.5" aria-label="Scroll time this week">
          {week.days.map(({ date, day }) => (
            <li key={date}>
              <button type="button" disabled={date > today} aria-pressed={date === selected} aria-label={`${formatDay(date, false)}: ${day ? `${day.minutes} minutes, ${underLimit(day) ? "under" : "over"} the limit` : "nothing typed in"}`} onClick={() => onPick(date)} className="group w-full rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50">
                <span className="flex h-28 items-end justify-center">
                  <span className={cn("w-full max-w-9 rounded-t-md transition-colors", day ? (underLimit(day) ? "bg-emerald-500 group-hover:bg-emerald-600" : "bg-red-500 group-hover:bg-red-600") : "bg-muted")} style={{ height: day ? `max(4px, ${(day.minutes / top) * 100}%)` : "4px" }} />
                </span>
                <span className={cn("mt-1 block text-center text-[11px]", date === selected ? "font-semibold text-foreground" : "text-muted-foreground")}>{WEEKDAY_SHORT[weekdayOf(date)]}</span>
                <span className="block text-center text-[10px] whitespace-nowrap text-muted-foreground tabular-nums sm:text-[11px]">{day ? formatDuration(day.minutes) : "–"}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
