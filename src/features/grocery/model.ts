import { z } from "zod";

/**
 * Grocery Notes: the settings (units, statuses, which fields show) and the rules for an item's amounts. Units and statuses have
 * stable ids, so renaming one in Settings never changes a saved list; one that is turned off stays on the items that use it.
 */

export const OTHERS_ID = "others";

const optionId = z.string().min(1).max(40);
const optionName = z.string().trim().min(1, "Enter a name.").max(40, "Use at most 40 characters.");

export const STATUS_KINDS = ["pending", "purchased", "excluded"] as const;
export type StatusKind = (typeof STATUS_KINDS)[number];
export const STATUS_KIND_LABEL: Record<StatusKind, string> = { pending: "Counts as pending", purchased: "Counts as purchased", excluded: "Not counted" };

export const GROCERY_FIELDS = ["quantity", "unit", "rate", "notes", "place", "status"] as const;
export type GroceryField = (typeof GROCERY_FIELDS)[number];
export const GROCERY_FIELD_LABEL: Record<GroceryField, string> = { quantity: "Quantity", unit: "Unit", rate: "Rate", notes: "Notes", place: "Place of Purchase", status: "Status" };

export const GROCERY_PERIODS = ["current", "next", "previous"] as const;
export type GroceryPeriod = (typeof GROCERY_PERIODS)[number];
export const GROCERY_PERIOD_LABEL: Record<GroceryPeriod, string> = { current: "Current month", next: "Next month", previous: "Previous month" };

export const DEFAULT_UNITS = [
  { id: "kg", name: "kg", enabled: true },
  { id: "g", name: "g", enabled: true },
  { id: "l", name: "L", enabled: true },
  { id: "ml", name: "ml", enabled: true },
  { id: "nos", name: "Nos.", enabled: true },
  { id: "packet", name: "Packet", enabled: true },
  { id: "box", name: "Box", enabled: true },
  { id: "bottle", name: "Bottle", enabled: true },
  { id: "dozen", name: "Dozen", enabled: true },
  { id: OTHERS_ID, name: "Others", enabled: true },
];

export const DEFAULT_STATUSES = [
  { id: "pending", name: "Pending", color: "#f59e0b", kind: "pending" as StatusKind, enabled: true },
  { id: "purchased", name: "Purchased", color: "#16a34a", kind: "purchased" as StatusKind, enabled: true },
  { id: "partial", name: "Partially Purchased", color: "#0ea5e9", kind: "pending" as StatusKind, enabled: true },
  { id: "unavailable", name: "Not Available", color: "#6b7280", kind: "excluded" as StatusKind, enabled: true },
  { id: "postponed", name: "Postponed", color: "#8b5cf6", kind: "pending" as StatusKind, enabled: true },
  { id: "cancelled", name: "Cancelled", color: "#dc2626", kind: "excluded" as StatusKind, enabled: true },
];

