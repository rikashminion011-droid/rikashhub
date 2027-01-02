"use client";

import { Pause, Play, Plus } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { SectionCard } from "@/features/quick-pay/components/settings-sections";
import { cn } from "@/lib/utils";
import { addPhoneWidget, canAddPhoneWidget, type PhoneWidget } from "../phone";

const SIZES = [
  { w: 1, h: 1 },
  { w: 2, h: 1 },
  { w: 2, h: 2 },
  { w: 3, h: 2 },
  { w: 4, h: 2 },
  { w: 3, h: 3 },
  { w: 4, h: 3 },
  { w: 4, h: 4 },
] as const;
type Size = (typeof SIZES)[number];
const key = (s: Size) => `${s.w}x${s.h}`;
const CELL = { w: 62, h: 70 };

interface Line {
  name: string;
  amount: string;
}
interface Info {
  label: string;
  start: string;
  about: string;
  /** What each moment of the animation shows, and where the finger is (percent of the widget), or null when it is away. */
  steps: { say: string; finger: { x: number; y: number } | null }[];
}
const INFO: Record<PhoneWidget, Info> = {
  payment: {
    label: "Payment",
    start: "4x3",
    about: "Add a debit or credit, or save a usual payment with one tap.",
    steps: [
      { say: "Your usual payments wait on the home screen.", finger: null },
      { say: "Tap one to save it.", finger: { x: 25, y: 62 } },
      { say: "Saved. Undo is there for two minutes.", finger: null },
    ],
  },
  food: {
    label: "Food",
    start: "4x2",
    about: "Note tiffin, lunch or dinner.",
    steps: [
      { say: "Three meals, one tap each.", finger: null },
      { say: "Tap the meal, pick what you ate.", finger: { x: 50, y: 55 } },
      { say: "Saved with its price.", finger: null },
    ],
  },
  balance: {
    label: "Balances",
    start: "3x3",
    about: "What is in each bank account.",
    steps: [
      { say: "Amounts stay hidden.", finger: null },
      { say: "Tap to see them.", finger: { x: 50, y: 50 } },
      { say: "They hide again after 30 seconds.", finger: null },
    ],
  },
  savings: {
    label: "My Savings",
    start: "3x3",
    about: "How much is saved and how much is left.",
    steps: [
      { say: "Amounts stay hidden.", finger: null },
      { say: "Tap to see them.", finger: { x: 50, y: 50 } },
      { say: "Saved on top, each goal below.", finger: null },
    ],
  },
  due: {
    label: "Monthly Due",
    start: "3x3",
    about: "What is due this month and what will be left.",
    steps: [
      { say: "Amounts stay hidden.", finger: null },
      { say: "Tap to see them.", finger: { x: 50, y: 50 } },
      { say: "They hide again after 30 seconds.", finger: null },
    ],
  },
  sleep: {
    label: "Sleep",
    start: "4x2",
    about: "Record the night without opening the app.",
    steps: [
      { say: "The buttons that come next.", finger: null },
      { say: "Tap Need to Sleep, then confirm.", finger: { x: 25, y: 58 } },
      { say: "The timer runs.", finger: null },
    ],
  },
};
export const WIDGETS = Object.keys(INFO) as PhoneWidget[];

const noChange = () => () => {};

