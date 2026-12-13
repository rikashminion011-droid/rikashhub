import ExcelJS from "exceljs";
import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import { formatLongDate } from "@/features/quick-pay/date-format";
import { monthBounds } from "@/features/quick-pay/datetime";
import { formatDateTime, formatMonth } from "./format";
import { buildGrid, formatRupeesPlain, type GridDay, type GridEntry } from "./grid";
import { MEALS, MEAL_LABEL } from "./pricing";
import type { FoodEntryRow } from "./types";
import { arrangeDays, type FoodTrackSettings } from "./track";

/** Excel and PDF versions of Monthly Food Tracking. Pure functions: the route handler loads the data. */

export interface FoodExportMeta {
  /** The first and last day shown (YYYY-MM-DD, India time): the same period as the table on screen. */
  from: string;
  to: string;
  generatedAt: Date;
  /** Settings › Food: the word for Nil, meals Nil by default and hidden days, the same as on screen. */
  track?: FoodTrackSettings;
}

/** The days of the report: the screen's days (buildGrid, then the same Settings › Food arrangement). */
const reportDays = (rows: readonly FoodEntryRow[], meta: FoodExportMeta) => (meta.track ? arrangeDays(buildGrid(rows), meta.from, meta.to, meta.track) : buildGrid(rows));

/** The report's total: the sum of the day totals, worked out exactly as the screen does (a Nil meal adds nothing). */
export const gridTotal = (days: readonly GridDay[]) => days.reduce((s, d) => s + d.totalPaise, 0);

export const describeMonths = (months: readonly string[]): string =>
  months.length === 0 ? "" : months.length === 1 ? formatMonth(months[0]!) : `${formatMonth(months[0]!)} to ${formatMonth(months.at(-1)!)}`;

/** True when from..to is exactly whole months (the 1st of one month to the last day of another). */
const isWholeMonths = (from: string, to: string) => monthBounds(from.slice(0, 7))?.from === from && monthBounds(to.slice(0, 7))?.to === to;

/** The months from..to touches ("2026-06"), oldest first. */
function monthsOf(from: string, to: string): string[] {
  const out: string[] = [];
  let m = from.slice(0, 7);
  while (m <= to.slice(0, 7) && out.length < 400) {
    out.push(m);
    const y = Number(m.slice(0, 4));
    const mm = Number(m.slice(5));
    m = mm === 12 ? `${y + 1}-01` : `${y}-${String(mm + 1).padStart(2, "0")}`;
  }
  return out;
}

/** "June 2026", "June 2026 to August 2026", or "01st December, 2026 to 13th December, 2026" for any other range. */
export function describePeriod(from: string, to: string): string {
  if (isWholeMonths(from, to)) return describeMonths(monthsOf(from, to));
  return from === to ? formatLongDate(from) : `${formatLongDate(from)} to ${formatLongDate(to)}`;
}

const rupees = (paise: number) => paise / 100;

// ───────────────────────── File names ─────────────────────────

/** The name used when the user does not type one: "Monthly Food Tracking 2026-06" (or 2026-06 to 2026-08). */
export function defaultFileName(months: readonly string[]): string {
  if (months.length === 0) return "Monthly Food Tracking";
  return months.length === 1 ? `Monthly Food Tracking ${months[0]}` : `Monthly Food Tracking ${months[0]} to ${months.at(-1)}`;
}

/** The default name for a period: by month when it is whole months, else by its dates ("… 2026-12-01 to 2026-12-13"). */
export function defaultFileNameForRange(from: string, to: string): string {
  if (isWholeMonths(from, to)) return defaultFileName(monthsOf(from, to));
  return from === to ? `Monthly Food Tracking ${from}` : `Monthly Food Tracking ${from} to ${to}`;
}

/**
 * Makes a file name safe to send in a download header: no folders, no characters Windows or macOS reject,
 * no control characters, no leading dots, at most 100 characters, and no extension (the server adds the right one).
 * Returns null when nothing usable is left, so the caller can fall back to the default name.
 */
export function sanitizeFileName(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let name = raw
    .normalize("NFC")
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  name = name.replace(/\.(xlsx|pdf)$/i, "").replace(/^[\s.]+/, "").replace(/[. ]+$/, "");
  if (name.length > 100) name = name.slice(0, 100).trim();
  // Names Windows reserves for devices.
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(name)) name = `${name}-file`;
  return name.length > 0 ? name : null;
}

