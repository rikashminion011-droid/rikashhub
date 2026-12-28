import { describe, expect, it } from "vitest";
import { groupItems } from "@/features/debt/groups";
import type { DebtItem, DebtSource } from "@/features/debt/types";

const item = (id: string, source: DebtSource, amountPaise: number, related = "", purchase?: string): DebtItem => ({ id, source, occurredAt: "2026-12-10T06:30:00.000Z", reason: id, category: "", related, purchase, amountPaise, href: null });

describe("category wise list", () => {
  const items = [
    item("pay:1", "PAYMENT", 90000, "Credited By"),
    item("shop:b:0", "SHOPPING", 3000, "DMart", "DMart 2"),
    item("tx:1", "DEBT", 20000, "Canara"),
    item("portal:STATEMENT:1", "CREDIT_PORTAL", 5000, "HDFC · Statement"),
    item("shop:a:1", "SHOPPING", 2000, "DMart", "DMart 1"),
    item("portal:UNBILLED:2", "CREDIT_PORTAL", 700, "HDFC · Unbilled"),
    item("shop:a:0", "SHOPPING", 1000, "DMart", "DMart 1"),
    item("tx:2", "SPLIT", 500, "HDFC"),
    item("manual:1", "MANUAL", 40000, "Added debt"),
    item("portal:STATEMENT:3", "CREDIT_PORTAL", -1000, "HDFC · Statement"),
  ];

  it("splits by where it was entered, with portals and purchases apart and payments as minus", () => {
    expect(groupItems(items).map((g) => [g.title, g.totalPaise, g.items.length, g.parts.map((p) => [p.title, p.totalPaise])])).toEqual([
      ["Quick Entry", 20500, 2, []],
      ["Credit Portal", 4700, 3, [["HDFC · Statement", 4000], ["HDFC · Unbilled", 700]]],
      ["Shopping Records", 6000, 3, [["DMart 2", 3000], ["DMart 1", 3000]]],
      ["Added debt", 40000, 1, []],
      ["Payments received", -90000, 1, []],
    ]);
  });

  it("puts every transaction in exactly one group, and takes a payment away whichever sign it has", () => {
    expect(groupItems(items).flatMap((g) => g.items.map((i) => i.id)).sort()).toEqual(items.map((i) => i.id).sort());
    expect(groupItems([item("pay:1", "PAYMENT", -90000)])[0]!.totalPaise).toBe(-90000);
    expect(groupItems([])).toEqual([]);
  });
});
