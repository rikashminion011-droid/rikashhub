import { heardOnPhone, phoneSpeech } from "@/features/native-app/phone";
import type { VoiceStyle } from "./model";
import { sentences } from "./text";

/** Reading aloud and listening: the browser's own voices, or in the phone app the phone's. Both are free and need no key. */
export interface VoiceInfo {
  id: string;
  name: string;
  /** "en-IN". */
  lang: string;
  /** Guessed from its name; null when the name does not tell. */
  gender: "female" | "male" | null;
}

const FEMALE = /\b(female|woman|zira|heera|kalpana|hazel|susan|linda|catherine|jenny|aria|neerja|pallavi|sonia|libby|michelle|ana|emma|ava|natasha|clara|molly|luna|samantha|karen|moira|tessa|fiona|veena|victoria|allison|serena|kate|martha|nicky|siri female|valluvar female|swara|sapna|shruti|google us english|google हिन्दी)\b/i;
const MALE = /\b(male|man|david|mark|ravi|george|james|richard|sean|guy|ryan|prabhat|valluvar|william|liam|thomas|christopher|eric|roger|steffan|brian|andrew|daniel|alex|fred|rishi|aaron|arthur|gordon|oliver|lee|hemant|madhur|mohan)\b/i;
export const genderOf = (name: string): VoiceInfo["gender"] => (/\bfemale\b/i.test(name) ? "female" : /\bmale\b/i.test(name) ? "male" : FEMALE.test(name) ? "female" : MALE.test(name) ? "male" : null);
export function accentOf(lang: string): string {
  try {
    return new Intl.DisplayNames(["en"], { type: "language", languageDisplay: "standard" }).of(lang.replace("_", "-")) ?? lang;
  } catch {
    return lang;
  }
}

const web = () => (typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null);
export const canSpeak = () => !!phoneSpeech() || !!web();

/** English and Indian languages first, then the rest. */
const rank = (v: VoiceInfo) => (/^en[-_]IN/i.test(v.lang) ? 0 : /^en/i.test(v.lang) ? 1 : /^ta/i.test(v.lang) ? 2 : /[-_]IN$/i.test(v.lang) ? 3 : 4);
export async function listVoices(): Promise<VoiceInfo[]> {
  const phone = phoneSpeech();
  let found: VoiceInfo[] = [];
  if (phone) {
    const { voices } = await phone.voices();
    const count = new Map<string, number>();
    found = voices.map((v) => {
      const n = (count.get(v.lang) ?? 0) + 1;
      count.set(v.lang, n);
      return { id: v.id, lang: v.lang, name: `Voice ${n}`, gender: genderOf(v.id) };
    });
  } else {
    const synth = web();
    if (!synth) return [];
    // Chrome loads its list a moment after it is first asked.
    for (let i = 0; i < 20 && !synth.getVoices().length; i++) await new Promise((r) => setTimeout(r, 100));
    found = synth.getVoices().map((v) => ({ id: v.voiceURI, name: v.name.replace(/^Microsoft |^Google /, "").replace(/ - .*| Online \(Natural\)/g, ""), lang: v.lang.replace("_", "-"), gender: genderOf(v.name) }));
  }
  return found.sort((a, b) => rank(a) - rank(b) || a.lang.localeCompare(b.lang) || a.name.localeCompare(b.name));
}

