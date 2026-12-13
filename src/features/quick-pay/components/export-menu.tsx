"use client";

import { Download, FileSpreadsheet, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { TOOL_BUTTON, TOOL_LABEL } from "./tool-button";

/** Downloads everything matching the current filters as Excel or PDF (not just the page on screen). */
export function ExportMenu({ query, iconOnly = false }: { query: string; /** Just the icon, for the toolbar. */ iconOnly?: boolean }) {
  const href = (format: "xlsx" | "pdf") => `/quick-pay/transactions/export?format=${format}${query ? `&${query}` : ""}`;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={iconOnly ? <button type="button" title="Export to Excel or PDF" aria-label="Export" className={TOOL_BUTTON} /> : <Button variant="outline" />}>
        <Download /> {iconOnly ? <span className={TOOL_LABEL}>Export</span> : "Export"}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem render={<a href={href("xlsx")} download />}>
          <FileSpreadsheet /> Excel (.xlsx)
        </DropdownMenuItem>
        <DropdownMenuItem render={<a href={href("pdf")} download />}>
          <FileText /> PDF report
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