const unitSchema = z.object({ id: optionId, name: optionName, enabled: z.boolean() });
const statusSchema = z.object({ id: optionId, name: optionName, color: z.string().regex(/^#[0-9a-f]{6}$/i, "Choose a colour."), kind: z.enum(STATUS_KINDS), enabled: z.boolean() });

const uniqueIds = (list: readonly { id: string }[]) => new Set(list.map((x) => x.id)).size === list.length;

export const grocerySchema = z
  .object({
    units: z.array(unitSchema).min(1).max(60).default(DEFAULT_UNITS).refine(uniqueIds, "Each unit needs its own id."),
    defaultUnitId: optionId.nullable().default("kg"),
    /** "checkbox": a tick for purchased. "dropdown": the statuses below. */
    statusControl: z.enum(["checkbox", "dropdown"]).default("checkbox"),
    statuses: z.array(statusSchema).min(2).max(30).default(DEFAULT_STATUSES).refine(uniqueIds, "Each status needs its own id."),
    defaultStatusId: optionId.default("pending"),
    fields: z.object(Object.fromEntries(GROCERY_FIELDS.map((f) => [f, z.boolean().default(true)])) as Record<GroceryField, z.ZodDefault<z.ZodBoolean>>).default({ quantity: true, unit: true, rate: true, notes: true, place: true, status: true }),
    /** Places offered when typing the Place of Purchase (any other place can be typed). */
    places: z.array(z.string().trim().min(1).max(60)).max(50).default([]),
    defaultPeriod: z.enum(GROCERY_PERIODS).default("current"),
  })
  .refine((g) => g.statuses.some((s) => s.kind === "purchased" && s.enabled) && g.statuses.some((s) => s.kind === "pending" && s.enabled), {
    message: "Keep at least one status that counts as purchased and one that counts as pending.",
    path: ["statuses"],
  })
  .refine((g) => g.statuses.some((s) => s.id === g.defaultStatusId && s.enabled), { message: "Choose a default status that is turned on.", path: ["defaultStatusId"] });
export type GrocerySettings = z.infer<typeof grocerySchema>;
export type GroceryUnit = GrocerySettings["units"][number];
export type GroceryStatus = GrocerySettings["statuses"][number];

/** The month a page opens on, from the saved default. */
export function groceryStartMonth(today: string, period: GroceryPeriod): string {
  const [y, m] = today.slice(0, 7).split("-").map(Number) as [number, number];
  const shift = period === "next" ? 1 : period === "previous" ? -1 : 0;
  const d = new Date(Date.UTC(y, m - 1 + shift, 1));
  return d.toISOString().slice(0, 7);
}

/** "1.5" kg → 1500 thousandths. Empty is null; anything that is not a plain positive number is undefined. */
export function parseQuantity(text: string): number | null | undefined {
  const t = text.trim();
  if (t === "") return null;
  const m = /^(\d{1,7})(?:\.(\d{1,3}))?$/.exec(t);
  if (!m) return undefined;
  const milli = Number(m[1]) * 1000 + Number((m[2] ?? "").padEnd(3, "0") || 0);
  return milli > 0 ? milli : undefined;
}
export const formatQuantity = (milli: number | null) => (milli === null ? "" : String(milli / 1000));

/** "₹ 45.50" → 4550 paise. Empty is null; anything else is undefined. */
export function parseMoney(text: string): number | null | undefined {
  const t = text.replace(/[₹,\s]/g, "");
  if (t === "") return null;
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(t)) return undefined;
  return Math.round(Number(t) * 100);
}
export const formatMoney = (paise: number | null) => (paise === null ? "" : (paise / 100).toFixed(2).replace(/\.00$/, ""));

/** The total of an item: quantity × rate when both are given, otherwise the amount typed. */
export function itemTotal(quantityMilli: number | null, ratePaise: number | null, typedPaise: number | null): number {
  if (quantityMilli !== null && ratePaise !== null) return Math.round((quantityMilli * ratePaise) / 1000);
  return typedPaise ?? ratePaise ?? 0;
}

/** What a unit is shown as: its name, or "Others – Bundle" for Others with the typed detail. */
export function unitLabel(settings: Pick<GrocerySettings, "units">, unitId: string | null, other: string | null): string {
  if (!unitId) return "";
  if (unitId === OTHERS_ID) return other ? `Others – ${other}` : "Others";
  return settings.units.find((u) => u.id === unitId)?.name ?? unitId;
}

export const statusOf = (settings: Pick<GrocerySettings, "statuses">, id: string): GroceryStatus =>
  settings.statuses.find((s) => s.id === id) ?? { id, name: id, color: "#6b7280", kind: "pending", enabled: false };

/** The status ticking (purchased) or unticking (the default) sets, for the checkbox control. */
export function checkboxStatus(settings: Pick<GrocerySettings, "statuses" | "defaultStatusId">, purchased: boolean): string {
  if (!purchased) return settings.statuses.find((s) => s.id === settings.defaultStatusId && s.kind !== "purchased")?.id ?? settings.statuses.find((s) => s.kind === "pending" && s.enabled)!.id;
  return settings.statuses.find((s) => s.kind === "purchased" && s.enabled)!.id;
}

export interface GroceryTotals {
  overallPaise: number;
  purchasedPaise: number;
  pendingPaise: number;
  count: number;
  purchasedCount: number;
}

/** The overall value (everything still counted), what was purchased, and what is still to buy. */
export function groceryTotals(items: readonly { totalPaise: number; statusId: string }[], settings: Pick<GrocerySettings, "statuses">): GroceryTotals {
  const t: GroceryTotals = { overallPaise: 0, purchasedPaise: 0, pendingPaise: 0, count: items.length, purchasedCount: 0 };
  for (const item of items) {
    const kind = statusOf(settings, item.statusId).kind;
    if (kind === "excluded") continue;
    t.overallPaise += item.totalPaise;
    if (kind === "purchased") {
      t.purchasedPaise += item.totalPaise;
      t.purchasedCount += 1;
    } else t.pendingPaise += item.totalPaise;
  }
  return t;
}

/** One item as typed: text fields, checked and turned into stored values. */
export interface GroceryInput {
  name: string;
  quantity: string;
  unitId: string | null;
  unitOther: string;
  rate: string;
  total: string;
  notes: string;
  place: string;
  statusId: string;
}

export interface GroceryValue {
  name: string;
  quantityMilli: number | null;
  unitId: string | null;
  unitOther: string | null;
  ratePaise: number | null;
  totalPaise: number;
  notes: string | null;
  place: string | null;
  statusId: string;
}

export type GroceryCheck = { ok: true; value: GroceryValue } | { ok: false; errors: Partial<Record<keyof GroceryInput, string>> };

const MAX_PAISE = 99_999_999_99;

export function checkGroceryInput(input: GroceryInput, settings: Pick<GrocerySettings, "units" | "statuses">): GroceryCheck {
  const errors: Partial<Record<keyof GroceryInput, string>> = {};
  const name = input.name.trim();
  if (!name) errors.name = "Enter the item name.";
  else if (name.length > 120) errors.name = "Use at most 120 characters.";
  const quantity = parseQuantity(input.quantity);
  if (quantity === undefined) errors.quantity = "Enter a quantity such as 2 or 1.5.";
  const rate = parseMoney(input.rate);
  if (rate === undefined) errors.rate = "Enter a rate such as 45 or 45.50.";
  const typed = parseMoney(input.total);
  if (typed === undefined) errors.total = "Enter an amount such as 120.";
  const unitId = input.unitId && settings.units.some((u) => u.id === input.unitId) ? input.unitId : null;
  const unitOther = unitId === OTHERS_ID ? input.unitOther.trim().slice(0, 60) || null : null;
  if (!settings.statuses.some((s) => s.id === input.statusId)) errors.statusId = "Choose a status.";
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  const totalPaise = itemTotal(quantity ?? null, rate ?? null, typed ?? null);
  if (totalPaise > MAX_PAISE) return { ok: false, errors: { total: "That total is too large." } };
  return {
    ok: true,
    value: {
      name,
      quantityMilli: quantity ?? null,
      unitId,
      unitOther,
      ratePaise: rate ?? null,
      totalPaise,
      notes: input.notes.trim().slice(0, 500) || null,
      place: input.place.trim().slice(0, 80) || null,
      statusId: input.statusId,
    },
  };
}
