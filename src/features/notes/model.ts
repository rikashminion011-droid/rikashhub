import { z } from "zod";

/**
 * Quick Notes: notes with formatting (font, colour, bold, lists, checkboxes, headings). Notes saved under the same title are kept
 * together, like a book. The formatting travels as HTML, which is cleaned on the server to a short list of safe tags and styles.
 */

export const MAX_NOTE_HTML = 100_000;
export const NOTE_COLORS = ["#7c3aed", "#0f766e", "#b45309", "#be123c", "#1d4ed8", "#4d7c0f", "#6d28d9", "#334155"] as const;

export interface NoteGroupRow {
  id: string;
  title: string;
  color: string;
  count: number;
  updatedAt: string;
  /** The start of the newest note, for the book's cover. */
  preview: string;
}

export interface NoteRow {
  id: string;
  groupId: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export const noteInputSchema = z.object({
  noteId: z.uuid().nullable(),
  title: z.string().trim().max(80).default(""),
  content: z.string().max(MAX_NOTE_HTML, "This note is too long. Split it into two."),
});

const ALLOWED_TAGS = new Set(["p", "div", "br", "span", "font", "b", "strong", "i", "em", "u", "s", "strike", "ul", "ol", "li", "h1", "h2", "h3", "blockquote", "hr"]);
const VOID_TAGS = new Set(["br", "hr"]);
const ALLOWED_STYLES = new Set(["color", "background-color", "font-family", "font-size", "font-weight", "font-style", "text-decoration", "text-decoration-line", "text-align"]);
const SAFE_VALUE = /^[#(),.%\w\s"'-]+$/;

const escapeText = (t: string) => t.replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escapeAttr = (t: string) => t.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function cleanStyle(style: string): string {
  const out: string[] = [];
  for (const part of style.split(";")) {
    const i = part.indexOf(":");
    if (i < 0) continue;
    const prop = part.slice(0, i).trim().toLowerCase();
    const value = part.slice(i + 1).trim().replace(/&quot;/g, '"');
    if (!ALLOWED_STYLES.has(prop) || !SAFE_VALUE.test(value) || /url|expression|javascript/i.test(value)) continue;
    out.push(`${prop}: ${value}`);
  }
  return out.join("; ");
}

/**
 * Cleans a note's HTML: only the formatting tags above, only style (font, colour, size, alignment) and the checklist marks as
 * attributes. Everything else (scripts, links, images, event handlers) is dropped; text is kept.
 */
export function cleanNoteHtml(html: string): string {
  let out = "";
  const open: string[] = [];
  for (const piece of html.replace(/<!--[\s\S]*?-->/g, "").split(/(<[^<>]*>)/)) {
    if (!piece) continue;
    // A real tag starts right after "<" (the way a browser writes it); anything else is text.
    const tag = /^<(\/?)([a-zA-Z][a-zA-Z0-9]*)(\s[^>]*)?\/?>$/.exec(piece);
    if (!tag) {
      out += escapeText(piece);
      continue;
    }
    const closing = tag[1] === "/";
    let name = tag[2]!.toLowerCase();
    if (!ALLOWED_TAGS.has(name)) continue;
    const attrs = tag[3] ?? "";
    if (name === "font") name = "span";
    if (closing) {
      const at = open.lastIndexOf(name);
      if (at < 0) continue;
      while (open.length > at) out += `</${open.pop()}>`;
      continue;
    }
    const kept: string[] = [];
    const styles: string[] = [];
    for (const m of attrs.matchAll(/([a-zA-Z-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) {
      const key = m[1]!.toLowerCase();
      const value = m[2] ?? m[3] ?? m[4] ?? "";
      if (key === "style") styles.push(cleanStyle(value));
      else if (key === "color" && SAFE_VALUE.test(value)) styles.push(`color: ${value}`);
      else if (key === "face" && SAFE_VALUE.test(value)) styles.push(`font-family: ${value}`);
      else if (key === "data-checked" && (value === "true" || value === "false")) kept.push(`data-checked="${value}"`);
      else if (key === "data-checklist" && value === "true") kept.push(`data-checklist="true"`);
    }
    const style = styles.filter(Boolean).join("; ");
    if (style) kept.unshift(`style="${escapeAttr(style)}"`);
    out += `<${name}${kept.length ? ` ${kept.join(" ")}` : ""}>`;
    if (!VOID_TAGS.has(name)) open.push(name);
  }
  while (open.length) out += `</${open.pop()}>`;
  return out;
}

/** The note as plain text (for previews and a title made from the first words). */
export function noteText(html: string): string {
  return html
    .replace(/<(br|\/p|\/div|\/li|\/h[1-3])[^>]*>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

/** A title for a note saved without one: its first few words. */
export function titleFromText(text: string, fallback: string): string {
  const words = text.split(" ").slice(0, 6).join(" ");
  return (words.length > 40 ? `${words.slice(0, 40).trimEnd()}…` : words) || fallback;
}