/** A Content-Disposition value with an ASCII fallback and the full UTF-8 name. */
export function contentDisposition(name: string, extension: "xlsx" | "pdf"): string {
  const full = `${name}.${extension}`;
  const ascii = full.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(full)}`;
}

// ───────────────────────── Shared layout ─────────────────────────

/**
 * The same columns as the Monthly Food Tracking table on screen: Date | Tiffin | Lunch | Dinner | Total, one row per day. The
 * days and every total come from buildGrid, the function the screen uses, so a Nil meal is zero here as it is there.
 */
export const EXPORT_COLUMNS = ["Date", ...MEALS.map((m) => MEAL_LABEL[m]), "Total"] as const;

/** What a meal cell says: each entry with its amount ("Idli ₹40"), one per line; a meal not eaten says Nil; no record is "-". */
export function mealCellText(entries: readonly GridEntry[], money: (paise: number) => string = formatRupeesPlain, nilLabel = "Nil"): string {
  if (entries.length === 0) return "-";
  return entries.map((e) => (e.nil ? nilLabel : `${e.notes} ${money(e.amountPaise)}`)).join("\n");
}

// ───────────────────────── Excel ─────────────────────────

const HEADER_ROW = 6;
const MONEY_FORMAT = '"₹"#,##0.00';

export async function buildFoodXlsx(rows: readonly FoodEntryRow[], meta: FoodExportMeta): Promise<Buffer> {
  const days = reportDays(rows, meta);
  const nilLabel = meta.track?.nilLabel ?? "Nil";
  const totalPaise = gridTotal(days);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Rikash Hub";
  workbook.created = meta.generatedAt;
  const sheet = workbook.addWorksheet("Monthly Food Tracking", { views: [{ state: "frozen", ySplit: HEADER_ROW }] });

  sheet.addRow(["Monthly Food Tracking"]).font = { bold: true, size: 14 };
  sheet.addRow(["Period", describePeriod(meta.from, meta.to)]).getCell(1).font = { bold: true };
  const total = sheet.addRow(["Total Amount", rupees(totalPaise)]);
  total.getCell(1).font = { bold: true };
  total.getCell(2).numFmt = MONEY_FORMAT;
  total.getCell(2).alignment = { horizontal: "left" };
  sheet.addRow(["Days", days.length]).getCell(1).font = { bold: true };
  sheet.addRow([]);

  const header = sheet.addRow([...EXPORT_COLUMNS]);
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F2937" } };

  const last = EXPORT_COLUMNS.length;
  for (const day of days) {
    const added = sheet.addRow([formatLongDate(day.date), ...MEALS.map((m) => mealCellText(day.cells[m], formatRupeesPlain, nilLabel)), rupees(day.totalPaise)]);
    added.alignment = { vertical: "top", wrapText: true };
    added.getCell(last).numFmt = MONEY_FORMAT;
    added.getCell(last).font = { bold: true };
    MEALS.forEach((m, i) => {
      if (day.cells[m].length > 0 && day.cells[m].every((e) => e.nil)) added.getCell(i + 2).font = { bold: true };
    });
  }

  const totalRow = sheet.addRow(["Total", "", "", "", rupees(totalPaise)]);
  totalRow.font = { bold: true };
  totalRow.getCell(last).numFmt = MONEY_FORMAT;

  sheet.columns = [{ width: 22 }, { width: 28 }, { width: 28 }, { width: 28 }, { width: 14 }];
  sheet.autoFilter = { from: { row: HEADER_ROW, column: 1 }, to: { row: HEADER_ROW + days.length, column: last } };

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

// ───────────────────────── PDF ─────────────────────────

/** The standard PDF fonts have no rupee sign, so the PDF writes "Rs." */
const pdfMoney = (paise: number) => formatRupeesPlain(paise).replace("₹", "Rs. ");

export function buildFoodPdf(rows: readonly FoodEntryRow[], meta: FoodExportMeta): { bytes: Uint8Array; pages: number } {
  const days = reportDays(rows, meta);
  const nilLabel = meta.track?.nilLabel ?? "Nil";
  const totalPaise = gridTotal(days);
  const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFont("helvetica", "bold").setFontSize(18).text("Monthly Food Tracking", 40, 44);
  doc.setFont("helvetica", "normal").setFontSize(10).setTextColor(90);
  doc.text(`Period: ${describePeriod(meta.from, meta.to)}`, 40, 64);
  doc.text(`Report generated: ${formatDateTime(meta.generatedAt)}`, 40, 79);

  doc.setTextColor(0).setFont("helvetica", "bold").setFontSize(11);
  doc.text(`Total Amount: ${pdfMoney(totalPaise)}`, pageWidth - 40, 54, { align: "right" });
  doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(90);
  doc.text(`${days.length} day${days.length === 1 ? "" : "s"}`, pageWidth - 40, 70, { align: "right" });

  autoTable(doc, {
    startY: 96,
    head: [[...EXPORT_COLUMNS]],
    body: days.map((day) => [formatLongDate(day.date), ...MEALS.map((m) => mealCellText(day.cells[m], pdfMoney, nilLabel)), pdfMoney(day.totalPaise)]),
    foot: [["Total", "", "", "", pdfMoney(totalPaise)]],
    showFoot: "lastPage",
    styles: { font: "helvetica", fontSize: 8.5, cellPadding: 4, overflow: "linebreak", valign: "top" },
    headStyles: { fillColor: [31, 41, 55], textColor: 255 },
    footStyles: { fillColor: [243, 244, 246], textColor: 20, fontStyle: "bold" },
    columnStyles: { 0: { cellWidth: 92 }, 4: { halign: "right", cellWidth: 70, fontStyle: "bold" } },
    didParseCell: (hook) => {
      if (hook.section === "body" && hook.column.index >= 1 && hook.column.index <= MEALS.length && hook.cell.raw === nilLabel) hook.cell.styles.fontStyle = "bold";
    },
    margin: { left: 40, right: 40, bottom: 40 },
    rowPageBreak: "avoid",
    showHead: "everyPage",
  });

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(120);
    doc.text(`Page ${page} of ${pages}`, pageWidth / 2, doc.internal.pageSize.getHeight() - 20, { align: "center" });
  }
  return { bytes: new Uint8Array(doc.output("arraybuffer")), pages };
}
