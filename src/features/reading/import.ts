import { chaptersOf, isHeading, nameOf, paginate, pdfParagraphs, readTxt, tidyText, type Paged, type PdfLine, type RawChapter } from "./text";
import { Zip } from "./zip";

/** Reads a book file in the browser. Only its text and a small cover are sent to My Hub; the file itself never leaves the device. */
export interface ReadBook extends Paged {
  title: string;
  author: string;
  format: "PDF" | "EPUB" | "TXT";
  cover: Blob | null;
}
/** A problem to show as it is. */
export class BookError extends Error {}
export const MAX_BOOK_BYTES = 150_000_000;

export async function readBook(file: File, told: (percent: number) => void): Promise<ReadBook> {
  if (file.size === 0) throw new BookError("That file is empty.");
  if (file.size > MAX_BOOK_BYTES) throw new BookError("That file is too large. The most is 150 MB.");
  const data = new Uint8Array(await file.arrayBuffer());
  const head = String.fromCharCode(...data.subarray(0, 5));
  const kind = head === "%PDF-" ? "PDF" : head.startsWith("PK") ? "EPUB" : /\.(txt|text)$/i.test(file.name) || file.type === "text/plain" ? "TXT" : null;
  if (!kind) throw new BookError("Choose a PDF, EPUB or TXT file.");
  const raw = kind === "PDF" ? await readPdf(data, file.name, told) : kind === "EPUB" ? await readEpub(data, file.name, told) : { ...readTxt(plainText(data), file.name), cover: null };
  let paged: Paged;
  try {
    // The page shows a chapter's title above it, so it is not said twice.
    const bare = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "");
    paged = paginate(raw.chapters.map((c) => (c.paragraphs.length > 1 && bare(c.title) && bare(c.paragraphs[0]!) === bare(c.title) ? { ...c, paragraphs: c.paragraphs.slice(1) } : c)));
  } catch (error) {
    throw new BookError((error as Error).message);
  }
  if (paged.words < 20) throw new BookError(kind === "PDF" ? "No text was found. This PDF is probably scanned pictures of pages, which cannot be read as text." : "No text was found in that file.");
  return { title: raw.title, author: raw.author, cover: raw.cover, format: kind, ...paged };
}

function plainText(data: Uint8Array): string {
  if (data[0] === 0xff && data[1] === 0xfe) return new TextDecoder("utf-16le").decode(data);
  if (data[0] === 0xfe && data[1] === 0xff) return new TextDecoder("utf-16be").decode(data);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(data);
  } catch {
    return new TextDecoder("windows-1252").decode(data);
  }
}

async function toCover(draw: (c: CanvasRenderingContext2D) => void | Promise<void>, width: number, height: number): Promise<Blob | null> {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width);
  canvas.height = Math.round(height);
  const c = canvas.getContext("2d");
  if (!c) return null;
  c.fillStyle = "#fff";
  c.fillRect(0, 0, canvas.width, canvas.height);
  await draw(c);
  return new Promise((done) => canvas.toBlob(done, "image/jpeg", 0.82));
}

// ───────────────────────── PDF ─────────────────────────

