import type { LifeResult } from "@/features/life/result";
import { EMPTY_BREAK, EMPTY_OUTBOX, isEmptyOutbox, outboxSchema, withoutSent, type BreakData, type Outbox } from "./model";

/** The Break page's copy in this browser: the account's figures as last seen, and what is waiting to be saved. */
export interface LocalBreak {
  userId: string | null;
  data: BreakData;
  outbox: Outbox;
}

const KEY = "hub:break";
const CHANGED = "hub:break-changed";

export function breakText(): string | null {
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
}
export function subscribeBreak(onChange: () => void) {
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function readLocal(text: string | null): LocalBreak {
  const blank: LocalBreak = { userId: null, data: EMPTY_BREAK, outbox: EMPTY_OUTBOX };
  if (!text) return blank;
  try {
    const v = JSON.parse(text) as Partial<LocalBreak>;
    const outbox = outboxSchema.safeParse(v.outbox);
    return { userId: typeof v.userId === "string" ? v.userId : null, data: { ...EMPTY_BREAK, ...v.data }, outbox: outbox.success ? outbox.data : EMPTY_OUTBOX };
  } catch {
    return blank;
  }
}

function write(next: LocalBreak) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Storage is full or turned off: this visit is not kept.
  }
  window.dispatchEvent(new Event(CHANGED));
}

export const updateOutbox = (change: (o: Outbox) => Outbox) => {
  const local = readLocal(breakText());
  write({ ...local, outbox: change(local.outbox) });
};

/**
 * Puts the account's figures here, unless this browser already holds later ones of the same day (a page shown again from
 * before the last save). What another account left waiting in this browser is dropped, never saved to this one.
 */
export function adopt(userId: string, data: BreakData) {
  const local = readLocal(breakText());
  const later = local.userId === userId && (local.data.date > data.date || (local.data.date === data.date && local.data.seconds > data.seconds));
  write({ userId, data: later ? { ...local.data, limitMinutes: data.limitMinutes } : data, outbox: local.userId === null || local.userId === userId ? local.outbox : EMPTY_OUTBOX });
}

/** Saves what is waiting. One tab at a time, so nothing is counted twice; without internet it stays for the next try. */
export async function flushBreak(userId: string, save: (raw: unknown) => Promise<LifeResult<{ data: BreakData }>>): Promise<void> {
  const run = async () => {
    const local = readLocal(breakText());
    if (local.userId !== userId || isEmptyOutbox(local.outbox)) return;
    const sent = local.outbox;
    let r: Awaited<ReturnType<typeof save>>;
    try {
      r = await save(sent);
    } catch {
      return;
    }
    if (!r.ok) return;
    const now = readLocal(breakText());
    if (now.userId === userId) write({ userId, data: r.data, outbox: withoutSent(now.outbox, sent) });
  };
  if (!navigator.locks) return run();
  await navigator.locks.request("hub-break", { ifAvailable: true }, async (lock) => {
    if (lock) await run();
  });
}
