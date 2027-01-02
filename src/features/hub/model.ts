import { z } from "zod";

/** What the hub_items table holds, one schema for each kind. Everything has a default, so an older record still opens. */

const name = z.string().trim().min(1, "Give it a name.").max(120);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose a time.");
const day = z.iso.date();
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const files = z.array(z.uuid()).max(20).default([]);

export const CART_STATUS = ["PLANNED", "ORDERED", "PURCHASED", "DROPPED"] as const;
export type CartStatus = (typeof CART_STATUS)[number];
export const CART_STATUS_LABEL: Record<CartStatus, string> = { PLANNED: "Planned", ORDERED: "Ordered", PURCHASED: "Purchased", DROPPED: "Not buying" };

export const GOAL_TYPES = ["ITEM", "TRIP", "PLANNING", "APPOINTMENT", "BUCKET", "PURCHASE", "CHALLENGE", "OTHER"] as const;
export type GoalType = (typeof GOAL_TYPES)[number];
export const GOAL_TYPE_LABEL: Record<GoalType, string> = { ITEM: "Item", TRIP: "Trip", PLANNING: "Planning", APPOINTMENT: "Appointment", BUCKET: "Bucket list", PURCHASE: "Purchase", CHALLENGE: "Challenge", OTHER: "Other" };

export const LOOKS = ["GENERAL", "HABITS", "MENTAL", "PHYSICAL", "LEARNING", "MONEY", "FOOD"] as const;
export type Look = (typeof LOOKS)[number];
export const LOOK_INFO: Record<Look, { label: string; emoji: string; from: string; to: string }> = {
  GENERAL: { label: "General", emoji: "🏁", from: "#7c3aed", to: "#a78bfa" },
  HABITS: { label: "Habits", emoji: "🌱", from: "#15803d", to: "#4ade80" },
  MENTAL: { label: "Mental health", emoji: "🧘", from: "#0e7490", to: "#67e8f9" },
  PHYSICAL: { label: "Physical health", emoji: "💪", from: "#c2410c", to: "#fdba74" },
  LEARNING: { label: "Learning", emoji: "📚", from: "#1d4ed8", to: "#93c5fd" },
  MONEY: { label: "Money", emoji: "💰", from: "#a16207", to: "#fde047" },
  FOOD: { label: "Food", emoji: "🥗", from: "#4d7c0f", to: "#bef264" },
};

export const COVERS = ["leather", "linen", "marble", "botanical", "midnight"] as const;
export const PAPERS = ["ruled", "plain", "dotted", "grid", "aged"] as const;

export const DOC_FIELD_TYPES = ["text", "number", "date", "secret"] as const;
export const DOC_FIELD_LABEL: Record<(typeof DOC_FIELD_TYPES)[number], string> = { text: "Text", number: "Number", date: "Date", secret: "Hidden (needs your PIN)" };

export const KINDS = {
  /** An alarm. No weekdays: it rings once, on `date`. */
  alarm: z.object({ name: z.string().trim().max(60).default("Alarm"), time, weekdays: z.array(z.number().int().min(0).max(6)).max(7).default([]), date: day.nullable().default(null), sound: z.string().max(60).default("sunrise"), vibrate: z.boolean().default(true), on: z.boolean().default(true) }),
  /** A Quick Nap: rings at `endsAt` until stopped. */
  nap: z.object({ startedAt: z.iso.datetime(), endsAt: z.iso.datetime(), sound: z.string().max(60).default("sunrise"), stoppedAt: z.iso.datetime().nullable().default(null) }),
  /** Beside an "I Woke Up" press (refId): the alarm it answered. */
  wake: z.object({ name: z.string().max(60), ringAt: z.iso.datetime(), wokeAt: z.iso.datetime() }),
  emi: z.object({
    name,
    amountPaise: z.number().int().positive("Enter the amount."),
    months: z.number().int().min(1).max(120),
    /** Percent a year, on what is still owed. */
    interest: z.number().min(0).max(100).default(0),
    /** Percent of each month's interest. */
    gst: z.number().min(0).max(100).default(18),
    /** What the bank asks each month; null to work it out. */
    monthlyPaise: z.number().int().positive().nullable().default(null),
    firstDate: day,
    portalId: z.uuid().nullable().default(null),
    /** The numbers of the months paid. */
    paid: z.array(z.number().int().min(1).max(120)).max(120).default([]),
  }),
  /** Beside a shopping cart item (refId). */
  cart: z.object({ status: z.enum(CART_STATUS).default("PLANNED"), boughtAt: z.iso.datetime().nullable().default(null), pricePaise: z.number().int().min(0).nullable().default(null), pictures: files, subId: z.uuid().nullable().default(null), note: z.string().max(1000).default("") }),
  /** A sub category of a shopping cart category (refId). */
  cartSub: z.object({ name }),
  folder: z.object({ name, emoji: z.string().max(8).default("📁"), color: color.default("#7c3aed") }),
  goal: z.object({
    name,
    type: z.enum(GOAL_TYPES).default("OTHER"),
    by: day.nullable().default(null),
    steps: z.array(z.object({ id: z.string().max(40), text: z.string().trim().min(1).max(200), done: z.boolean() })).max(100).default([]),
    notes: z.string().max(4000).default(""),
    completedAt: z.iso.datetime().nullable().default(null),
  }),
  /** Beside a challenge (refId): its look, and the challenge it belongs to. */
  challenge: z.object({ look: z.enum(LOOKS).default("GENERAL"), insideId: z.uuid().nullable().default(null), goalId: z.uuid().nullable().default(null) }),
  /** Beside a diary (refId). */
  diary: z.object({ cover: z.enum(COVERS).default("leather"), paper: z.enum(PAPERS).default("ruled") }),
  docType: z.object({ name, emoji: z.string().max(8).default("📄"), fields: z.array(z.object({ id: z.string().min(1).max(40), name: z.string().trim().min(1).max(60), type: z.enum(DOC_FIELD_TYPES) })).max(30).default([]) }),
  /** A document under its category (parentId). Hidden fields arrive locked by the browser: the server never sees what they say. */
  doc: z.object({ name, values: z.record(z.string().max(40), z.string().max(4000)).default({}), files, notes: z.string().max(4000).default("") }),
  /** Checks a document PIN without keeping it: a known word, locked with it. */
  docPin: z.object({ check: z.string().max(400) }),
  /** A sound of your own. */
  sound: z.object({ name, fileId: z.uuid() }),
} as const;
export type HubKind = keyof typeof KINDS;
export type HubData<K extends HubKind> = z.infer<(typeof KINDS)[K]>;
export const HUB_KINDS = Object.keys(KINDS) as HubKind[];

export interface HubRow<K extends HubKind = HubKind> {
  id: string;
  kind: K;
  parentId: string | null;
  refId: string | null;
  position: number;
  createdAt: string;
  data: HubData<K>;
}

export const fileUrl = (id: string) => `/api/files/${id}`;
/** What may be uploaded, and how large (pictures are made smaller in the browser first). */
export const FILE_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf", "audio/mpeg", "audio/mp4", "audio/x-m4a", "audio/aac", "audio/ogg", "audio/wav", "audio/x-wav"] as const;
export const MAX_FILE_BYTES = 2_500_000;
