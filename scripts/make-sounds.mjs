// Makes the built-in notification sounds (our own, no licence needed): node scripts/make-sounds.mjs
// The website plays public/sounds, the phone app the same files from its res/raw.
import { mkdirSync, writeFileSync } from "node:fs";

const RATE = 16000;
const N = { C4: 261.6, E4: 329.6, G4: 392, A4: 440, C5: 523.3, D5: 587.3, E5: 659.3, G5: 784, A5: 880, C6: 1046.5, E6: 1318.5, G6: 1568 };
/** One note: start, frequency, length, loudness, the strength of its overtones, and how it starts and bends. */
const note = (at, f, len = 0.8, loud = 0.5, over = [1, 0.3, 0.1], o = {}) => ({ at, f, len, loud, over, attack: 0.004, bend: 0, flat: false, ...o });
const row = (fs, step, ...rest) => fs.map((f, i) => note(i * step, f, ...rest));
const bell = [1, 0.6, 0.4, 0.25, 0.2];
const beep = (at, f, len) => note(at, f, len, 0.45, [1, 0, 0.33, 0, 0.2], { flat: true });
const SOUNDS = {
  chime: [1.6, row([N.A5, N.E5], 0.2, 1.1)],
  bell: [2.2, [note(0, N.C5, 2, 0.5, bell), note(0, N.C5 * 2.76, 1, 0.15, [1])]],
  marimba: [2, row([N.C5, N.E5, N.G5, N.C6, N.G5], 0.16, 0.5, 0.6, [1, 0, 0, 0.25])],
  harp: [2.6, row([N.C4, N.E4, N.G4, N.C5, N.E5, N.G5, N.C6], 0.11, 1.5, 0.35, [1, 0.5, 0.2])],
  drops: [2, [0, 0.35, 0.55, 1, 1.25].map((t, i) => note(t, 500 + (i % 3) * 180, 0.18, 0.6, [1], { bend: 900 }))],
  birds: [3, [0, 0.14, 0.28, 0.9, 1.04, 1.6, 1.72, 1.84, 1.96].map((t, i) => note(t, 2300 + (i % 4) * 260, 0.11, 0.35, [1, 0.1], { bend: i % 2 ? -900 : 1100, attack: 0.02 }))],
  sunrise: [4, row([N.C4, N.G4, N.C5, N.E5, N.G5, N.C6], 0.5, 1.6, 0.4, [1, 0.35, 0.15], { attack: 0.08 })],
  flute: [3, row([N.G5, N.A5, N.G5, N.E5, N.D5], 0.45, 0.5, 0.4, [1, 0.15, 0.05], { attack: 0.07, flat: true })],
  temple: [4, [note(0, 196, 4, 0.6, bell), note(0, 196 * 2.4, 2.6, 0.25, [1]), note(0, 196 * 4.1, 1.4, 0.12, [1])]],
  piano: [2.6, [...row([N.C4, N.E4, N.G4], 0.02, 1.4, 0.3, [1, 0.5, 0.3, 0.15]), ...row([N.A4, N.C5, N.E5], 0.02, 1.6, 0.3, [1, 0.5, 0.3, 0.15]).map((x) => ({ ...x, at: x.at + 0.8 }))]],
  digital: [1.6, [0, 0.16, 0.32, 0.48].map((t) => beep(t, 2000, 0.09))],
  buzzer: [1.4, [0, 0.45].map((t) => note(t, 180, 0.34, 0.5, [1, 0.8, 0.7, 0.6, 0.5, 0.4], { flat: true }))],
  siren: [2, [note(0, 620, 1, 0.55, [1, 0.3, 0.2], { bend: 620, flat: true }), note(1, 1240, 1, 0.55, [1, 0.3, 0.2], { bend: -620, flat: true })]],
  pulse: [1.8, [0, 0.3, 0.6, 1.2].map((t) => note(t, 330, 0.22, 0.6, [1, 0.5, 0.25]))],
};

const folders = ["public/sounds", "mobile/android/app/src/main/res/raw"];
for (const f of folders) mkdirSync(f, { recursive: true });
for (const [name, [seconds, notes]] of Object.entries(SOUNDS)) {
  const wave = new Float64Array(Math.round(seconds * RATE));
  for (const n of notes) {
    const phase = n.over.map(() => 0);
    for (let i = 0; i < n.len * RATE; i++) {
      const at = Math.round(n.at * RATE) + i;
      if (at >= wave.length) break;
      const t = i / RATE;
      const left = (n.len - t) / n.len;
      const loud = n.loud * Math.min(1, t / n.attack) * (n.flat ? Math.min(1, (n.len - t) / 0.015) : Math.exp((-4.5 * t) / n.len) * Math.min(1, left * 8));
      const f = n.f + (n.bend * t) / n.len;
      n.over.forEach((o, k) => {
        phase[k] += (2 * Math.PI * f * (k + 1)) / RATE;
        if (o && f * (k + 1) < RATE / 2) wave[at] += Math.sin(phase[k]) * o * loud;
      });
    }
  }
  const top = wave.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  const out = Buffer.alloc(44 + wave.length * 2);
  out.write("RIFF", 0);
  out.writeUInt32LE(36 + wave.length * 2, 4);
  out.write("WAVEfmt ", 8);
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(1, 22);
  out.writeUInt32LE(RATE, 24);
  out.writeUInt32LE(RATE * 2, 28);
  out.writeUInt16LE(2, 32);
  out.writeUInt16LE(16, 34);
  out.write("data", 36);
  out.writeUInt32LE(wave.length * 2, 40);
  wave.forEach((v, i) => out.writeInt16LE(Math.round((v / top) * 0.85 * 32767), 44 + i * 2));
  for (const f of folders) writeFileSync(`${f}/${name}.wav`, out);
  console.log(name, `${Math.round(out.length / 1024)} KB`);
}
