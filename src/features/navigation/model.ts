import { z } from "zod";
import { ALL_NAV_ITEMS } from "@/config/navigation";

/**
 * How the side navigator is laid out for a user: headings (sections), which page is in which, what each page is called,
 * and which pages are hidden. Pure functions on plain data, so it is easy to test and the same rules run in the browser and
 * on the server. A page is identified by its address (for example "/quick-pay").
 */

export const MAX_TITLE_LENGTH = 30;
export const MAX_SECTIONS = 16;

export interface NavSection {
  id: string;
  /** The heading shown above its pages. Empty means no heading. */
  title: string;
  itemIds: string[];
}

export interface NavLayout {
  sections: NavSection[];
  /** Names chosen by the user, by page. A page without an entry keeps its built-in name. */
  titles: Record<string, string>;
  /** Pages that are not shown in the navigator. */
  hidden: string[];
  /** 2 once the layout uses the grouped headings (Money, Cards & Bills, Shopping…). Saved layouts without it are regrouped. */
  version?: number;
}

const KNOWN = new Set(ALL_NAV_ITEMS.map((i) => i.href));
const DEFAULT_TITLE = new Map(ALL_NAV_ITEMS.map((i) => [i.href, i.title]));

export const defaultTitleOf = (id: string) => DEFAULT_TITLE.get(id) ?? id;

export const LAYOUT_VERSION = 3;

/** The built-in headings: what each page is for, so related pages sit together. */
export const DEFAULT_LAYOUT: NavLayout = {
  sections: [
    { id: "main", title: "Overview", itemIds: ["/dashboard", "/calendar"] },
    { id: "quick-pay", title: "Money", itemIds: ["/quick-pay", "/quick-pay/transactions", "/bank-statement", "/credit-history"] },
    { id: "cards", title: "Cards & Bills", itemIds: ["/credit-cards", "/monthly-due", "/debt"] },
    { id: "shopping", title: "Shopping", itemIds: ["/shopping", "/shopping-cart", "/grocery"] },
    { id: "savings", title: "Savings & Goals", itemIds: ["/savings", "/milestones"] },
    { id: "food", title: "Food", itemIds: ["/food", "/calories"] },
    { id: "health", title: "Health", itemIds: ["/sleep", "/alarms", "/habits", "/break"] },
    { id: "planner", title: "Planner", itemIds: ["/schedule", "/planner", "/todo", "/reminders", "/notes", "/diary", "/documents"] },
    { id: "reading", title: "AI Reading Lounge", itemIds: ["/reading", "/reading/continue", "/reading/companion", "/reading/vocabulary", "/reading/journal", "/reading/analytics", "/reading/settings"] },
    { id: "account", title: "Account", itemIds: ["/user", "/quick-pay/settings"] },
  ],
  titles: {},
  hidden: [],
  version: LAYOUT_VERSION,
};

/** The headings of the first layout. A saved layout made of only these is regrouped into the new headings (names and hidden pages kept). */
const FIRST_SECTION_IDS = new Set(["main", "quick-pay", "food", "planner", "account"]);

/** Which built-in section a page belongs to, for putting a page that is missing from a saved layout back. */
const HOME_SECTION = new Map(DEFAULT_LAYOUT.sections.flatMap((s) => s.itemIds.map((id) => [id, s.id] as const)));
/** Headings added after layouts were first saved: a saved layout without one gets it (with its pages), above Account. */
const ADDED_LATER = new Set(["planner", "savings", "reading"]);

export const layoutSchema = z.object({
  sections: z
    .array(z.object({ id: z.string().min(1).max(60), title: z.string().max(200), itemIds: z.array(z.string().max(200)).max(100) }))
    .max(MAX_SECTIONS, `At most ${MAX_SECTIONS} headings.`),
  titles: z.record(z.string().max(200), z.string().max(200)),
  hidden: z.array(z.string().max(200)).max(100),
  version: z.number().int().optional(),
});

const clean = (text: string) => text.normalize("NFKC").replace(/\s+/g, " ").trim().slice(0, MAX_TITLE_LENGTH).trim();

/**
 * Makes any layout safe to use: unknown pages are dropped, every page appears exactly once (a page added to the app later,
 * or missing from a saved layout, goes back in its built-in section), names are tidied, and at least one page stays visible.
 * Anything unreadable falls back to the built-in layout.
 */
