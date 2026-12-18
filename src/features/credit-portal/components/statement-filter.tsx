"use client";

import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { SearchSelect } from "@/components/shared/search-select";
import { Label } from "@/components/ui/label";
import { statementLabel } from "../model";
import { AllTimeButton, arrowButton } from "./period-filter";

/**
 * Which uploaded statement is shown: "Nov Transactions (15 Nov to 15 Dec)". The list holds only the statements that were uploaded,
 * and the ‹ › arrows move between them. The choice is in the address (?stmt=2026-11), so a refresh keeps it.
 */
export function StatementFilter({ months, chosen, year, children }: { /** Newest first. */ months: string[]; /** A month of the list, or "all". */ chosen: string; /** The current year, left out of the names. */ year: string; children?: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  const at = months.indexOf(chosen);
  const older = at >= 0 ? months[at + 1] : undefined;
  const newer = at > 0 ? months[at - 1] : undefined;

  function go(stmt: string) {
    const next = new URLSearchParams(params.toString());
    next.set("stmt", stmt);
    startTransition(() => router.replace(`${pathname}?${next.toString()}`, { scroll: false }));
  }

  return (
    <div className="flex flex-wrap items-end gap-3" role="search" aria-label="Choose the statement">
      {months.length > 0 ? (
        <>
          <div className="min-w-0 space-y-1">
            <Label className="text-xs text-muted-foreground">Statement</Label>
            <div className="flex items-center gap-1.5">
              <button type="button" aria-label="Previous statement" title="Previous statement" disabled={!older} onClick={() => older && go(older)} className={arrowButton}>
                <ChevronLeft className="size-4" />
              </button>
              <SearchSelect aria-label="Statement" value={chosen} onChange={(e) => go(e.target.value)} className="h-9 w-72 max-w-full min-w-0 rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                {months.map((m) => (
                  <option key={m} value={m}>
                    {statementLabel(m, year)}
                  </option>
                ))}
                <option value="all">All statements</option>
              </SearchSelect>
              <button type="button" aria-label="Next statement" title="Next statement" disabled={!newer} onClick={() => newer && go(newer)} className={arrowButton}>
                <ChevronRight className="size-4" />
              </button>
            </div>
          </div>
          <AllTimeButton label="All statements" active={chosen === "all"} onClick={() => go(chosen === "all" ? months[0]! : "all")} />
        </>
      ) : null}
      {pending ? <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Updating" /> : null}
      <div className="ml-auto flex min-w-0 max-w-full flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}