export interface Manner {
  voice: string;
  rate: number;
  pitch: number;
  volume: number;
  style: VoiceStyle;
}
const within = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
/** How a style reads one sentence: its speed and pitch, and the rest after it in ms. */
export function delivery(text: string, m: Pick<Manner, "rate" | "pitch" | "style">): { rate: number; pitch: number; rest: number } {
  const t = text.trim();
  const speech = /^["“‘']/.test(t);
  const asks = /\?["”’']?$/.test(t);
  const shouts = /!["”’']?$/.test(t);
  const trails = /(?:…|\.\.\.)["”’']?$/.test(t);
  const [rate, pitch, rest] = {
    NATURAL: [1, 1, 90],
    CALM: [0.88, 0.95, 380],
    PROFESSIONAL: [1.03, 0.96, 140],
    EXPRESSIVE: [shouts ? 1.08 : trails ? 0.9 : 1, asks ? 1.12 : shouts ? 1.16 : speech ? 1.07 : 1, trails ? 420 : 160],
    DRAMATIC: [shouts ? 1.05 : trails ? 0.78 : 0.9, shouts ? 1.15 : speech ? 1.08 : 0.88, trails ? 750 : 420],
    STORY: [speech ? 1 : 0.94, speech ? 1.14 : asks ? 1.06 : 1, speech ? 200 : 280],
  }[m.style] as [number, number, number];
  return { rate: within(m.rate * rate, 0.4, 2.5), pitch: within(m.pitch * pitch, 0.3, 2), rest: Math.round(rest / Math.max(0.6, m.rate)) };
}

let turn = 0;
/** Says one piece of text. True when it was said to the end, false when it was stopped. */
export async function speak(text: string, m: Manner): Promise<boolean> {
  const mine = ++turn;
  const how = delivery(text, m);
  const phone = phoneSpeech();
  let said: boolean;
  if (phone) said = (await phone.speak({ text, voice: m.voice, rate: how.rate, pitch: how.pitch, volume: m.volume })).done;
  else {
    const synth = web();
    if (!synth) throw new Error("This browser cannot read aloud.");
    synth.cancel();
    said = await new Promise<boolean>((done, fail) => {
      const u = new SpeechSynthesisUtterance(text);
      const voice = synth.getVoices().find((v) => v.voiceURI === m.voice);
      if (voice) {
        u.voice = voice;
        u.lang = voice.lang;
      } else u.lang = "en-IN";
      u.rate = how.rate;
      u.pitch = how.pitch;
      u.volume = m.volume;
      let began = false;
      u.onstart = () => {
        began = true;
      };
      // Some browsers have the voices but no sound, and "end" at once: reading on would race through the book.
      u.onend = () => (mine !== turn ? done(false) : began || !/[\p{L}\p{N}]/u.test(text) ? done(true) : fail(new Error("This browser did not make any sound. Choose another voice, or use Chrome or Edge.")));
      u.onerror = (e) => (e.error === "interrupted" || e.error === "canceled" ? done(false) : e.error === "not-allowed" ? fail(new Error("Press play again to start the voice.")) : fail(new Error("That voice did not work. Choose another one.")));
      synth.speak(u);
    });
  }
  if (said && mine === turn && how.rest) await new Promise((r) => setTimeout(r, how.rest));
  return said && mine === turn;
}
/** A longer text, sentence by sentence: voices cut off a long one. */
export async function speakAll(text: string, m: Manner): Promise<void> {
  for (const s of sentences(text)) if (!(await speak(text.slice(s.start, s.end), m))) return;
}
export function hush() {
  turn++;
  const phone = phoneSpeech();
  if (phone) void phone.hush();
  else web()?.cancel();
}

// ───────────────────────── Listening ─────────────────────────

interface Recognition {
  lang: string;
  interimResults: boolean;
  onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
  onerror: (e: { error: string }) => void;
  onend: () => void;
  start(): void;
  stop(): void;
}
type Maker = new () => Recognition;
const recognizer = () => {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as { SpeechRecognition?: Maker; webkitSpeechRecognition?: Maker };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};
export const canListen = () => !!phoneSpeech() || !!recognizer();

/** Listens once and gives the words, or "" when nothing was said. `partly` is told the words while they come. */
export function listen(partly: (words: string) => void): { words: Promise<string>; stop: () => void } {
  if (phoneSpeech()) return { words: heardOnPhone(), stop: () => undefined };
  const Make = recognizer();
  if (!Make) return { words: Promise.reject(new Error("This browser cannot listen. Use Chrome or Edge, or type.")), stop: () => undefined };
  const r = new Make();
  r.lang = "en-IN";
  r.interimResults = true;
  let heard = "";
  const words = new Promise<string>((done, fail) => {
    r.onresult = (e) => {
      heard = Array.from(e.results, (x) => x[0]!.transcript).join(" ").trim();
      partly(heard);
    };
    r.onerror = (e) => {
      if (e.error === "no-speech" || e.error === "aborted") done(heard);
      else fail(new Error(e.error === "not-allowed" ? "Allow the microphone for My Hub in your browser, then try again." : "The microphone did not work. Try again, or type."));
    };
    r.onend = () => done(heard);
  });
  r.start();
  return { words, stop: () => r.stop() };
}
