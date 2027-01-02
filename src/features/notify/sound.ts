import { soundUrl } from "./model";

/** Plays a sound. With `loop` it goes on until the returned function is called. */
export function playSound(sound: string, loop = false): () => void {
  const url = soundUrl(sound);
  if (!url) return () => {};
  const audio = new Audio(url);
  audio.loop = loop;
  // A browser may refuse until the page was touched once; what it goes with still shows.
  audio.play().catch(() => {});
  return () => {
    audio.pause();
    audio.removeAttribute("src");
  };
}
