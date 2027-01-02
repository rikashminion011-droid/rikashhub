import { ALL_NAV_ITEMS } from "@/config/navigation";

/** App Lock as the phone keeps it (AppLock.java). */
export interface PhoneLock {
  /** Whether the phone has a PIN, pattern or fingerprint to ask for. */
  secure: boolean;
  whole: boolean;
  pages: string[];
  /** Seconds away before it asks again. */
  after: number;
}

export interface LockOptions {
  whole: boolean;
  pages: string[];
  /** Pages with their own tick that is off, so that locking Quick Entry does not lock Settings below it. */
  free: string[];
  after: number;
}

export const LOCK_AGAIN = [
  { seconds: 0, label: "Every time" },
  { seconds: 60, label: "After 1 minute" },
  { seconds: 300, label: "After 5 minutes" },
  { seconds: 900, label: "After 15 minutes" },
] as const;

/** What the phone is asked to keep: the ticked pages you can open, in menu order. */
export function lockOptions(lock: Omit<PhoneLock, "secure">, known: readonly string[]): LockOptions {
  const pages = known.filter((h) => lock.pages.includes(h));
  return { whole: lock.whole, pages, free: ALL_NAV_ITEMS.map((i) => i.href).filter((h) => !pages.includes(h)), after: lock.after };
}
