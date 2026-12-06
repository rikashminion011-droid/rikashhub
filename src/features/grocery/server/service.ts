import type { PrismaClient } from "@/generated/prisma/client";
import { ExpenseError } from "@/features/expenses/server/service";
import type { GroceryValue } from "../model";

/** Grocery Notes: each month has its own list. Items are numbered by their place on the list; deleting one is a soft delete. */

export interface GroceryItem extends GroceryValue {
  id: string;
  month: string;
  /** The serial number on the month's list (1, 2, 3…). */
  serial: number;
}

const isMonth = (m: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
const checkMonth = (m: string) => {
  if (!isMonth(m)) throw new ExpenseError("Choose a month.");
};

const select = { id: true, month: true, position: true, name: true, quantityMilli: true, unitId: true, unitOther: true, ratePaise: true, totalPaise: true, notes: true, place: true, statusId: true } as const;
type Row = { id: string; month: string; position: number; name: string; quantityMilli: number | null; unitId: string | null; unitOther: string | null; ratePaise: number | null; totalPaise: number; notes: string | null; place: string | null; statusId: string };

const toItem = (r: Row, serial: number): GroceryItem => ({
  id: r.id,
  month: r.month,
  serial,
  name: r.name,
  quantityMilli: r.quantityMilli,
  unitId: r.unitId,
  unitOther: r.unitOther,
  ratePaise: r.ratePaise,
  totalPaise: r.totalPaise,
  notes: r.notes,
  place: r.place,
  statusId: r.statusId,
});

/** A month's list, in its order, numbered 1, 2, 3… */
export async function listGrocery(db: PrismaClient, userId: string, month: string): Promise<GroceryItem[]> {
  checkMonth(month);
  const rows = await db.groceryItem.findMany({ where: { userId, month, deletedAt: null }, orderBy: [{ position: "asc" }, { createdAt: "asc" }], select });
  return rows.map((r, i) => toItem(r, i + 1));
}

/** Places typed before, most used first: offered when typing a Place of Purchase. */
export async function groceryPlaces(db: PrismaClient, userId: string): Promise<string[]> {
  const rows = await db.groceryItem.groupBy({ by: ["place"], where: { userId, deletedAt: null, place: { not: null } }, _count: { place: true }, orderBy: { _count: { place: "desc" } }, take: 30 });
  return rows.flatMap((r) => (r.place ? [r.place] : []));
}

async function nextPosition(db: Pick<PrismaClient, "groceryItem">, userId: string, month: string): Promise<number> {
  const last = await db.groceryItem.aggregate({ where: { userId, month, deletedAt: null }, _max: { position: true } });
  return (last._max.position ?? 0) + 1;
}

/** Adds items to the end of a month's list, in the order given (Add Bulk saves all its rows at once). */
export async function addGroceryItems(db: PrismaClient, userId: string, month: string, values: readonly GroceryValue[]): Promise<number> {
  checkMonth(month);
  if (values.length === 0) return 0;
  if (values.length > 300) throw new ExpenseError("Add at most 300 items at a time.");
  return db.$transaction(async (tx) => {
    const start = await nextPosition(tx, userId, month);
    await tx.groceryItem.createMany({ data: values.map((v, i) => ({ ...v, userId, month, position: start + i })) });
    return values.length;
  });
}

async function owned(db: PrismaClient, userId: string, ids: readonly string[]) {
  const rows = await db.groceryItem.findMany({ where: { id: { in: [...ids] }, userId, deletedAt: null }, select });
  if (rows.length !== new Set(ids).size) throw new ExpenseError("That item is no longer on the list. Refresh and try again.");
  return rows;
}

export async function updateGroceryItem(db: PrismaClient, userId: string, id: string, value: GroceryValue): Promise<void> {
  await owned(db, userId, [id]);
  await db.groceryItem.update({ where: { id }, data: value });
}

/** Sets the status of several items at once. */
export async function setGroceryStatus(db: PrismaClient, userId: string, ids: readonly string[], statusId: string): Promise<void> {
  await owned(db, userId, ids);
  await db.groceryItem.updateMany({ where: { id: { in: [...ids] }, userId }, data: { statusId } });
}

export async function deleteGroceryItems(db: PrismaClient, userId: string, ids: readonly string[]): Promise<void> {
  await owned(db, userId, ids);
  await db.groceryItem.updateMany({ where: { id: { in: [...ids] }, userId }, data: { deletedAt: new Date() } });
}

/**
 * Copies items to the end of a month's list (the same month to duplicate them, or another month, such as copying last month's
 * list forward). The copies start with `statusId` (the default status), since they are still to be bought.
 */
export async function copyGroceryItems(db: PrismaClient, userId: string, ids: readonly string[], toMonth: string, statusId: string): Promise<number> {
  checkMonth(toMonth);
  const rows = await owned(db, userId, ids);
  const order = new Map(ids.map((id, i) => [id, i]));
  rows.sort((a, b) => (a.month === b.month ? a.position - b.position : (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0)));
  return addGroceryItems(
    db,
    userId,
    toMonth,
    rows.map((r) => ({ name: r.name, quantityMilli: r.quantityMilli, unitId: r.unitId, unitOther: r.unitOther, ratePaise: r.ratePaise, totalPaise: r.totalPaise, notes: r.notes, place: r.place, statusId })),
  );
}

/** Puts a month's items in a new order (the serial numbers follow). */
export async function reorderGrocery(db: PrismaClient, userId: string, month: string, ids: readonly string[]): Promise<void> {
  checkMonth(month);
  const rows = await owned(db, userId, ids);
  if (rows.some((r) => r.month !== month)) throw new ExpenseError("Those items are not all on this month's list.");
  await db.$transaction(ids.map((id, i) => db.groceryItem.update({ where: { id }, data: { position: i + 1 } })));
}