export function normalizeLayout(input: unknown): NavLayout {
  const parsed = layoutSchema.safeParse(input);
  if (!parsed.success) return structuredClone(DEFAULT_LAYOUT);
  let raw = parsed.data;
  // A layout saved before the grouped headings, still with only the first headings: the pages move into the new headings;
  // renamed pages and hidden pages stay as they were.
  if ((raw.version ?? 1) < 2 && raw.sections.length > 0 && raw.sections.every((s) => FIRST_SECTION_IDS.has(s.id))) {
    raw = { ...raw, sections: structuredClone(DEFAULT_LAYOUT.sections) };
  }

  const seenSections = new Set<string>();
  const placed = new Set<string>();
  const sections: NavSection[] = [];
  for (const s of raw.sections) {
    if (seenSections.has(s.id)) continue;
    seenSections.add(s.id);
    const itemIds = s.itemIds.filter((id) => KNOWN.has(id) && !placed.has(id) && placed.add(id));
    sections.push({ id: s.id, title: clean(s.title), itemIds });
  }
  if (sections.length === 0) return structuredClone(DEFAULT_LAYOUT);

  for (const item of ALL_NAV_ITEMS) {
    if (placed.has(item.href)) continue;
    const homeId = HOME_SECTION.get(item.href);
    let home = sections.find((s) => s.id === homeId);
    // That heading was deleted and its pages moved together: a new page joins them instead of bringing it back.
    const siblings = DEFAULT_LAYOUT.sections.find((s) => s.id === homeId)?.itemIds ?? [];
    if (!home) home = sections.find((s) => siblings.filter((id) => s.itemIds.includes(id)).length >= 2);
    // A page added later whose built-in heading this layout does not have yet: the heading is added, above Account.
    const builtIn = DEFAULT_LAYOUT.sections.find((s) => s.id === homeId);
    if (!home && builtIn && ADDED_LATER.has(builtIn.id) && !seenSections.has(builtIn.id)) {
      home = { id: builtIn.id, title: builtIn.title, itemIds: [] };
      seenSections.add(builtIn.id);
      const account = sections.findIndex((s) => s.id === "account");
      sections.splice(account < 0 ? sections.length : account, 0, home);
    }
    home ??= sections.at(-1)!;
    home.itemIds.push(item.href);
  }

  const titles: Record<string, string> = {};
  for (const [id, title] of Object.entries(raw.titles)) {
    const name = clean(title);
    if (KNOWN.has(id) && name !== "" && name !== defaultTitleOf(id)) titles[id] = name;
  }

  let hidden = [...new Set(raw.hidden.filter((id) => KNOWN.has(id)))];
  // Version 3 brought the new My Savings page: a layout saved before it shows My Savings again, even if it was hidden then.
  if ((raw.version ?? 1) < 3) hidden = hidden.filter((id) => id !== "/savings");
  if (KNOWN.size > 0 && hidden.length >= KNOWN.size) hidden = hidden.slice(1); // something must stay visible
  return { sections, titles, hidden, version: LAYOUT_VERSION };
}

// ───────────────────────── Reading ─────────────────────────

export const titleOf = (layout: NavLayout, id: string) => layout.titles[id] ?? defaultTitleOf(id);

export const isHidden = (layout: NavLayout, id: string) => layout.hidden.includes(id);

/** The sections to draw: hidden pages left out, and a section with nothing left to show left out too. */
export function visibleSections(layout: NavLayout): { id: string; title: string; items: { id: string; title: string }[] }[] {
  return layout.sections
    .map((s) => ({ id: s.id, title: s.title, items: s.itemIds.filter((id) => !isHidden(layout, id)).map((id) => ({ id, title: titleOf(layout, id) })) }))
    .filter((s) => s.items.length > 0);
}

/**
 * The sections whose pages match a search, by page name (case-insensitive; every word must appear). A heading whose name
 * matches keeps all its pages. Sections left with no pages are dropped. An empty search returns the sections unchanged.
 */
export function searchSections<S extends { title: string; items: { title: string }[] }>(sections: S[], query: string): S[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return sections;
  const matches = (text: string) => words.every((w) => text.toLowerCase().includes(w));
  return sections
    .map((s) => (matches(s.title) ? s : { ...s, items: s.items.filter((i) => matches(i.title)) }))
    .filter((s) => s.items.length > 0);
}

export function sameLayout(a: NavLayout, b: NavLayout): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

// ───────────────────────── Editing ─────────────────────────

const copy = (layout: NavLayout): NavLayout => structuredClone(layout);

/**
 * Moves a page one place up or down. At the top or bottom of a heading it moves into the neighbouring heading, so a page
 * can be carried across the whole navigator with the same two buttons.
 */
export function moveItem(layout: NavLayout, id: string, delta: -1 | 1): NavLayout {
  const next = copy(layout);
  const from = next.sections.findIndex((s) => s.itemIds.includes(id));
  if (from < 0) return layout;
  const section = next.sections[from]!;
  const at = section.itemIds.indexOf(id);
  const to = at + delta;
  if (to >= 0 && to < section.itemIds.length) {
    [section.itemIds[at], section.itemIds[to]] = [section.itemIds[to]!, section.itemIds[at]!];
    return next;
  }
  const neighbour = next.sections[from + delta];
  if (!neighbour) return layout;
  section.itemIds.splice(at, 1);
  if (delta < 0) neighbour.itemIds.push(id);
  else neighbour.itemIds.unshift(id);
  return next;
}

/** Where a dragged page lands: just before or after another page, or at the start or end of a heading. */
export type ItemDrop = { kind: "before" | "after"; id: string } | { kind: "start" | "end"; sectionId: string };