async function readPdf(data: Uint8Array<ArrayBuffer>, fileName: string, told: (percent: number) => void) {
  const { getDocumentProxy } = await import("unpdf");
  let pdf: Awaited<ReturnType<typeof getDocumentProxy>>;
  try {
    pdf = await getDocumentProxy(data);
  } catch (error) {
    throw new BookError(/password/i.test(String(error)) ? "This PDF has a password. Save a copy without it first." : "That PDF could not be opened. It may be damaged.");
  }
  const info = ((await pdf.getMetadata().catch(() => null))?.info ?? {}) as { Title?: unknown; Author?: unknown };
  const said = (v: unknown) => (typeof v === "string" ? tidyText(v).slice(0, 200) : "");
  const title = said(info.Title);
  const pages: PdfLine[][] = [];
  let cover: Blob | null = null;
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    const view = page.getViewport({ scale: 1 });
    if (n === 1) {
      const scale = Math.min(2, 420 / view.width);
      const shown = page.getViewport({ scale });
      cover = await toCover(async (c) => void (await page.render({ canvasContext: c, canvas: c.canvas, viewport: shown }).promise), shown.width, shown.height).catch(() => null);
    }
    const content = await page.getTextContent();
    const lines: PdfLine[] = [];
    let line: PdfLine | null = null;
    for (const item of content.items) {
      if (!("str" in item)) continue;
      const x = item.transform[4] as number;
      const y = view.height - (item.transform[5] as number);
      const height = item.height || Math.abs(item.transform[3] as number) || 10;
      if (item.str.trim()) {
        if (line && Math.abs(line.y - y) < height * 0.6) {
          const space = x - line.right > height * 0.15 && !/\s$/.test(line.text) && !/^\s/.test(item.str) ? " " : "";
          line.text += space + item.str;
          line.right = Math.max(line.right, x + item.width);
          line.height = Math.max(line.height, height);
        } else {
          line = { text: item.str, x, y, height, right: x + item.width };
          lines.push(line);
        }
      } else if (line && item.str) line.text += " ";
    }
    pages.push(lines.map((l) => ({ ...l, text: l.text.trim() })));
    page.cleanup();
    told(Math.round((n / pdf.numPages) * 100));
  }
  const paragraphs = pdfParagraphs(pages);

  // The PDF's own contents list tells the chapters better than the look of a line.
  const starts: { title: string; page: number }[] = [];
  const outline = (await pdf.getOutline().catch(() => null)) as { title: string; dest: unknown }[] | null;
  for (const item of outline ?? []) {
    try {
      const dest = (typeof item.dest === "string" ? await pdf.getDestination(item.dest) : item.dest) as unknown[] | null;
      if (dest?.[0]) starts.push({ title: tidyText(item.title), page: typeof dest[0] === "number" ? dest[0] : await pdf.getPageIndex(dest[0] as Parameters<typeof pdf.getPageIndex>[0]) });
    } catch {
      // A broken entry of the contents list: the chapter before it simply goes on.
    }
  }
  await pdf.cleanup();
  const bookTitle = title && !/^(untitled|microsoft word)|\.(docx?|indd|pdf|qxd)$/i.test(title) ? title : nameOf(fileName);
  let chapters: RawChapter[];
  if (starts.length >= 2) {
    starts.sort((a, b) => a.page - b.page);
    chapters = [{ title: "Opening pages", paragraphs: [] }, ...starts.map((s) => ({ title: s.title, paragraphs: [] as string[] }))];
    for (const p of paragraphs) chapters[starts.findLastIndex((s) => s.page <= p.page) + 1]!.paragraphs.push(p.text);
  } else chapters = chaptersOf(paragraphs.map((p) => p.text), bookTitle);
  return { title: bookTitle, author: said(info.Author), cover, chapters };
}

// ───────────────────────── EPUB ─────────────────────────

const BLOCK = "p,h1,h2,h3,h4,h5,h6,li,blockquote,pre,dt,dd,figcaption,td,div,section,article";
const local = (root: Document | Element, name: string) => [...root.getElementsByTagName("*")].filter((e) => e.localName === name);
const parse = (text: string, type: DOMParserSupportedType) => new DOMParser().parseFromString(text, type);
/** A path inside the book, from the file that names it. */
function pathFrom(base: string, href: string): string {
  const parts = base.split("/").slice(0, -1);
  let clean = href.split("#")[0]!;
  try {
    clean = decodeURIComponent(clean);
  } catch {
    // Written with a bare %: used as it is.
  }
  for (const p of clean.split("/")) {
    if (p === "..") parts.pop();
    else if (p && p !== ".") parts.push(p);
  }
  return parts.join("/");
}

