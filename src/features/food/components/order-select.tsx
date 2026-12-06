"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChoiceControl } from "@/components/shared/choice-control";

/** Oldest to Newest or Newest to Oldest. The choice lives in the address (order=desc), so a refresh keeps it. */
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
          { value: "asc", label: "Oldest to Newest" },
          { value: "desc", label: "Newest to Oldest" },
        ]}
        value={value}
        onChange={(v) => {
          const next = new URLSearchParams(params.toString());
          if (v === "desc") next.set("order", "desc");
          else next.delete("order");
          router.replace(`${pathname}?${next.toString()}`, { scroll: false });
        }}
        className="h-10"
      />
    </div>
  );
}
