import { ExpenseError } from "@/features/expenses/server/service";
import { countWords } from "../model";

/**
 * Meanings and Tamil for what you select, from free services without a key: dictionaryapi.dev (Wiktionary), Datamuse and
 * MyMemory. Only the selected words are sent to them, never who asks or which book.
 */
export interface Meaning {
  text: string;
  /** False for a whole sentence: it has a translation but no dictionary entry. */
  isWord: boolean;
  /** The form found in the dictionary ("run" for "running"). */
  word: string;
  phonetic: string;
  meanings: { part: string; text: string }[];
  /** The shortest clear meaning. */
  simple: string;
  tamil: string;
  synonyms: string[];
  antonyms: string[];
  examples: string[];
}

async function read(url: string): Promise<unknown> {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(7000), cache: "no-store" });
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}
const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === "object") : []);
const str = (v: unknown, max = 600) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const unique = (words: string[], not: string) => [...new Set(words.map((w) => w.trim()).filter((w) => w && w.length <= 60 && w.toLowerCase() !== not.toLowerCase()))].slice(0, 8);

/** The forms to look for: the word itself, then the plain form it may come from. */
export function forms(word: string): string[] {
  const w = word.toLowerCase().replace(/[’']s$/, "");
  const out = [w];
  const add = (...x: string[]) => out.push(...x.filter((y) => y.length > 2));
  if (w.endsWith("ies")) add(`${w.slice(0, -3)}y`);
  if (w.endsWith("es")) add(w.slice(0, -2));
  if (w.endsWith("s") && !w.endsWith("ss")) add(w.slice(0, -1));
  if (w.endsWith("ied")) add(`${w.slice(0, -3)}y`);
  for (const end of ["ing", "ed"]) {
    if (!w.endsWith(end)) continue;
    const stem = w.slice(0, -end.length);
    if (/(.)\1$/.test(stem)) add(stem.slice(0, -1));
    add(stem, `${stem}e`);
  }
  if (w.endsWith("ly")) add(w.slice(0, -2));
  return [...new Set(out)];
}

/** The plain word a changed form comes from ("simple past and past participle of promise"), when the dictionary says so. */
export function plainForm(meanings: readonly { text: string }[]): string | null {
  for (const m of meanings) {
    const of = /^(?:\([^)]*\) ?)?(?:simple past|past|present participle|third-person|plural|comparative|superlative)\b[^.;:]* of (?:the verb )?["“']?([a-z'-]{2,40})["”']?\.?$/i.exec(m.text)?.[1];
    if (of) return of.toLowerCase();
  }
  return null;
}

/** What one dictionary answer says. Old and technical meanings come last. */
export function fromDictionary(answer: unknown): Omit<Meaning, "text" | "isWord" | "tamil"> | null {
  const entries = list(answer);
  if (!entries.length) return null;
  const word = str(entries[0]!.word, 100);
  const found = entries.flatMap((e) =>
    list(e.meanings).flatMap((m) =>
      list(m.definitions).map((d) => ({ part: str(m.partOfSpeech, 30), text: str(d.definition), example: str(d.example, 400), same: [d.synonyms, m.synonyms].flat().filter((x): x is string => typeof x === "string"), opposite: [d.antonyms, m.antonyms].flat().filter((x): x is string => typeof x === "string") })),
    ),
  ).filter((d) => d.text);
  if (!found.length) return null;
  const old = (t: string) => /^\((?:[^)]*\b(?:archaic|obsolete|dated|rare|historical|regular expressions|computing|mathematics|slang|vulgar|dialect)\b)/i.test(t);
  const ordered = [...found.filter((d) => !old(d.text)), ...found.filter((d) => old(d.text))];
  const top = ordered.slice(0, 4);
  return {
    word,
    phonetic: str(entries[0]!.phonetic, 100) || entries.flatMap((e) => list(e.phonetics).map((p) => str(p.text, 100))).find(Boolean) || "",
    meanings: top.map(({ part, text }) => ({ part, text })),
    simple: [...(old(top[1]?.text ?? "") ? top.slice(0, 1) : top.slice(0, 2))].sort((a, b) => a.text.length - b.text.length)[0]!.text,
    synonyms: unique(ordered.flatMap((d) => d.same), word),
    antonyms: unique(ordered.flatMap((d) => d.opposite), word),
    examples: ordered.map((d) => d.example).filter(Boolean).slice(0, 3),
  };
}

const unescape = (s: string) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
export async function toTamil(text: string): Promise<string> {
  const r = (await read(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=en|ta`)) as { responseStatus?: unknown; responseData?: { translatedText?: unknown } } | null;
  const said = Number(r?.responseStatus) === 200 ? unescape(str(r?.responseData?.translatedText, 1000)) : "";
  // Its notices ("daily limit reached") come as the translation, in English.
  return /[\u0B80-\u0BFF]/.test(said) ? said : "";
}
async function related(kind: "rel_syn" | "rel_ant", word: string): Promise<string[]> {
  return unique(list(await read(`https://api.datamuse.com/words?${kind}=${encodeURIComponent(word)}&max=8`)).map((w) => str(w.word, 60)), word);
}

export const MAX_LOOKUP = 480;
export async function lookUp(raw: string): Promise<Meaning> {
  const text = raw.replace(/\s+/g, " ").trim();
  if (!text) throw new ExpenseError("Select a word or a sentence.");
  // The translation service takes 500 bytes at a time.
  if (new TextEncoder().encode(text).length > MAX_LOOKUP) throw new ExpenseError("Select a shorter part: one or two sentences.");
  const bare = text.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "");
  const isWord = countWords(bare) <= 2 && /^[\p{L}'’ -]+$/u.test(bare);
  const blank: Meaning = { text, isWord, word: isWord ? bare : "", phonetic: "", meanings: [], simple: "", tamil: "", synonyms: [], antonyms: [], examples: [] };
  if (!isWord) return { ...blank, tamil: await toTamil(text) };
  const entry = async (form: string) => fromDictionary(await read(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(form)}`));
  const find = async () => {
    for (const form of forms(bare)) {
      const found = await entry(form);
      if (!found) continue;
      const plain = plainForm(found.meanings);
      return (plain && plain !== form && (await entry(plain))) || found;
    }
    return null;
  };
  const [found, tamil] = await Promise.all([find(), toTamil(bare.toLowerCase())]);
  const word = found?.word || bare;
  const [synonyms, antonyms] = await Promise.all([found?.synonyms.length ? found.synonyms : related("rel_syn", word), found?.antonyms.length ? found.antonyms : related("rel_ant", word)]);
  return { ...blank, ...found, word, tamil, synonyms, antonyms };
}