async function readEpub(data: Uint8Array<ArrayBuffer>, fileName: string, told: (percent: number) => void) {
  let zip: Zip;
  try {
    zip = Zip.open(data);
  } catch {
    throw new BookError("That EPUB could not be opened. It may be damaged.");
  }
  const container = await zip.text("META-INF/container.xml");
  const opfPath = container && local(parse(container, "text/xml"), "rootfile")[0]?.getAttribute("full-path");
  const opfText = opfPath && (await zip.text(opfPath));
  if (!opfPath || !opfText) throw new BookError("That file is not an EPUB book.");
  const locked = await zip.text("META-INF/encryption.xml");
  // Fonts alone may be scrambled; locked chapters cannot be read.
  if (locked && local(parse(locked, "text/xml"), "CipherReference").some((e) => /\.x?html?$/i.test(e.getAttribute("URI") ?? ""))) throw new BookError("This EPUB is copy-protected by its shop, so it can only be opened in that shop's app.");

  const opf = parse(opfText, "text/xml");
  const items = new Map(local(opf, "item").map((i) => [i.getAttribute("id") ?? "", { path: pathFrom(opfPath, i.getAttribute("href") ?? ""), type: i.getAttribute("media-type") ?? "", props: i.getAttribute("properties") ?? "" }]));
  const title = tidyText(local(opf, "title")[0]?.textContent ?? "") || nameOf(fileName);
  const author = local(opf, "creator").map((e) => tidyText(e.textContent ?? "")).filter(Boolean).join(", ").slice(0, 200);

  // Chapter names: the book's own contents list, new style (nav) or old (ncx).
  const names = new Map<string, string>();
  const nav = [...items.values()].find((i) => i.props.split(" ").includes("nav"));
  const ncx = [...items.values()].find((i) => i.type === "application/x-dtbncx+xml");
  const navText = nav && (await zip.text(nav.path));
  if (navText) {
    const list = [...parse(navText, "text/html").querySelectorAll("nav")].find((n) => /toc/.test(n.getAttribute("epub:type") ?? "toc"));
    for (const a of list?.querySelectorAll("a[href]") ?? []) {
      const path = pathFrom(nav.path, a.getAttribute("href")!);
      if (!names.has(path)) names.set(path, tidyText(a.textContent ?? ""));
    }
  }
  const ncxText = !names.size && ncx ? await zip.text(ncx.path) : null;
  if (ncxText && ncx)
    for (const point of local(parse(ncxText, "text/xml"), "navPoint")) {
      const path = pathFrom(ncx.path, local(point, "content")[0]?.getAttribute("src") ?? "");
      if (path && !names.has(path)) names.set(path, tidyText(local(point, "text")[0]?.textContent ?? ""));
    }

  const spine = local(opf, "itemref").map((r) => items.get(r.getAttribute("idref") ?? "")).filter((i) => i && i !== nav);
  const chapters: RawChapter[] = [];
  for (const [i, item] of spine.entries()) {
    const text = await zip.text(item!.path);
    if (text) {
      // Parsed only for its words: nothing in it runs or is shown as it is.
      const doc = parse(text, "text/html");
      for (const e of doc.querySelectorAll("script,style,nav,head,svg,math annotation")) e.remove();
      for (const e of doc.querySelectorAll("br")) e.replaceWith("\n");
      const blocks = [...(doc.body?.querySelectorAll(BLOCK) ?? [])].filter((e) => !e.querySelector(BLOCK));
      const paragraphs = (blocks.length ? blocks.map((e) => e.textContent ?? "") : [doc.body?.textContent ?? ""]).map(tidyText).filter(Boolean);
      const heading = tidyText(doc.querySelector("h1,h2,h3")?.textContent ?? "");
      const name = names.get(item!.path) || (heading.length <= 120 ? heading : "");
      if (paragraphs.length) {
        const own = name || (paragraphs[0] && isHeading(paragraphs[0]) ? paragraphs[0] : "");
        if (own || !chapters.length) chapters.push({ title: own || "Opening pages", paragraphs });
        // A chapter cut into several files goes on.
        else chapters.at(-1)!.paragraphs.push(...paragraphs);
      }
    }
    told(Math.round(((i + 1) / spine.length) * 100));
  }

  const coverId = local(opf, "meta").find((m) => m.getAttribute("name") === "cover")?.getAttribute("content") ?? "";
  const picture = [...items.values()].find((i) => i.props.split(" ").includes("cover-image")) ?? items.get(coverId) ?? [...items.entries()].find(([id, i]) => i.type.startsWith("image/") && /cover/i.test(id + i.path))?.[1];
  let cover: Blob | null = null;
  if (picture?.type.startsWith("image/")) {
    try {
      const bytes = await zip.bytes(picture.path);
      if (bytes) {
        const image = await createImageBitmap(new Blob([bytes], { type: picture.type }));
        const scale = Math.min(1, 420 / image.width);
        cover = await toCover((c) => c.drawImage(image, 0, 0, image.width * scale, image.height * scale), image.width * scale, image.height * scale);
      }
    } catch {
      // A picture of a kind the browser cannot draw: the shelf draws a cover of its own.
    }
  }
  return { title: title.slice(0, 200), author, cover, chapters };
}
