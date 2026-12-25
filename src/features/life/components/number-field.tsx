"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";

/** A whole number typed as text, so it can be emptied while typing (empty counts as 0). */
export function NumberField({ label, value, onChange, max = 1440, className = "w-24" }: { label: string; value: number; onChange: (v: number) => void; max?: number; className?: string }) {
  const [text, setText] = useState(String(value));
  // What was typed, unless the value was changed from elsewhere (Reset to defaults).
  const shown = Number(text) === value ? text : String(value);
  return (
    <Input
      inputMode="numeric"
      aria-label={label}
      value={shown}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        const digits = e.target.value.replace(/\D/g, "").slice(0, 4);
        const next = Math.min(max, Number(digits));
        setText(digits === "" ? "" : String(next));
        onChange(next);
      }}
      className={`${className} text-base sm:text-sm`}
    />
  );
}
