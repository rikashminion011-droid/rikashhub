import { z } from "zod";

/**
 * A named choice kept in Settings (a category, a meal session, a sleep action…). Its id never changes, so renaming it keeps
 * every record that uses it; one in use is turned off rather than deleted.
 */
export const labelSchema = z.object({
  id: z.string().min(1).max(40),
  name: z.string().trim().min(1, "Give it a name.").max(60),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#7c3aed"),
  enabled: z.boolean().default(true),
  /** Chosen by itself when something new is added (one at most in a list). */
  isDefault: z.boolean().default(false),
  /** Whether the Quick Switch button beside the dropdown moves to it. Its place in the list is its place in the switch. */
  quickSwitch: z.boolean().default(true),
});
export type Label = z.infer<typeof labelSchema>;

/** A list of labels with unique ids and names, defaulting to `defaults`. */
export const labelListSchema = (defaults: readonly Label[]) =>
  z
    .array(labelSchema)
    .max(100)
    .refine((list) => new Set(list.map((l) => l.id)).size === list.length, "Each item needs its own id.")
    .refine((list) => new Set(list.map((l) => l.name.toLowerCase())).size === list.length, "Two items have the same name.")
    .refine((list) => list.filter((l) => l.isDefault).length <= 1, "Choose one default at most.")
    .default(() => defaults.map((l) => ({ ...l })));

/** Quick builder for default lists: label("work", "Work", "#2563eb"). */
export const label = (id: string, name: string, color = "#7c3aed"): Label => ({ id, name, color, enabled: true, isDefault: false, quickSwitch: true });

/** The label with this id, or null (a label removed from Settings no longer has a name). */
export const labelOf = (list: readonly Label[], id: string | null | undefined): Label | null => (id ? (list.find((l) => l.id === id) ?? null) : null);

/** The labels offered when choosing: turned-on ones, plus the one already chosen even if it was turned off. */
export const offered = (list: readonly Label[], current?: string | null) => list.filter((l) => l.enabled || l.id === current);

/** The id a new record starts with: the list's default when it is turned on, else empty (none). */
export const defaultLabelId = (list: readonly Label[]): string => list.find((l) => l.isDefault && l.enabled)?.id ?? "";

/** The ids the Quick Switch moves through, in list order: turned on and taking part in the switch. */
export const switchLabelIds = (list: readonly Label[]): string[] => list.filter((l) => l.enabled && l.quickSwitch).map((l) => l.id);

export const newLabelId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID().slice(0, 12) : Math.random().toString(36).slice(2, 14));