/**
 * Drops a page at a chosen place (used by drag and drop). Dropping on the heading of an empty section works, so a page can
 * be dragged into a heading with nothing in it. An impossible drop leaves the layout as it is.
 */
export function moveItemTo(layout: NavLayout, id: string, target: ItemDrop): NavLayout {
  if (("id" in target && target.id === id) || !layout.sections.some((s) => s.itemIds.includes(id))) return layout;
  const next = copy(layout);
  const source = next.sections.find((s) => s.itemIds.includes(id))!;
  source.itemIds = source.itemIds.filter((x) => x !== id);

  if ("sectionId" in target) {
    const section = next.sections.find((s) => s.id === target.sectionId);
    if (!section) return layout;
    if (target.kind === "start") section.itemIds.unshift(id);
    else section.itemIds.push(id);
  } else {
    const section = next.sections.find((s) => s.itemIds.includes(target.id));
    if (!section) return layout;
    const at = section.itemIds.indexOf(target.id);
    section.itemIds.splice(target.kind === "before" ? at : at + 1, 0, id);
  }
  return sameLayout(next, layout) ? layout : next;
}

/** Drops a heading, with its pages, just before or after another heading. */
export function moveSectionTo(layout: NavLayout, sectionId: string, target: { kind: "before" | "after"; id: string }): NavLayout {
  if (target.id === sectionId) return layout;
  const next = copy(layout);
  const from = next.sections.findIndex((s) => s.id === sectionId);
  if (from < 0 || !next.sections.some((s) => s.id === target.id)) return layout;
  const [moved] = next.sections.splice(from, 1);
  const at = next.sections.findIndex((s) => s.id === target.id);
  next.sections.splice(target.kind === "before" ? at : at + 1, 0, moved!);
  return sameLayout(next, layout) ? layout : next;
}

/** Puts a page at the end of a chosen heading. */
export function moveItemToSection(layout: NavLayout, id: string, sectionId: string): NavLayout {
  const next = copy(layout);
  const target = next.sections.find((s) => s.id === sectionId);
  const source = next.sections.find((s) => s.itemIds.includes(id));
  if (!target || !source || target === source) return layout;
  source.itemIds = source.itemIds.filter((x) => x !== id);
  target.itemIds.push(id);
  return next;
}

/** Moves a heading, with its pages, one place up or down. */
export function moveSection(layout: NavLayout, sectionId: string, delta: -1 | 1): NavLayout {
  const from = layout.sections.findIndex((s) => s.id === sectionId);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= layout.sections.length) return layout;
  const next = copy(layout);
  [next.sections[from], next.sections[to]] = [next.sections[to]!, next.sections[from]!];
  return next;
}

/** Renames a page. An empty name goes back to its built-in name. */
export function renameItem(layout: NavLayout, id: string, title: string): NavLayout {
  if (!KNOWN.has(id)) return layout;
  const next = copy(layout);
  const name = title.slice(0, MAX_TITLE_LENGTH);
  if (name.trim() === "" || name.trim() === defaultTitleOf(id)) delete next.titles[id];
  else next.titles[id] = name;
  return next;
}

/** Renames a heading. An empty title means no heading is shown. */
export function renameSection(layout: NavLayout, sectionId: string, title: string): NavLayout {
  const next = copy(layout);
  const section = next.sections.find((s) => s.id === sectionId);
  if (!section) return layout;
  section.title = title.slice(0, MAX_TITLE_LENGTH);
  return next;
}

/** Adds a new, empty heading at the end. Move pages into it with Move to, or the up and down buttons. */
export function addSection(layout: NavLayout, id: string, title: string): NavLayout {
  if (layout.sections.length >= MAX_SECTIONS || layout.sections.some((s) => s.id === id)) return layout;
  const next = copy(layout);
  next.sections.push({ id, title: title.slice(0, MAX_TITLE_LENGTH), itemIds: [] });
  return next;
}

/** Removes a heading. Its pages are kept: they join the heading above it (or below, for the first one). */
export function deleteSection(layout: NavLayout, sectionId: string): NavLayout {
  const at = layout.sections.findIndex((s) => s.id === sectionId);
  if (at < 0 || layout.sections.length <= 1) return layout;
  const next = copy(layout);
  const [gone] = next.sections.splice(at, 1);
  const receiver = next.sections[Math.max(0, at - 1)]!;
  receiver.itemIds.push(...gone!.itemIds);
  return next;
}

/** Hides or shows a page. The last visible page cannot be hidden. */
export function setHidden(layout: NavLayout, id: string, hidden: boolean): NavLayout {
  if (!KNOWN.has(id)) return layout;
  const now = isHidden(layout, id);
  if (hidden === now) return layout;
  const next = copy(layout);
  if (hidden) {
    if (KNOWN.size - layout.hidden.length <= 1) return layout;
    next.hidden.push(id);
  } else next.hidden = next.hidden.filter((x) => x !== id);
  return next;
}
