import type { Ambient } from "./model";

/** Soft background sounds, made on the device from noise: nothing is downloaded. Returns what stops them. */
export function playAmbient(kind: Ambient, volume: number): { stop: () => void; setVolume: (v: number) => void } {
  if (kind === "none") return { stop: () => undefined, setVolume: () => undefined };
  const audio = new AudioContext();
  const rate = audio.sampleRate;
  const seconds = 8;
  const buffer = audio.createBuffer(2, rate * seconds, rate);
  for (let ch = 0; ch < 2; ch++) {
    const out = buffer.getChannelData(ch);
    let low = 0;
    for (let i = 0; i < out.length; i++) {
      const white = Math.random() * 2 - 1;
      low = (low + 0.02 * white) / 1.02;
      out[i] = kind === "rain" ? white * 0.35 : low * 3.5;
    }
    if (kind === "fire")
      for (let n = 0; n < seconds * 9; n++) {
        const at = Math.floor(Math.random() * (out.length - 2000));
        const loud = 0.15 + Math.random() * 0.5;
        for (let i = 0; i < 900; i++) out[at + i]! += (Math.random() * 2 - 1) * loud * Math.exp(-i / 120);
      }
    // The end flows into the start, so the loop has no click.
    const fade = Math.floor(rate * 0.25);
    for (let i = 0; i < fade; i++) out[i] = out[i]! * (i / fade) + out[out.length - fade + i]! * (1 - i / fade);
  }
  const source = audio.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  source.loopEnd = seconds - 0.25;
  const filter = audio.createBiquadFilter();
  filter.type = kind === "rain" ? "bandpass" : "lowpass";
  filter.frequency.value = kind === "rain" ? 2600 : kind === "waves" ? 700 : kind === "fire" ? 3800 : 420;
  filter.Q.value = 0.4;
  const swell = audio.createGain();
  if (kind === "waves") {
    swell.gain.value = 0.6;
    const wave = audio.createOscillator();
    const depth = audio.createGain();
    wave.frequency.value = 0.11;
    depth.gain.value = 0.4;
    wave.connect(depth).connect(swell.gain);
    wave.start();
  }
  const out = audio.createGain();
  out.gain.value = volume;
  source.connect(filter).connect(swell).connect(out).connect(audio.destination);
  source.start();
  return { stop: () => void audio.close().catch(() => undefined), setVolume: (v) => out.gain.setTargetAtTime(v, audio.currentTime, 0.1) };
}
