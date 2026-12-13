"use client";

import { SearchSelect } from "@/components/shared/search-select";
import { ArrowLeftRight } from "lucide-react";
import { cn } from "@/lib/utils";

export interface Choice<T extends string = string> {
  value: T;
  label: string;
}

/** Which control a list of choices gets: a toggle for two, three buttons for three, a dropdown with a switch button for more. */
export const choiceKind = (count: number): "toggle" | "segmented" | "dropdown" => (count === 2 ? "toggle" : count === 3 ? "segmented" : "dropdown");

/** The choice after `current` (wrapping), among `order` (the Quick Switch list) or all choices. */
export function nextChoice<T extends string>(choices: readonly Choice<T>[], current: T, order?: readonly T[]): T {
  const ids = (order && order.length > 0 ? order.filter((v) => choices.some((c) => c.value === v)) : choices.map((c) => c.value)) as T[];
  if (ids.length === 0) return current;
  const at = ids.indexOf(current);
  return ids[(at + 1) % ids.length]!;
}

/**
 * One selection control for the whole app, chosen by how many choices there are:
 * two → a single toggle button that flips between them and shows the current one (Oldest first ↔ Newest first);
 * three → three buttons with the active one highlighted (Today | Weekly | Monthly);
 * more → the dropdown, with a Quick Switch button beside it that moves to the next choice (optionally only through
 * `switchOrder`, in that order). Multi-select lists keep their own controls.
 */
export function ChoiceControl<T extends string>({
  choices,
  value,
  onChange,
  label,
  switchOrder,
  showSwitch = true,
  size = "md",
  className,
}: {
  choices: readonly Choice<T>[];
  value: T;
  onChange: (value: T) => void;
  /** What the control chooses, for screen readers ("Sort order"). */
  label: string;
  /** For more than three choices: the ones the Quick Switch moves through, in order. Empty means all. */
  switchOrder?: readonly T[];
  showSwitch?: boolean;
  size?: "sm" | "md";
  className?: string;
}) {
  const h = size === "sm" ? "h-8" : "h-9";
  const kind = choiceKind(choices.length);
  const current = choices.find((c) => c.value === value);

  if (choices.length <= 1) return <span className={cn("inline-flex items-center text-sm text-muted-foreground", h, className)}>{current?.label ?? choices[0]?.label ?? ""}</span>;

  if (kind === "toggle") {
    const other = choices.find((c) => c.value !== value) ?? choices[0]!;
    return (
      <button
        type="button"
        aria-label={`${label}: ${current?.label ?? ""}. Switch to ${other.label}`}
        title={`Switch to ${other.label}`}
        onClick={() => onChange(other.value)}
        className={cn("inline-flex shrink-0 items-center gap-2 rounded-lg border border-input bg-background px-3 text-sm font-medium whitespace-nowrap outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50", h, className)}
      >
        <ArrowLeftRight className="size-3.5 text-primary" aria-hidden />
        {current?.label ?? choices[0]!.label}
      </button>
    );
  }

  if (kind === "segmented") {
    return (
      <div role="radiogroup" aria-label={label} className={cn("inline-flex w-fit shrink-0 gap-0.5 rounded-lg bg-muted p-0.5", className)}>
        {choices.map((c) => (
          <button
            key={c.value}
            type="button"
            role="radio"
            aria-checked={c.value === value}
            onClick={() => onChange(c.value)}
            className={cn("rounded-md px-3 text-sm font-semibold whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50", size === "sm" ? "h-7" : "h-8", c.value === value ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-background hover:text-foreground")}
          >
            {c.label}
          </button>
        ))}
      </div>
    );
  }

  return (
    <span className={cn("inline-flex min-w-0 items-center gap-1.5", className)}>
      <SearchSelect
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className={cn("min-w-0 rounded-lg border border-input bg-background px-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:text-sm", h)}
      >
        {choices.map((c) => (
          <option key={c.value} value={c.value}>
            {c.label}
          </option>
        ))}
      </SearchSelect>
      {showSwitch ? (
        <button
          type="button"
          aria-label={`${label}: switch to the next one`}
          title="Quick Switch"
          onClick={() => onChange(nextChoice(choices, value, switchOrder))}
          className={cn("flex shrink-0 items-center justify-center rounded-lg border border-input bg-background text-primary outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50", h, size === "sm" ? "w-8" : "w-9")}
        >
          <ArrowLeftRight className="size-4" aria-hidden />
        </button>
      ) : null}
    </span>
  );
}
