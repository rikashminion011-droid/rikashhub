"use client";

import { SearchSelect } from "@/components/shared/search-select";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { PAGE_SIZES } from "../filters";
import { useTxParams } from "./use-tx-params";

/** The page numbers to show: always the first and last, the pages around this one, and "…" for the gaps. */
function pageList(page: number, count: number): (number | "gap")[] {
  if (count <= 7) return Array.from({ length: count }, (_, i) => i + 1);
  const around = new Set([1, count, page - 1, page, page + 1]);
  if (page <= 4) [2, 3, 4, 5].forEach((n) => around.add(n));
  if (page >= count - 3) [count - 4, count - 3, count - 2, count - 1].forEach((n) => around.add(n));
  const sorted = [...around].filter((n) => n >= 1 && n <= count).sort((a, b) => a - b);
  const out: (number | "gap")[] = [];
  sorted.forEach((n, i) => {
    if (i > 0 && n - sorted[i - 1]! > 1) out.push("gap");
    out.push(n);
  });
  return out;
}

/**
 * The foot of Transaction History: "Showing 1 to 10 of 1,225 transactions", the page numbers with the arrows, and how many rows
 * a page shows. The page and the page size are kept in the address.
 */
export function TransactionsPager({ page, pageCount, size, total }: { page: number; pageCount: number; size: number; total: number }) {
  const { go, pending } = useTxParams();
  const goTo = (n: number) => go({ page: n <= 1 ? "" : String(Math.min(n, pageCount)) }, { keepPage: true });
  const box = "flex h-7 min-w-7 items-center justify-center rounded-md border px-1.5 text-xs font-medium tabular-nums outline-none focus-visible:ring-3 focus-visible:ring-ring/50";
  const first = total === 0 ? 0 : (page - 1) * size + 1;
  const last = Math.min(page * size, total);

  return (
    // Locked to the bottom of the screen; the table above fills the space down to it.
    <nav id="tx-pager" aria-label="Pages" className={cn("sticky bottom-[var(--footer-h,0px)] z-20 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-2xl border bg-card px-3 py-1 text-xs shadow-sm", pending && "[&>*]:opacity-70")}>
      <p className="text-muted-foreground tabular-nums">
        Showing {first.toLocaleString("en-IN")} to {last.toLocaleString("en-IN")} of {total.toLocaleString("en-IN")} transaction{total === 1 ? "" : "s"}
      </p>
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" aria-label="Previous page" disabled={page <= 1} onClick={() => goTo(page - 1)} className={cn(box, "border-input bg-background hover:bg-muted disabled:pointer-events-none disabled:opacity-40")}>
          <ChevronLeft className="size-4" />
        </button>
        {pageList(page, pageCount).map((n, i) =>
          n === "gap" ? (
            <span key={`gap-${i}`} className="px-1 text-muted-foreground" aria-hidden>
              …
            </span>
          ) : (
            <button key={n} type="button" aria-label={`Page ${n}`} aria-current={n === page ? "page" : undefined} onClick={() => n !== page && goTo(n)} className={cn(box, n === page ? "border-primary bg-primary text-primary-foreground" : "border-input bg-background hover:bg-muted")}>
              {n}
            </button>
          ),
        )}
        <button type="button" aria-label="Next page" disabled={page >= pageCount} onClick={() => goTo(page + 1)} className={cn(box, "border-input bg-background hover:bg-muted disabled:pointer-events-none disabled:opacity-40")}>
          <ChevronRight className="size-4" />
        </button>
      </div>
      <label className="flex items-center gap-2 text-muted-foreground">
        Rows per page:
        <SearchSelect
          aria-label="Transactions per page"
          value={size}
          onChange={(e) => go({ size: Number(e.target.value) === 50 ? "" : e.target.value })}
          className="h-7 rounded-md border border-input bg-background px-1.5 text-base text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:text-xs"
        >
          {PAGE_SIZES.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </SearchSelect>
      </label>
    </nav>
  );
}
