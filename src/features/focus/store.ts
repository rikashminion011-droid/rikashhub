import { readRound, type FocusRound, type FocusTarget } from "./model";

/** The round going on, in this browser's storage, so every page and tab shows the same countdown. */
const ROUND_KEY = "hub:focus-round";
/** Finished rounds not saved to the account yet (no internet when they ended). */
const UNSAVED_KEY = "hub:focus-unsaved";
const CHANGED = "hub:focus-changed";
export const START_EVENT = "hub:focus-start";

const get = (key: string) => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};
const put = (key: string, value: string | null) => {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Storage is full or turned off: the round simply is not kept.
  }
};

export const roundText = () => get(ROUND_KEY);
export function setRound(round: FocusRound | null) {
  put(ROUND_KEY, round ? JSON.stringify(round) : null);
  window.dispatchEvent(new Event(CHANGED));
}
export function subscribeRound(onChange: () => void) {
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function unsavedRounds(): FocusRound[] {
  try {
    const list: unknown = JSON.parse(get(UNSAVED_KEY) ?? "[]");
    return Array.isArray(list) ? list.map((r) => readRound(JSON.stringify(r))).filter((r) => r !== null) : [];
  } catch {
    return [];
  }
}
export const keepUnsaved = (r: FocusRound) => put(UNSAVED_KEY, JSON.stringify([...unsavedRounds().filter((x) => x.id !== r.id), r].slice(-50)));
export const dropUnsaved = (id: string) => put(UNSAVED_KEY, JSON.stringify(unsavedRounds().filter((x) => x.id !== id)));

/** Asks the timer (on every page) to start a round for this task or activity. */
export const requestFocus = (target: FocusTarget) => window.dispatchEvent(new CustomEvent<FocusTarget>(START_EVENT, { detail: target }));
