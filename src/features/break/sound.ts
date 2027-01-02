/** The games' sounds, made on the spot so there is nothing to load and they work without internet. */
const KEY = "my-hub-break-sound";
const CHANGED = "my-hub-break-sound";

interface Sound {
  /** Hz, one after another. */
  notes: readonly number[];
  /** Seconds each lasts. */
  each: number;
  /** Of two at the same moment, the one that says more is heard. */
  rank: number;
}
const SOUNDS = {
  tap: { notes: [520], each: 0.04, rank: 1 },
  move: { notes: [300], each: 0.04, rank: 1 },
  jump: { notes: [330, 440], each: 0.05, rank: 1 },
  good: { notes: [784, 1047], each: 0.07, rank: 2 },
  bad: { notes: [220, 165], each: 0.11, rank: 2 },
  end: { notes: [523, 440, 349], each: 0.13, rank: 2 },
  win: { notes: [523, 659, 784, 1047], each: 0.1, rank: 3 },
  lose: { notes: [330, 262, 196], each: 0.16, rank: 3 },
} as const satisfies Record<string, Sound>;
export type SoundName = keyof typeof SOUNDS;

/** Whether one sound is left out because of the one before it: a weaker one just after a stronger, or the same kind twice at once. */
export const drowned = (rank: number, last: { rank: number; at: number }, now: number) => now - last.at < (rank < last.rank ? 150 : rank === last.rank ? 40 : 0);

let audio: AudioContext | null = null;
let last = { rank: 0, at: -1000 };
let off: boolean | null = null;

export function soundOn(): boolean {
  if (off === null) {
    try {
      off = localStorage.getItem(KEY) === "off";
    } catch {
      off = false;
    }
  }
  return !off;
}
export function setSoundOn(on: boolean): void {
  off = !on;
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    // Kept until the page is closed.
  }
  window.dispatchEvent(new Event(CHANGED));
  if (on) playSound("good");
}
export function subscribeSound(changed: () => void): () => void {
  window.addEventListener(CHANGED, changed);
  return () => window.removeEventListener(CHANGED, changed);
}

export function playNotes(notes: readonly number[], each: number, rank = 3): void {
  if (!soundOn() || drowned(rank, last, performance.now())) return;
  last = { rank, at: performance.now() };
  try {
    // Browsers allow sound only after a press; opening a game is one.
    audio ??= new AudioContext();
    if (audio.state === "suspended") void audio.resume().catch(() => undefined);
    const ctx = audio;
    notes.forEach((hz, i) => {
      const at = ctx.currentTime + i * each;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "triangle";
      o.frequency.value = hz;
      g.gain.setValueAtTime(0.12, at);
      g.gain.exponentialRampToValueAtTime(0.0001, at + each * 1.6);
      o.connect(g).connect(ctx.destination);
      o.start(at);
      o.stop(at + each * 1.7);
    });
  } catch {
    // No sound here; the game goes on.
  }
}
export function playSound(name: SoundName): void {
  const { notes, each, rank } = SOUNDS[name];
  playNotes(notes, each, rank);
}
