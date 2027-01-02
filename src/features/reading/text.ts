import { MAX_PAGES, WORDS_PER_PAGE, countWords } from "./model";

/** Turning a book's paragraphs into pages, and a page into sentences. */

export interface RawChapter {
  title: string;
  paragraphs: string[];
}
export interface PageText {
  t: string;
  c: number;
}
export interface Paged {
  pages: PageText[];
  chapters: { title: string; page: number }[];
  words: number;
}

export const tidyText = (s: string) => s.replace(/[\u0000-\u001f\u007f\u00ad\u200b\ufeff]/g, (c) => (c === "\n" || c === "\t" || c === "\r" ? " " : "")).replace(/\s+/g, " ").trim();

const NOT_AN_END = /(?:^|[\s("'“‘])(?:Mr|Mrs|Ms|Dr|Prof|St|Sr|Jr|vs|etc|No|Fig|e\.g|i\.e|[A-Z])\.$/;
/** The sentences of a text, as places in it. Together they cover all of it. */
export function sentences(text: string): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  let start = 0;
  const push = (end: number) => {
    if (text.slice(start, end).trim()) out.push({ start, end });
    else if (out.length) out.at(-1)!.end = end;
    start = end;
  };
  for (const m of text.matchAll(/[.!?…।]+["'”’)\]]*\s+|\n+/g)) {
    const end = m.index + m[0].length;
    if (!m[0].includes("\n")) {
      if (NOT_AN_END.test(text.slice(Math.max(0, m.index - 12), m.index + 1))) continue;
      // "…" or "?" inside speech that goes on in small letters: not the end.
      if (/^[a-z]/.test(text.slice(end, end + 1))) continue;
    }
    push(end);
  }
  if (start < text.length) push(text.length);
  return out;
}

/** Cuts one long paragraph into parts of at most `max` words, at the end of a sentence where there is one. */
function cut(paragraph: string, max: number): string[] {
  if (countWords(paragraph) <= max) return [paragraph];
  const parts: string[] = [];
  let part = "";
  let size = 0;
  const end = () => {
    if (part.trim()) parts.push(part.trim());
    part = "";
    size = 0;
  };
  for (const s of sentences(paragraph)) {
    const text = paragraph.slice(s.start, s.end);
    const n = countWords(text);
    if (size && size + n > max) end();
    if (n > max) {
      const words = text.trim().split(/\s+/);
      for (let i = 0; i < words.length; i += max) parts.push(words.slice(i, i + max).join(" "));
      continue;
    }
    part += text;
    size += n;
  }
  end();
  return parts;
}

/** Pages of about the same length. A chapter starts on a new page. */
export function paginate(raw: readonly RawChapter[], perPage = WORDS_PER_PAGE): Paged {
  const pages: PageText[] = [];
  const chapters: Paged["chapters"] = [];
  let words = 0;
  for (const chapter of raw) {
    const parts = chapter.paragraphs.map(tidyText).filter(Boolean).flatMap((p) => cut(p, perPage));
    if (!parts.length) continue;
    const c = chapters.length;
    chapters.push({ title: tidyText(chapter.title).slice(0, 200) || `Part ${c + 1}`, page: pages.length });
    let page: string[] = [];
    let size = 0;
    const end = () => {
      if (page.length) pages.push({ t: page.join("\n\n"), c });
      page = [];
      size = 0;
    };
    for (const part of parts) {
      const n = countWords(part);
      words += n;
      // A little over is better than a page of three lines.
      if (size && size + n > perPage * 1.15) end();
      page.push(part);
      size += n;
    }
    end();
    if (pages.length > MAX_PAGES) throw new Error("This book is too long. The most is 6,000 pages.");
  }
  return { pages, chapters, words };
}

const HEADING = /^(?:(?:chapter|part|book|act|section)\s+(?:[0-9]+|[ivxlcdm]+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty(?:[- ]\w+)?|thirty(?:[- ]\w+)?|the\s+\w+)\b.{0,80}|prologue|epilogue|introduction|preface|foreword|conclusion|afterword)\s*$/i;
export const isHeading = (line: string) => line.length <= 90 && HEADING.test(line.trim()) && !/[,;]$/.test(line.trim());

/** Splits running paragraphs into chapters at their headings. */
export function chaptersOf(paragraphs: readonly string[], title: string): RawChapter[] {
  const out: RawChapter[] = [{ title: "", paragraphs: [] }];
  for (const p of paragraphs) {
    if (isHeading(p)) out.push({ title: p.trim(), paragraphs: [] });
    else out.at(-1)!.paragraphs.push(p);
  }
  // A table of contents reads as headings with nothing under them: those fall away here.
  const kept = out.filter((c) => c.paragraphs.some((p) => p.trim()));
  return kept.map((c, i) => ({ ...c, title: c.title || (kept.length === 1 ? title : i === 0 ? "Opening pages" : `Part ${i + 1}`) }));
}

/** A plain text book: title and author from its first lines when it says them (as Project Gutenberg's do). */
export function readTxt(text: string, fileName: string): { title: string; author: string; chapters: RawChapter[] } {
  let body = text.replace(/\r\n?/g, "\n");
  const head = body.slice(0, 5000);
  // A file that opens with its title and "by …" on lines of their own.
  const top = /^\s*(.{2,120})\n\s*by[ \t]+(.{2,80})\n/i.exec(head);
  const title = /^Title:\s*(.+)$/m.exec(head)?.[1]?.trim() || top?.[1]?.trim() || nameOf(fileName);
  const author = /^Author:\s*(.+)$/m.exec(head)?.[1]?.trim() || top?.[2]?.trim() || "";
  const start = /^\*\*\* ?START OF.*$/m.exec(body);
  if (start) body = body.slice(start.index + start[0].length);
  const end = /^\*\*\* ?END OF.*$/m.exec(body);
  if (end) body = body.slice(0, end.index);
  const blocks = body.split(/\n\s*\n+/);
  // With hardly any empty lines, every line is a paragraph of its own.
  const paragraphs = (blocks.length > body.split("\n").length / 60 ? blocks : body.split("\n")).map(tidyText).filter(Boolean);
  return { title, author, chapters: chaptersOf(paragraphs, title) };
}

export const nameOf = (fileName: string) => tidyText(fileName.replace(/\.[a-z0-9]{2,5}$/i, "").replace(/_+|(?<=\w)-(?=\w)/g, " ")).slice(0, 200) || "My book";

// ───────────────────────── Lines of a PDF ─────────────────────────

export interface PdfLine {
  text: string;
  x: number;
  /** From the top of the page. */
  y: number;
  height: number;
  right: number;
}

const mark = (l: PdfLine) => l.text.toLowerCase().replace(/[0-9ivxlc]+/g, "#").replace(/\s+/g, " ").trim();
/** Paragraphs from the lines of every page: running titles and page numbers are left out, broken words and lines joined. */
export function pdfParagraphs(pages: readonly PdfLine[][]): { text: string; page: number }[] {
  const seen = new Map<string, number>();
  for (const lines of pages) for (const l of new Set([lines[0], lines.at(-1)])) if (l) seen.set(mark(l), (seen.get(mark(l)) ?? 0) + 1);
  const repeated = (l: PdfLine) => (seen.get(mark(l)) ?? 0) >= Math.max(3, pages.length * 0.15);
  const out: { text: string; page: number }[] = [];
  let open = false;
  pages.forEach((all, page) => {
    const lines = all.filter((l, i) => !((i === 0 || i === all.length - 1) && (repeated(l) || /^[\s\-–—]*(?:page\s*)?[0-9ivxlc]+[\s\-–—]*$/i.test(l.text))));
    if (!lines.length) return;
    const gaps = lines.slice(1).map((l, i) => l.y - lines[i]!.y).filter((g) => g > 0).sort((a, b) => a - b);
    const gap = gaps[Math.floor(gaps.length / 2)] ?? 0;
    const right = Math.max(...lines.map((l) => l.right));
    const lefts = lines.map((l) => l.x).sort((a, b) => a - b);
    const left = lefts[Math.floor(lefts.length / 2)]!;
    lines.forEach((l, i) => {
      const before = lines[i - 1];
      const last = out.at(-1);
      const ended = !last || /[.!?:”"’'…)\]]$/.test(last.text);
      const starts =
        !open ||
        !last ||
        isHeading(l.text) ||
        isHeading(last.text) ||
        (before
          ? l.y - before.y > gap * 1.5 || l.y < before.y || (l.x > left + l.height * 0.7 && ended) || (ended && before.right < right - (right - left) * 0.15) || Math.abs(l.height - before.height) > before.height * 0.25
          : ended);
      if (starts) out.push({ text: l.text, page });
      else if (/[a-zà-ÿ]-$/.test(last.text) && /^[a-zà-ÿ]/.test(l.text)) last.text = last.text.slice(0, -1) + l.text;
      else last.text += ` ${l.text}`;
      open = true;
    });
  });
  return out.map((p) => ({ ...p, text: tidyText(p.text) })).filter((p) => p.text);
}
