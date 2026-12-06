import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureUserSetup } from "@/features/expenses/server/service";
import { checkGroceryInput, groceryStartMonth, grocerySchema, groceryTotals, itemTotal, parseQuantity, unitLabel, type GroceryInput } from "@/features/grocery/model";
import { addGroceryItems, copyGroceryItems, deleteGroceryItems, listGrocery, setGroceryStatus, updateGroceryItem } from "@/features/grocery/server/service";
import { startTestDatabase, type TestDatabase } from "../db/test-database";

const settings = grocerySchema.parse({});
const row = (over: Partial<GroceryInput> = {}): GroceryInput => ({ name: "Rice", quantity: "", unitId: "kg", unitOther: "", rate: "", total: "", notes: "", place: "", statusId: "pending", ...over });
const value = (over: Partial<GroceryInput> = {}) => {
  const r = checkGroceryInput(row(over), settings);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.value;
};

describe("grocery amounts", () => {
  it("works the total out from quantity and rate, exactly", () => {
    expect(parseQuantity("1.5")).toBe(1500);
    expect(parseQuantity("0")).toBeUndefined();
    expect(parseQuantity("")).toBeNull();
    expect(itemTotal(1500, 4550, null)).toBe(6825);
    expect(value({ quantity: "2.5", rate: "60" }).totalPaise).toBe(15000);
  });
  it("uses the typed amount when there is no quantity", () => {
    expect(value({ total: "120" }).totalPaise).toBe(12000);
    expect(value({ rate: "45" }).totalPaise).toBe(4500);
  });
  it("refuses a bad quantity or rate and an empty name", () => {
    const r = checkGroceryInput(row({ name: " ", quantity: "abc", rate: "1,2.3.4" }), settings);
    expect(r.ok).toBe(false);
    expect(!r.ok && Object.keys(r.errors).sort()).toEqual(["name", "quantity", "rate"]);
  });
  it("keeps the detail typed for Others and shows it beside Others", () => {
    const v = value({ unitId: "others", unitOther: "Bundle" });
    expect(v.unitOther).toBe("Bundle");
    expect(unitLabel(settings, v.unitId, v.unitOther)).toBe("Others – Bundle");
    expect(value({ unitId: "kg", unitOther: "Bundle" }).unitOther).toBeNull();
  });
  it("adds up the overall, purchased and pending values, leaving out cancelled items", () => {
    const t = groceryTotals([{ totalPaise: 100, statusId: "pending" }, { totalPaise: 200, statusId: "purchased" }, { totalPaise: 400, statusId: "cancelled" }, { totalPaise: 50, statusId: "partial" }], settings);
    expect(t).toMatchObject({ overallPaise: 350, purchasedPaise: 200, pendingPaise: 150 });
  });
  it("opens on the month chosen in Settings", () => {
    expect(groceryStartMonth("2026-12-06", "current")).toBe("2026-12");
    expect(groceryStartMonth("2026-12-06", "next")).toBe("2027-01");
    expect(groceryStartMonth("2026-01-06", "previous")).toBe("2025-12");
  });
  it("needs a purchased and a pending status that are turned on", () => {
    expect(grocerySchema.safeParse({ statuses: settings.statuses.map((s) => (s.kind === "purchased" ? { ...s, enabled: false } : s)) }).success).toBe(false);
  });
});

const A = { id: "66666666-6666-4666-8666-666666666661", email: "grocery-a@example.com", name: "A" };
const B = { id: "66666666-6666-4666-8666-666666666662", email: "grocery-b@example.com", name: "B" };
let database: TestDatabase;
let db: TestDatabase["prisma"];

beforeAll(async () => {
  database = await startTestDatabase();
  db = database.prisma;
  await ensureUserSetup(db, A);
  await ensureUserSetup(db, B);
}, 180_000);
afterAll(async () => database?.close());

describe("grocery lists", () => {
  it("keeps a list for each month, numbered in order", async () => {
    await addGroceryItems(db, A.id, "2026-11", [value({ name: "Rice" }), value({ name: "Dal" })]);
    await addGroceryItems(db, A.id, "2026-12", [value({ name: "Oil" })]);
    await addGroceryItems(db, A.id, "2026-11", [value({ name: "Sugar" })]);
    expect((await listGrocery(db, A.id, "2026-11")).map((i) => `${i.serial}.${i.name}`)).toEqual(["1.Rice", "2.Dal", "3.Sugar"]);
    expect((await listGrocery(db, A.id, "2026-12")).map((i) => i.name)).toEqual(["Oil"]);
    expect(await listGrocery(db, B.id, "2026-11")).toEqual([]);
  });
  it("updates, sets statuses together, deletes, and copies to another month as still to buy", async () => {
    const [rice, dal] = await listGrocery(db, A.id, "2026-11");
    await updateGroceryItem(db, A.id, rice!.id, value({ name: "Basmati Rice", quantity: "5", rate: "90" }));
    await setGroceryStatus(db, A.id, [rice!.id, dal!.id], "purchased");
    let list = await listGrocery(db, A.id, "2026-11");
    expect(list[0]).toMatchObject({ name: "Basmati Rice", totalPaise: 45000, statusId: "purchased" });
    expect(await copyGroceryItems(db, A.id, [rice!.id, dal!.id], "2026-12", "pending")).toBe(2);
    expect((await listGrocery(db, A.id, "2026-12")).map((i) => [i.name, i.statusId])).toEqual([["Oil", "pending"], ["Basmati Rice", "pending"], ["Dal", "pending"]]);
    await deleteGroceryItems(db, A.id, [dal!.id]);
    list = await listGrocery(db, A.id, "2026-11");
    expect(list.map((i) => `${i.serial}.${i.name}`)).toEqual(["1.Basmati Rice", "2.Sugar"]);
  });
  it("never touches another person's items", async () => {
    const [mine] = await listGrocery(db, A.id, "2026-11");
    await expect(deleteGroceryItems(db, B.id, [mine!.id])).rejects.toThrow();
    await expect(setGroceryStatus(db, B.id, [mine!.id], "purchased")).rejects.toThrow();
  });
});
