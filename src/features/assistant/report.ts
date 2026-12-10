import ExcelJS from "exceljs";
import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";

/**
 * Report files the assistant makes for download: a title, optional summary lines, and one table. The same content becomes
 * Excel, PDF, CSV, HTML (opens in Word and browsers), Markdown, JSON or plain text.
 */

export const REPORT_FORMATS = ["xlsx", "pdf", "csv", "html", "md", "json", "txt"] as const;
export type ReportFormat = (typeof REPORT_FORMATS)[number];

export interface ReportContent {
  title: string;
  /** Short "label: value" lines shown above the table (totals, the period…). */
  summary?: { label: string; value: string }[];
  columns: string[];
  rows: (string | number | null)[][];
  /** A closing note or explanation. */
  notes?: string;
}

export interface ReportFile {
  name: string;
  mime: string;
  bytes: Uint8Array;
}

const MIME: Record<ReportFormat, string> = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pdf: "application/pdf",
  csv: "text/csv;charset=utf-8",
  html: "text/html;charset=utf-8",
  md: "text/markdown;charset=utf-8",
  json: "application/json",
  txt: "text/plain;charset=utf-8",
};

/** A safe file name from the title: letters, digits, spaces and dashes only. */
export function fileNameFor(title: string, format: ReportFormat, today: string): string {
  const base = title.normalize("NFKC").replace(/[^\p{L}\p{N} _-]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "report";
  return `${base} ${today}.${format}`;
}

const cell = (v: string | number | null | undefined) => (v === null || v === undefined ? "" : String(v));
const csvCell = (v: string | number | null) => {
  const s = cell(v);
  // Quote when needed, and stop spreadsheet formulas from running ("=", "+", "-", "@" at the start).
  const safe = /^[=+\-@\t\r]/.test(s) && typeof v !== "number" ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const mdCell = (v: string | number | null) => cell(v).replace(/\|/g, "\\|").replace(/\n/g, " ");

/** Pads each row to the number of columns and cuts very long cells. */
function tidy(content: ReportContent): ReportContent {
  const width = content.columns.length;
  return {
    ...content,
    rows: content.rows.map((r) => Array.from({ length: width }, (_, i) => {
      const v = r[i] ?? null;
      return typeof v === "string" ? v.slice(0, 2000) : v;
    })),
  };
}

export async function buildReport(raw: ReportContent, format: ReportFormat, today: string): Promise<ReportFile> {
  const c = tidy(raw);
  const name = fileNameFor(c.title, format, today);
  const encode = (s: string) => new TextEncoder().encode(s);
  const summary = c.summary ?? [];

  switch (format) {
    case "xlsx": {
      const book = new ExcelJS.Workbook();
      book.created = new Date();
      const sheet = book.addWorksheet("Report");
      sheet.addRow([c.title]).font = { bold: true, size: 14 };
      for (const s of summary) sheet.addRow([s.label, s.value]);
      if (summary.length) sheet.addRow([]);
      const header = sheet.addRow(c.columns);
      header.font = { bold: true };
      header.eachCell((x) => (x.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEDE9FE" } }));
      for (const r of c.rows) sheet.addRow(r.map((v) => (v === null ? "" : v)));
      if (c.notes) {
        sheet.addRow([]);
        sheet.addRow([c.notes]);
      }
      sheet.columns.forEach((col, i) => {
        const longest = Math.max(c.columns[i]?.length ?? 8, ...c.rows.slice(0, 500).map((r) => cell(r[i]).length));
        col.width = Math.min(60, Math.max(10, longest + 2));
      });
      return { name, mime: MIME.xlsx, bytes: new Uint8Array(await book.xlsx.writeBuffer()) };
    }
    case "pdf": {
      const doc = new jsPDF({ orientation: c.columns.length > 5 ? "landscape" : "portrait", unit: "pt", format: "a4" });
      // The built-in PDF fonts have no ₹ sign; it is written as "Rs." so amounts stay readable.
      const pdfText = (s: string) => s.replace(/₹\s?/g, "Rs. ");
      doc.setFontSize(15);
      doc.text(pdfText(c.title), 40, 44);
      doc.setFontSize(10);
      let y = 64;
      for (const s of summary) {
        doc.text(pdfText(`${s.label}: ${s.value}`), 40, y);
        y += 14;
      }
      autoTable(doc, {
        startY: y + 6,
        head: [c.columns.map(pdfText)],
        body: c.rows.map((r) => r.map((v) => pdfText(cell(v)))),
        styles: { fontSize: 8, cellPadding: 3 },
        headStyles: { fillColor: [109, 40, 217] },
        margin: { left: 40, right: 40 },
      });
      if (c.notes) {
        const end = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y;
        doc.text(doc.splitTextToSize(pdfText(c.notes), doc.internal.pageSize.getWidth() - 80), 40, end + 20);
      }
      return { name, mime: MIME.pdf, bytes: new Uint8Array(doc.output("arraybuffer")) };
    }
    case "csv": {
      const lines = [c.columns.map(csvCell).join(","), ...c.rows.map((r) => r.map(csvCell).join(","))];
      // A byte-order mark so Excel reads ₹ and Tamil letters correctly.
      return { name, mime: MIME.csv, bytes: encode(`﻿${lines.join("\r\n")}\r\n`) };
    }
    case "html": {
      const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(c.title)}</title>
<style>body{font-family:system-ui,Arial,sans-serif;margin:24px;color:#111}table{border-collapse:collapse;width:100%;font-size:13px}th,td{border:1px solid #ddd;padding:6px 8px;text-align:left}th{background:#ede9fe}</style></head>
<body><h1>${escapeHtml(c.title)}</h1>${summary.length ? `<ul>${summary.map((s) => `<li><b>${escapeHtml(s.label)}:</b> ${escapeHtml(s.value)}</li>`).join("")}</ul>` : ""}
<table><thead><tr>${c.columns.map((h) => `<th>${escapeHtml(h)}</th>`).join("")}</tr></thead><tbody>${c.rows.map((r) => `<tr>${r.map((v) => `<td>${escapeHtml(cell(v))}</td>`).join("")}</tr>`).join("")}</tbody></table>
${c.notes ? `<p>${escapeHtml(c.notes)}</p>` : ""}</body></html>`;
      return { name, mime: MIME.html, bytes: encode(html) };
    }
    case "md": {
      const md = [`# ${c.title}`, "", ...summary.map((s) => `- **${s.label}:** ${s.value}`), summary.length ? "" : null, `| ${c.columns.map(mdCell).join(" | ")} |`, `| ${c.columns.map(() => "---").join(" | ")} |`, ...c.rows.map((r) => `| ${r.map(mdCell).join(" | ")} |`), c.notes ? `\n${c.notes}` : null].filter((x) => x !== null).join("\n");
      return { name, mime: MIME.md, bytes: encode(`${md}\n`) };
    }
    case "json": {
      const json = { title: c.title, summary: Object.fromEntries(summary.map((s) => [s.label, s.value])), rows: c.rows.map((r) => Object.fromEntries(c.columns.map((h, i) => [h, r[i] ?? null]))), ...(c.notes ? { notes: c.notes } : {}) };
      return { name, mime: MIME.json, bytes: encode(JSON.stringify(json, null, 2)) };
    }
    case "txt": {
      const widths = c.columns.map((h, i) => Math.min(40, Math.max(h.length, ...c.rows.map((r) => cell(r[i]).length))));
      const line = (vals: string[]) => vals.map((v, i) => v.slice(0, widths[i]).padEnd(widths[i]!)).join("  ");
      const txt = [c.title, "=".repeat(c.title.length), ...summary.map((s) => `${s.label}: ${s.value}`), "", line(c.columns), line(widths.map((w) => "-".repeat(w))), ...c.rows.map((r) => line(r.map(cell))), c.notes ? `\n${c.notes}` : ""].join("\n");
      return { name, mime: MIME.txt, bytes: encode(`${txt}\n`) };
    }
  }
}
