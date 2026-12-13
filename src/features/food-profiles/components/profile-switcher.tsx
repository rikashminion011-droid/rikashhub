"use client";

import { SearchSelect } from "@/components/shared/search-select";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { cn } from "@/lib/utils";

/** The name the original Monthly Food Tracking records go by among the profiles. */
export const BUILT_IN_PROFILE = "Monthly Subscription";

/**
 * The profile dropdown at the top of Monthly Food Tracking: Monthly Subscription (the original records), every other profile
 * (Outside Food, a hotel…) with its own meals and totals, and "+ New profile" to make one right here.
 */
export function FoodProfileSwitcher({ profiles, current, className, builtInName = BUILT_IN_PROFILE }: { profiles: { id: string; name: string }[]; current: string | null; className?: string; /** What the built-in profile is called (Settings › Food). */ builtInName?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <SearchSelect
      value={current ?? ""}
      aria-label="Food profile"
      disabled={pending}
      onChange={(e) => {
        const v = e.target.value;
        start(() => router.push(v ? `/food?profile=${v}` : "/food"));
      }}
      className={cn("h-9 max-w-56 rounded-lg border border-input bg-background px-2 text-sm font-medium", className)}
    >
      <option value="">{builtInName}</option>
      {profiles.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
        </option>
      ))}
      <option value="new">+ New profile…</option>
    </SearchSelect>
  );
}
