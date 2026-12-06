"use client";

import { Input } from "@/components/ui/input";
import { OTHERS_DETAIL_MAX } from "@/lib/others";
import { cn } from "@/lib/utils";

/** The box that appears when Others is chosen: what it was ("Local Vegetable Shop"). Saved as "Others – Local Vegetable Shop". */
export function OthersInput({ value, onChange, label, placeholder = "Others – which? e.g. Local Vegetable Shop", className }: { value: string; onChange: (value: string) => void; label: string; placeholder?: string; className?: string }) {
  return <Input aria-label={`${label}: Others details`} placeholder={placeholder} maxLength={OTHERS_DETAIL_MAX} value={value} onChange={(e) => onChange(e.target.value)} className={cn("h-9 text-base sm:text-sm", className)} />;
}
