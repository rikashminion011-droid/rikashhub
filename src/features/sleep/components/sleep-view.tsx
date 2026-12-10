"use client";

import { ChevronDown, ChevronLeft, ChevronRight, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/option-dialogs";
import { Button } from "@/components/ui/button";
import { formatDay, formatMonth, formatTime } from "@/features/life/dates";
import { istTimeOf } from "@/features/quick-pay/datetime";
import { cn } from "@/lib/utils";
import { STATUS, addDaysTo, formatDuration, shortDuration, sleepStatus } from "../model";
import type { HistoryDay, HistoryNight, HistorySummary } from "../server/history";

/** The seven bars use the same scale: 12 hours is a full-height bar. */
const CHART_MAX_MINUTES = 12 * 60;
const clock = (iso: string | null) => (iso ? formatTime(istTimeOf(new Date(iso))) : "—");
const shiftMonth = (month: string, by: number) => {
  const d = new Date(`${month}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + by);
  return d.toISOString().slice(0, 7);
};

export interface SleepViewActions {
  removeSession: (raw: { id: string }) => Promise<{ ok: true } | { ok: false; error: string }>;
  removeNight: (raw: { eventIds: string[] }) => Promise<{ ok: true } | { ok: false; error: string }>;
}

/**
 * Sleep History and the week. Every night is listed whichever way it was recorded (the action buttons or Good Night / I Woke
 * Up), month by month with ◀ ▶, each with its times, sleep, time in bed, wake-ups and how it felt. The week chart and the
 * figures come from the same nights.
 */
export function SleepView({ today, month, week, weekSummary, nights, monthSummary, last, actions }: { today: string; month: string; week: { monday: string; days: HistoryDay[] }; weekSummary: HistorySummary; nights: HistoryNight[]; monthSummary: HistorySummary; last: HistoryNight | null; actions: SleepViewActions }) {
  const router = useRouter();
  const [deleting, setDeleting] = useState<HistoryNight | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const prevWeek = addDaysTo(week.monday, -7);
  const nextWeek = addDaysTo(week.monday, 7);
  const thisWeek = week.monday <= today && today < nextWeek;
  const thisMonth = month >= today.slice(0, 7);
  const href = (p: { week?: string; month?: string }) => `/sleep?week=${p.week ?? week.monday}&month=${p.month ?? month}`;

  const stat = (label: string, value: string, tone?: string) => (
    <div className="rounded-xl border bg-card px-3 py-2.5">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn("text-base font-semibold tabular-nums", tone)}>{value}</p>
    </div>
  );
  const dur = (m: number | null) => (m === null ? "No Record" : formatDuration(m));
  const tone = (m: number | null) => (m === null ? undefined : STATUS[sleepStatus(m)].text);
  const arrow = "flex size-9 shrink-0 items-center justify-center rounded-lg border border-input hover:bg-muted";

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      {/* Last night: first on a phone */}
      <section className="rounded-xl border bg-card px-4 py-3 lg:col-start-2 lg:row-start-1" aria-label="Last night">
        <p className="text-xs text-muted-foreground">Last night{last ? ` · ${formatDay(last.date, false)}` : ""}</p>
        <p className={cn("text-2xl font-semibold tabular-nums", tone(last?.asleepMinutes ?? null))}>{last ? formatDuration(last.asleepMinutes) : "No Record"}</p>
        {last ? (
          <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className={cn("rounded-md px-2 py-0.5 font-medium", STATUS[last.status].soft)}>{STATUS[last.status].label}</span>
            <span>
              {clock(last.asleepAt ?? last.bedAt)} → {clock(last.wakeAt ?? last.upAt)}
            </span>
          </p>
        ) : null}
      </section>

      {/* The week */}
      <section className="min-w-0 space-y-3 lg:col-start-2 lg:row-start-2" aria-label="This week">
        <div className="grid grid-cols-2 gap-2">
          {stat("Weekly average", dur(weekSummary.averageMinutes), tone(weekSummary.averageMinutes))}
          {stat("Total this week", weekSummary.nights ? formatDuration(weekSummary.totalMinutes) : "No Record")}
          {stat("Longest", dur(weekSummary.longestMinutes), tone(weekSummary.longestMinutes))}
          {stat("Shortest", dur(weekSummary.shortestMinutes), tone(weekSummary.shortestMinutes))}
        </div>
        <div className="space-y-3 rounded-xl border bg-card p-3">
          <div className="flex items-center justify-between gap-2">
            <Link href={href({ week: prevWeek })} aria-label="Previous week" scroll={false} className={arrow}>
              <ChevronLeft className="size-4" />
            </Link>
            <p className="text-sm font-semibold tabular-nums">
              {formatDay(week.monday, false)} – {formatDay(addDaysTo(week.monday, 6))}
            </p>
            <Link href={href({ week: nextWeek })} aria-label="Next week" scroll={false} className={cn(arrow, thisWeek && "pointer-events-none opacity-40")} aria-disabled={thisWeek}>
              <ChevronRight className="size-4" />
            </Link>
          </div>
          <ul className="grid grid-cols-7 items-end gap-1.5" aria-label="Sleep each day, Monday to Sunday">
            {week.days.map((d) => (
              <li key={d.date} className="flex min-w-0 flex-col items-center gap-1" title={d.minutes === null ? "No Record" : `${formatDuration(d.minutes)} · ${STATUS[d.status!].label}`}>
                <span className={cn("text-[10px] leading-tight font-semibold tabular-nums", d.status ? STATUS[d.status].text : "text-muted-foreground")}>{d.minutes === null ? "" : shortDuration(d.minutes)}</span>
                <div className="flex h-28 w-full items-end rounded-md bg-muted/60">
                  {d.minutes === null ? null : <div className={cn("w-full rounded-md", STATUS[d.status!].bar)} style={{ height: `${Math.max(6, Math.min(100, (d.minutes / CHART_MAX_MINUTES) * 100))}%` }} />}
                </div>
                <span className="text-[11px] font-medium">{formatDay(d.date, false).slice(0, 3)}</span>
              </li>
            ))}
          </ul>
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[11px]" aria-label="Colours">
            {(["INSUFFICIENT", "NORMAL", "OVERTIME"] as const).map((s) => (
              <li key={s} className="flex items-center gap-1.5">
                <span className={cn("size-2.5 rounded-sm", STATUS[s].bar)} aria-hidden />
                {s === "INSUFFICIENT" ? "Below 7 hours" : s === "NORMAL" ? "7–8 hours" : "Above 8 hours"}
              </li>
            ))}
          </ul>
          <p className="text-[11px] text-muted-foreground">Targets for reporting, not medical advice. A night counts on the morning you woke up.</p>
        </div>
      </section>

      {/* History, month by month */}
      <section className="min-w-0 space-y-3 lg:col-start-1 lg:row-span-2 lg:row-start-1" aria-label="Sleep history">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="mr-auto text-sm font-semibold">Sleep history</h2>
          <Link href={href({ month: shiftMonth(month, -1) })} aria-label="Previous month" scroll={false} className={arrow}>
            <ChevronLeft className="size-4" />
          </Link>
          <span className="min-w-24 text-center text-sm font-semibold">{formatMonth(month)}</span>
          <Link href={href({ month: shiftMonth(month, 1) })} aria-label="Next month" scroll={false} className={cn(arrow, thisMonth && "pointer-events-none opacity-40")} aria-disabled={thisMonth}>
            <ChevronRight className="size-4" />
          </Link>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {stat("Nights recorded", String(monthSummary.nights))}
          {stat("Average sleep", dur(monthSummary.averageMinutes), tone(monthSummary.averageMinutes))}
          {stat("Usual bedtime", monthSummary.averageBedtime ? formatTime(monthSummary.averageBedtime) : "—")}
          {stat("Usual wake-up", monthSummary.averageWake ? formatTime(monthSummary.averageWake) : "—")}
        </div>
        {monthSummary.nights > 0 ? (
          <p className="text-xs text-muted-foreground">
            {monthSummary.onTarget} of {monthSummary.nights} nights were 7–8 hours. Longest {dur(monthSummary.longestMinutes)}, shortest {dur(monthSummary.shortestMinutes)}.
          </p>
        ) : null}

        {nights.length === 0 ? (
          <p className="rounded-xl border border-dashed py-10 text-center text-sm text-muted-foreground">No nights recorded in {formatMonth(month)}. Use the sleep actions above, or Good Night in Quick Entry.</p>
        ) : (
          <ul className="space-y-2">
            {nights.map((n) => {
              const expanded = open === n.key;
              return (
                <li key={n.key} className="rounded-xl border bg-card">
                  <div className="flex items-start gap-2 p-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="text-sm font-semibold">{formatDay(n.date)}</span>
                        <span className={cn("rounded-md px-2 py-0.5 text-xs font-medium", STATUS[n.status].soft)}>{STATUS[n.status].label}</span>
                        {n.estimated ? <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">counted from bedtime</span> : null}
                      </div>
                      <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                        <span className={cn("text-lg font-semibold tabular-nums", STATUS[n.status].text)}>{formatDuration(n.asleepMinutes)}</span>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {clock(n.asleepAt ?? n.bedAt)} → {clock(n.wakeAt ?? n.upAt)}
                        </span>
                      </div>
                      <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs sm:grid-cols-4">
                        <Detail k="Went to bed" v={clock(n.bedAt)} />
                        <Detail k="Fell asleep" v={n.estimated ? "not pressed" : clock(n.asleepAt)} />
                        <Detail k="Woke up" v={clock(n.wakeAt)} />
                        <Detail k="Out of bed" v={clock(n.upAt)} />
                        <Detail k="In bed" v={formatDuration(n.inBedMinutes)} />
                        <Detail k="Fell asleep after" v={n.latencyMinutes === null ? "—" : formatDuration(n.latencyMinutes)} />
                        <Detail k="Woke in the night" v={n.awakenings ? `${n.awakenings}× · ${formatDuration(n.awakeMinutes)}` : "No"} />
                        <Detail k="Efficiency" v={n.efficiency === null ? "—" : `${n.efficiency}%`} />
                        {n.quality !== null || n.mood ? <Detail k="How it felt" v={[n.quality !== null ? `${"★".repeat(n.quality)}` : "", n.mood ?? ""].filter(Boolean).join(" · ")} /> : null}
                        <Detail k="Recorded with" v={n.source === "actions" ? "Sleep actions" : "Good Night button"} />
                      </dl>
                    </div>
                    <div className="flex shrink-0 flex-col items-center gap-1">
                      <Button variant="ghost" size="icon-sm" aria-label={`Delete the night of ${formatDay(n.date)}`} onClick={() => setDeleting(n)} className="text-muted-foreground hover:text-destructive">
                        <Trash2 />
                      </Button>
                      {n.events.length ? (
                        <Button variant="ghost" size="icon-sm" aria-expanded={expanded} aria-label={expanded ? "Hide the presses" : "Show the presses"} onClick={() => setOpen(expanded ? null : n.key)}>
                          <ChevronDown className={cn("transition-transform", expanded && "rotate-180")} />
                        </Button>
                      ) : null}
                    </div>
                  </div>
                  {expanded && n.events.length ? (
                    <ul className="divide-y border-t text-sm">
                      {n.events.map((e) => (
                        <li key={e.id} className="flex items-center gap-2 px-3 py-1.5">
                          <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: e.color }} aria-hidden />
                          <span className="w-20 tabular-nums text-muted-foreground">{clock(e.at)}</span>
                          <span className="min-w-0 flex-1 truncate">{e.name}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete this night?"
        description={deleting ? `${formatDuration(deleting.asleepMinutes)}, the morning of ${formatDay(deleting.date)}. ${deleting.source === "actions" ? `Its ${deleting.events.length} presses are deleted. ` : ""}The figures are worked out again.` : ""}
        confirmLabel="Delete"
        onConfirm={async () => {
          if (!deleting) return null;
          const r = deleting.sessionId ? await actions.removeSession({ id: deleting.sessionId }) : await actions.removeNight({ eventIds: deleting.events.map((e) => e.id) });
          if (!r.ok) return r.error;
          toast.success("Night deleted.");
          router.refresh();
          return null;
        }}
      />
    </div>
  );
}

function Detail({ k, v }: { k: string; v: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground">{k}</dt>
      <dd className="truncate font-medium tabular-nums">{v}</dd>
    </div>
  );
}