/** One widget at the chosen size on a phone's home screen, playing how it is used; in the phone app it can be added from here. */
export function WidgetStudio({ kind, lines, children }: { kind: PhoneWidget; /** Names to show on it, such as the chosen accounts. */ lines?: string[]; children?: React.ReactNode }) {
  const info = INFO[kind];
  const [size, setSize] = useState<Size>(SIZES.find((s) => key(s) === info.start)!);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(true);
  const canAdd = useSyncExternalStore(noChange, canAddPhoneWidget, () => false);
  useEffect(() => {
    if (!playing || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(() => setStep((s) => (s + 1) % 3), 2200);
    return () => clearInterval(timer);
  }, [playing]);
  const now = info.steps[step]!;

  return (
    <SectionCard title={info.label} description={info.about} footer={null}>
      <div className="flex flex-col gap-4 sm:flex-row">
        <div className="mx-auto w-[280px] shrink-0 rounded-[2.25rem] border-[6px] border-zinc-800 bg-gradient-to-br from-indigo-300 via-violet-200 to-sky-200 p-[10px] shadow-lg dark:from-indigo-950 dark:via-violet-950 dark:to-slate-900" role="img" aria-label={`The ${info.label} widget, ${size.w} by ${size.h}, on a phone. ${now.say}`}>
          <div className="mx-auto mb-3 h-4 w-20 rounded-full bg-zinc-800" />
          <div className="relative" style={{ height: CELL.h * 5 }}>
            <div className="grid grid-cols-4" aria-hidden>
              {Array.from({ length: 20 }, (_, i) => {
                const covered = i % 4 < size.w && Math.floor(i / 4) < size.h;
                return (
                  <span key={i} className="flex items-center justify-center" style={{ height: CELL.h }}>
                    <span className={cn("size-10 rounded-xl bg-white/45 dark:bg-white/10", covered && "opacity-0")} />
                  </span>
                );
              })}
            </div>
            <div className="absolute top-0 left-0 p-1 transition-[width,height] duration-300 motion-reduce:transition-none" style={{ width: size.w * CELL.w, height: size.h * CELL.h }}>
              <div className="relative size-full overflow-hidden rounded-2xl bg-white text-zinc-900 shadow-md dark:bg-zinc-900 dark:text-zinc-100">
                <Face kind={kind} size={size} step={step} lines={lines} />
                {now.finger ? <span className="absolute size-7 -translate-1/2 animate-ping rounded-full bg-violet-500/50 motion-reduce:animate-none" style={{ left: `${size.w * size.h <= 2 ? 50 : now.finger.x}%`, top: `${size.w * size.h <= 2 ? 50 : now.finger.y}%` }} /> : null}
              </div>
            </div>
          </div>
        </div>
        <div className="min-w-0 flex-1 space-y-3">
          <div className="space-y-1.5">
            <p className="text-sm font-semibold">Size (across × down)</p>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Size">
              {SIZES.map((s) => (
                <button key={key(s)} type="button" aria-pressed={s === size} onClick={() => setSize(s)} className={cn("h-9 min-w-12 rounded-lg border px-2 text-sm font-medium tabular-nums", s === size ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}>
                  {s.w} × {s.h}
                </button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">This shows how each size looks. To set it on the phone: press and hold the widget, let go, then drag its edges.</p>
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" size="icon-sm" variant="outline" aria-label={playing ? "Pause the animation" : "Play the animation"} onClick={() => setPlaying(!playing)}>
              {playing ? <Pause /> : <Play />}
            </Button>
            <p className="text-sm">{now.say}</p>
          </div>
          {canAdd ? (
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                void addPhoneWidget(kind).then((asked) => {
                  if (!asked) toast.error("This phone adds widgets only from its home screen: press and hold an empty place, then Widgets.");
                })
              }
            >
              <Plus /> Add to home screen
            </Button>
          ) : null}
          {children}
        </div>
      </div>
    </SectionCard>
  );
}

/** What the widget shows: the same pieces at the same sizes as the phone app (Widgets.java). Amounts are made up. */
function Face({ kind, size, step, lines }: { kind: PhoneWidget; size: Size; step: number; lines?: string[] }) {
  const small = size.w === 1 || size.h === 1;
  const done = step === 2;
  const button = "flex min-w-0 flex-1 items-center justify-center truncate rounded-lg bg-violet-600 px-1 text-[10px] font-semibold text-white";
  const soft = "flex min-w-0 flex-1 items-center justify-center truncate rounded-lg bg-violet-100 px-1 text-[10px] font-medium text-violet-900 dark:bg-violet-950 dark:text-violet-100";
  if (kind === "payment" || kind === "food" || kind === "sleep") {
    const title = kind === "payment" ? "Payment" : kind === "food" ? "Food" : done ? "In bed 0:12" : "Sleep";
    if (small) return <Tiny title={title} value={kind === "payment" ? "₹ +" : kind === "food" ? "🍽️" : "🌙"} />;
    const main = kind === "payment" ? ["Debit", "Credit"] : kind === "food" ? ["Tiffin", "Lunch", "Dinner"] : ["Need to Sleep", "I Can't Sleep", "I Woke Up"];
    const more = kind === "payment" && size.h >= 3 ? ["Tea ₹20", "Petrol ₹200", ...(size.h >= 4 ? ["Lunch ₹90", "Bus ₹30"] : [])] : [];
    return (
      <div className="flex size-full flex-col gap-1.5 p-2">
        <p className="truncate text-[11px] font-semibold">{title}</p>
        <div className="flex min-h-0 flex-1 gap-1.5">{main.slice(0, size.w >= 3 ? 3 : 2).map((b) => <span key={b} className={button}>{b}</span>)}</div>
        {more.length ? <div className="grid min-h-0 flex-1 grid-cols-2 gap-1.5">{more.map((b) => <span key={b} className={soft}>{b}</span>)}</div> : null}
        <p className="truncate text-[9px] text-zinc-500">{done ? (kind === "payment" ? "Saved: Tea ₹20 · Undo" : kind === "food" ? "Saved: Lunch · Undo" : "Saved: Need to Sleep · Undo") : "Tap to save"}</p>
      </div>
    );
  }
  const names = lines?.length ? lines : kind === "balance" ? ["HDFC", "GPay", "Cash"] : kind === "savings" ? ["Left to save", "Bike", "Travel", "Emergency"] : ["My Due", "Bills", "Debt"];
  const amounts = ["₹42,300", "₹8,150", "₹2,400", "₹15,000", "₹900", "₹6,750"];
  const rows: Line[] = names.slice(0, size.h === 2 ? 2 : 5).map((name, i) => ({ name, amount: amounts[i % amounts.length]! }));
  const title = kind === "balance" ? "Balances" : kind === "savings" ? "Saved" : "Balance on 6th Jan";
  const total = done ? (kind === "savings" ? "₹65,450" : "₹52,850") : "₹ ••••";
  if (small) return <Tiny title={size.w === 1 && kind === "due" ? "Due" : title} value={total} />;
  return (
    <div className="flex size-full flex-col p-2.5">
      <p className="truncate text-[10px] text-zinc-500">{title}</p>
      <p className="text-base leading-tight font-semibold tabular-nums">{total}</p>
      {done ? (
        <ul className="mt-1 min-h-0 flex-1 space-y-0.5 overflow-hidden text-[10px]">
          {rows.map((r) => (
            <li key={r.name} className="flex gap-1">
              <span className="min-w-0 flex-1 truncate text-zinc-500">{r.name}</span>
              <span className="tabular-nums">{r.amount}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-[10px] text-zinc-500">Tap to see</p>
      )}
    </div>
  );
}
const Tiny = ({ title, value }: { title: string; value: string }) => (
  <div className="flex size-full flex-col items-center justify-center gap-0.5 p-1 text-center">
    <p className="w-full truncate text-[9px] text-zinc-500">{title}</p>
    <p className="w-full truncate text-xs font-semibold tabular-nums">{value}</p>
  </div>
);
