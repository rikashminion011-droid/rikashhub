import { countWords, type Mode, type ReadData } from "./model";
import { sentences } from "./text";

/**
 * The free companion: no AI service and no key. It works only from the pages you have reached: finds what the book said
 * about someone, sums up a page with its own sentences, asks for your view, takes the other side, and corrects common
 * slips in English. Claude answers in its place when the site has a key (server/companion.ts).
 */

export interface KnownPage {
  n: number;
  t: string;
}
export interface Answer {
  text: string;
  fixes: ReadData<"read-talk">["fixes"];
}

// ───────────────────────── English ─────────────────────────

const plus = (v: string) => (/(?:o|ch|sh|ss|x)$/.test(v) ? `${v}es` : /[^aeiou]y$/.test(v) ? `${v.slice(0, -1)}ies` : `${v}s`);
const DOES = "think|feel|like|want|know|believe|love|hate|climb|go|come|say|tell|live|work|need|look|seem|make|take|give|try|help|understand|run|speak|walk|wait|keep|become|cry|find";
/** After these, "she climb" is right: "did she climb", "let her and he go". */
const HELPED = "(?<!\\b(?:did|does|do|can|could|will|would|shall|should|may|might|must|let|lets|make|makes|made|help|helped|saw|see|watch|heard|suggest|insist|insisted|suggested|and|or) )";
const SLIPS: { re: RegExp; to: string | ((...m: string[]) => string); why: string }[] = [
  { re: /\b(he|she|it) don'?t\b/gi, to: (_, a) => `${a} doesn't`, why: "With he, she and it, use “doesn't”." },
  { re: new RegExp(`\\bi (${DOES}|see|read|agree)s\\b`, "gi"), to: (_, v) => `I ${v}`, why: "With I, use the plain verb." },
  { re: new RegExp(`${HELPED}\\b(he|she) (${DOES})\\b`, "gi"), to: (_, a, v) => `${a} ${plus(v!.toLowerCase())}`, why: "With he and she, the verb takes an “s”." },
  { re: /\b(he|she|it) have\b(?! to be\b)/gi, to: (_, a) => `${a} has`, why: "With he, she and it, use “has”." },
  { re: /\b(they|we|you) was\b/gi, to: (_, a) => `${a} were`, why: "With they, we and you, use “were”." },
  { re: /\b(i|he|she|it) were (?=\w+ing\b)/gi, to: (_, a) => `${a} was `, why: "With I, he, she and it, use “was”." },
  { re: /\bdid(n'?t| not) (went|saw|came|knew|took|gave|told|said|made|got|felt|thought|left|found|wanted|liked|understood)\b/gi, to: (_, a, v) => `did${a} ${({ went: "go", saw: "see", came: "come", knew: "know", took: "take", gave: "give", told: "tell", said: "say", made: "make", got: "get", felt: "feel", thought: "think", left: "leave", found: "find", wanted: "want", liked: "like", understood: "understand" } as Record<string, string>)[v!.toLowerCase()]}`, why: "After “did” or “didn't”, use the plain verb." },
  { re: /\bmore (better|worse|easier|harder|stronger|bigger|smaller|happier|nicer)\b/gi, to: (_, a) => a!, why: "The word already means “more”, so “more” is not needed." },
  { re: /\bmost (best|worst|easiest|hardest|strongest|biggest|happiest)\b/gi, to: (_, a) => a!, why: "The word already means “most”." },
  { re: /\bi am agree\b/gi, to: "I agree", why: "“Agree” is a verb, so it needs no “am”." },
  { re: /\bdiscuss(ed|ing)? about\b/gi, to: (_, a) => `discuss${a ?? ""}`, why: "“Discuss” is used without “about”." },
  { re: /\b(return|reply|revert)(ed)? back\b/gi, to: (_, a, b) => `${a}${b ?? ""}`, why: "The word already means “back”." },
  { re: /\bcould of\b/gi, to: "could have", why: "It is “could have” (it sounds like “of”)." },
  { re: /\b(should|would) of\b/gi, to: (_, a) => `${a} have`, why: "It is “have” (it sounds like “of”)." },
  { re: /\bone of the (character|person|reason|book|thing|part|friend)\b/gi, to: (_, a) => `one of the ${a === "person" ? "people" : `${a}s`}`, why: "After “one of the”, use the plural." },
  { re: /\bpeoples\b/gi, to: "people", why: "“People” is already plural." },
  { re: /\b(informations|advices|furnitures|equipments)\b/gi, to: (m) => m.slice(0, -1), why: "This word has no plural form." },
  { re: /\bi (am|was) (understand|think|know|feel|like|want|believe)\b/gi, to: (_, __, v) => `I ${v}`, why: "Use the verb without “am” or “was”." },
  { re: /\bsince (two|three|four|five|six|ten|many|some|\d+) (days|weeks|months|years|hours)\b/gi, to: (_, a, b) => `for ${a} ${b}`, why: "Use “for” with a length of time, “since” with a starting point." },
  { re: /\bthe (him|her|them)\b/gi, to: (_, a) => a!, why: "No “the” before him, her or them." },
  { re: /\bvery much (good|bad|nice|happy|sad)\b/gi, to: (_, a) => `very ${a}`, why: "Use “very” alone before this word." },
  { re: /\ba (?=(?:interesting|emotional|important|old|angry|honest|amazing|excellent|easy|idea|example|unusual)\b)/gi, to: "an ", why: "Use “an” before a vowel sound." },
];

/** Common slips in what was written, each with the better way. At most three, so it never feels like a test. */
export function fixEnglish(text: string, people: readonly string[] = []): Answer["fixes"] {
  const fixes: Answer["fixes"] = [];
  // One person of the book with "are".
  const are = people.length ? [{ re: new RegExp(`(?<!\\b(?:and|or|like|with|of) )\\b(${people.join("|")}) are\\b`, "g"), to: (_: string, a?: string) => `${a} is`, why: "One person takes “is”." }] : [];
  for (const { re, to, why } of [...are, ...SLIPS] as typeof SLIPS) {
    const m = new RegExp(re.source, re.flags.replace("g", "")).exec(text);
    if (!m) continue;
    const better = (typeof to === "string" ? to : to(...(m as unknown as string[]))).replace(/^i\b/, "I");
    // Only what changes; a single word takes the next one with it, so it can be recognised.
    const tail = /\s/.test(m[0].trim()) ? "" : (/^\s*[\p{L}']+/u.exec(text.slice(m.index + m[0].length))?.[0] ?? "");
    fixes.push({ said: (m[0] + tail).trim().slice(0, 400), better: (better + tail).trim().slice(0, 400), why });
    if (fixes.length === 3) break;
  }
  return fixes;
}

// ───────────────────────── The pages ─────────────────────────

const COMMON = new Set("the a an and or but if then than so as of in on at to for from by with without into onto over under up down out off about after before again i you he she it we they me him her us them my your his its our their this that these those is are was were be been being am do does did done have has had having not no nor can could will would shall should may might must there here what which who whom whose when where why how all any both each few more most other some such only own same too very just because while during said one two also even still well back now much many like upon yet ever never page book story chapter think feel tell explain mean means happened happen".split(" "));
const words = (t: string) => (t.toLowerCase().match(/[\p{L}']+/gu) ?? []).filter((w) => w.length > 2 && !COMMON.has(w));
const splitUp = (p: KnownPage) => sentences(p.t).map((s) => ({ n: p.n, t: p.t.slice(s.start, s.end).replace(/\s+/g, " ").trim() })).filter((s) => countWords(s.t) >= 4);

/** The names met most often: words with a capital in the middle of a sentence. */
export function names(pages: readonly KnownPage[]): string[] {
  const seen = new Map<string, number>();
  for (const p of pages) for (const m of p.t.matchAll(/(?<=[\p{Ll},;] )(\p{Lu}\p{Ll}{2,})\b/gu)) if (!/^(?:Mr|Mrs|Miss|Sir|Lord|Lady|God|English|Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|January|February|March|April|May|June|July|August|September|October|November|December)$/.test(m[1]!)) seen.set(m[1]!, (seen.get(m[1]!) ?? 0) + 1);
  return [...seen].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).map(([w]) => w).slice(0, 12);
}

/** The sentences that carry most of a text, in their own order. */
export function gist(pages: readonly KnownPage[], count: number): { n: number; t: string }[] {
  const all = once(pages.flatMap(splitUp));
  const weight = new Map<string, number>();
  for (const s of all) for (const w of new Set(words(s.t))) weight.set(w, (weight.get(w) ?? 0) + 1);
  return all
    .map((s, i) => ({ s, i, score: words(s.t).reduce((a, w) => a + (weight.get(w) ?? 0), 0) / Math.sqrt(8 + countWords(s.t)) - (countWords(s.t) > 45 ? 2 : 0) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, count)
    .sort((a, b) => a.i - b.i)
    .map((x) => x.s);
}
/** Sentences that speak of what was asked, the newest pages first among equals. */
export function passages(pages: readonly KnownPage[], question: string, count: number): { n: number; t: string }[] {
  const asked = new Set(words(question));
  if (!asked.size) return [];
  return once(pages.flatMap(splitUp))
    .map((s) => ({ s, score: [...new Set(words(s.t))].filter((w) => asked.has(w) || (w.endsWith("s") && asked.has(w.slice(0, -1)))).length }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || b.s.n - a.s.n)
    .slice(0, count)
    .map((x) => x.s)
    .sort((a, b) => a.n - b.n);
}

const pick = <T,>(list: readonly T[], seed: number): T => list[Math.abs(seed) % list.length]!;
const quote = (s: { n: number; t: string }) => {
  const t = s.t.length > 260 ? `${s.t.slice(0, 257)}…` : s.t;
  return `${/["“]/.test(t) ? t : `“${t}”`} (page ${s.n + 1})`;
};
/** The same sentence may stand in a book more than once; it is shown once. */
const once = (list: { n: number; t: string }[]) => list.filter((s, i) => list.findIndex((x) => x.t === s.t) === i);

const ASK: Record<Mode, readonly string[]> = {
  BUDDY: ["What did you feel when you read that?", "Would you have done the same as {who}?", "Do you like {who} so far? Why, or why not?", "Does this remind you of someone you know?"],
  THINKER: ["What do you think this says about people in real life?", "Is {who} acting from fear, hope or habit? What makes you say so?", "If this happened to you, what would it change in how you live?", "Which value is being tested here?"],
  DEVIL: ["What is the strongest reason someone could give against your view?", "What if {who} is right and everyone else is wrong? Could you defend that?", "Would you still think so if {who} were your closest friend?"],
  MENTOR: ["Tell me in two or three sentences what happened on this page, in your own words.", "How would you describe {who} with three adjectives? Make a full sentence of each.", "Can you say that again using “because” or “although”?"],
  ANALYST: ["What does {who} want here, and what stands in the way?", "What other choice was possible, and what might have followed?", "Why do you think the writer shows us this now?"],
};
const COUNTER = ["I see it a little differently. You may be judging by how it ended, but at that moment there was less to go on.", "Let me push back gently: a person can do the right thing for a selfish reason. Does that change your view?", "That is fair, but there is another side. What looks like weakness can also be patience.", "I'm not fully convinced. If everyone acted that way, would it still be right?"];
const AGREE = ["That's a thoughtful way to see it.", "I like how you put that.", "Interesting. I had not weighed it quite like that.", "I can see why you say so."];

/** An answer from the pages reached. `turn` is how many messages came before, so the same words do not come back at once. */
export function freeAnswer({ text, mode, pages, page, turn, fix }: { text: string; mode: Mode; pages: readonly KnownPage[]; page: number; turn: number; fix: boolean }): Answer {
  const here = pages.filter((p) => p.n === page);
  const recent = pages.slice(-6);
  const who = names(recent)[0] ?? names(pages)[0];
  const ask = () => {
    const list = ASK[mode].filter((q) => who || !q.includes("{who}"));
    return pick(list, turn).replace("{who}", who ?? "");
  };
  const fixes = fix || mode === "MENTOR" ? fixEnglish(text, names(pages)) : [];
  const low = text.toLowerCase();
  const say = (t: string): Answer => ({ text: t, fixes });
  if (!pages.length) return say("Open a page of the book first, then we can talk about it.");

  if (/\b(what (happens|will happen) (next|later|at the end|in the end)|how does (it|this|the (book|story)) end|ending|spoil|next chapter)\b/.test(low)) return say(`I only know the book up to page ${Math.max(...pages.map((p) => p.n)) + 1}, like you, so I can't tell what comes next. What do you expect, and what makes you think so?`);

  if (/\b(summar|recap|what happened|so far|remind me)\b/.test(low)) {
    const range = /\b(page|this)\b/.test(low) ? here : pages.slice(-12);
    const lines = gist(range.length ? range : recent, 4);
    return say(lines.length ? `Here are the lines that carry ${range === here ? "this page" : "the last pages"}:\n\n${lines.map((l) => `- ${quote(l)}`).join("\n")}\n\n${ask()}` : `There is very little text here yet. ${ask()}`);
  }
  if (/\b(explain|confus|don'?t understand|did ?n'?t understand|difficult|meaning of|what does .+ mean|simplif)\b/.test(low)) {
    const quoted = /["“]([^"”]{8,})["”]/.exec(text)?.[1];
    const near = quoted ? passages(pages, quoted, 2) : gist(here.length ? here : recent, 3);
    return say(`${quoted ? "Around that line, the book says:" : "The heart of this page is in these lines:"}\n\n${near.map((l) => `- ${quote(l)}`).join("\n")}\n\nRead them slowly, one after the other. For a hard word, select it on the page: you get its meaning and Tamil. Which line is still unclear?`);
  }
  const named = names(pages).filter((n) => low.includes(n.toLowerCase()));
  const question = /\?\s*$|^(who|what|why|when|where|how|which|is|are|did|does|do|was|were|can|tell me)\b/.test(low.trim());
  const about = question || (named.length && countWords(text) <= 3) ? passages(pages, text, 3) : [];
  if (about.length) return say(`${named.length ? `This is what the book has shown us of ${named[0]}:` : "The closest the book comes to that, so far:"}\n\n${about.map((l) => `- ${quote(l)}`).join("\n")}\n\n${ask()}`);
  if (question) return say(`I can't find that in the pages we have read. ${ask()}`);
  // An opinion.
  const line = (named.length ? passages(recent, text, 1) : gist(here.length ? here : recent, 1))[0];
  const first = mode === "DEVIL" ? pick(COUNTER, turn) : pick(AGREE, turn);
  return say([first, line && turn % 2 === 0 ? `This line comes to my mind: ${quote(line)}` : "", ask()].filter(Boolean).join("\n\n"));
}

/** The first words of a conversation, or a nudge when you open the companion on a new page. */
export function opener(mode: Mode, pages: readonly KnownPage[], page: number): string {
  const who = names(pages.slice(-6))[0];
  const q = pick(ASK[mode].filter((x) => who || !x.includes("{who}")), page).replace("{who}", who ?? "");
  return `You are on page ${page + 1}. ${q}`;
}
