"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChoiceControl } from "@/components/shared/choice-control";

/** Newest to Oldest (to begin with) or Oldest to Newest. The choice lives in the address (order=asc), so a refresh keeps it. */
export function OrderSelect({ value }: { value: "asc" | "desc" }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium text-muted-foreground">Order</p>
      {/* Two choices: one toggle button that shows the current order. */}
      <ChoiceControl
        label="Order"
        choices={[
          { value: "desc", label: "Newest to Oldest" },
          { value: "asc", label: "Oldest to Newest" },
        ]}
        value={value}
        onChange={(v) => {
          const next = new URLSearchParams(params.toString());
          if (v === "asc") next.set("order", "asc");
          else next.delete("order");
          router.replace(`${pathname}?${next.toString()}`, { scroll: false });
        }}
        className="h-10"
      />
    </div>
  );
}
