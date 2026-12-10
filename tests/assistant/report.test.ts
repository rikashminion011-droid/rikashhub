import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { REPORT_FORMATS, buildReport, fileNameFor } from "@/features/assistant/report";

const content = {
  title: "Spending: December 2026",
  summary: [{ label: "Total", value: "₹3,000.00" }],
  columns: ["Date", "Category", "Amount"],
  rows: [
    ["2026-12-02", "Food", 600],
    ["2026-12-07", "=HYPERLINK(\"x\")", 1400],
    ["2026-12-07", "Rent, deposit", null],
  ],
  notes: "From Transaction History.",
};
const text = (b: Uint8Array) => new TextDecoder("utf-8", { ignoreBOM: true }).decode(b);

describe("report files", () => {
  it("makes every format, named after the title and the date", async () => {
    for (const format of REPORT_FORMATS) {
      const f = await buildReport(content, format, "2026-12-09");
      expect(f.name).toBe(`Spending December 2026 2026-12-09.${format}`);
      expect(f.bytes.length).toBeGreaterThan(50);
    }
    expect(fileNameFor("../../etc/passwd", "csv", "2026-12-09")).toBe("etc passwd 2026-12-09.csv");
  });
  it("writes CSV that Excel opens safely: quoted commas, formulas made plain text", async () => {
    const csv = text((await buildReport(content, "csv", "2026-12-09")).bytes);
    expect(csv.startsWith("﻿Date,Category,Amount")).toBe(true);
    expect(csv).toContain(`2026-12-07,"'=HYPERLINK(""x"")",1400`);
    expect(csv).toContain(`"Rent, deposit",`);
  });
  it("puts the table in a real Excel workbook and escapes HTML", async () => {
    const book = new ExcelJS.Workbook();
    await book.xlsx.load((await buildReport(content, "xlsx", "2026-12-09")).bytes as unknown as ArrayBuffer);
    const sheet = book.getWorksheet("Report")!;
    expect(sheet.getCell("A1").value).toBe("Spending: December 2026");
    expect(sheet.getRow(4).values).toContain("Category");
    const html = text((await buildReport({ ...content, title: "<script>x</script>" }, "html", "2026-12-09")).bytes);
    expect(html).not.toContain("<script>x");
    expect(text((await buildReport(content, "pdf", "2026-12-09")).bytes).startsWith("%PDF")).toBe(true);
  });
});
