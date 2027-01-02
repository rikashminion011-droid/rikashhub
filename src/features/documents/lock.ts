/**
 * The lock of Document Saver's hidden details, worked entirely on the device. A random key locks the details (AES-GCM); the PIN
 * only locks that key (PBKDF2), so the PIN can be changed without touching the documents. The server keeps the locked key and
 * the locked details and can open neither. A forgotten PIN cannot be recovered.
 */
export const MIN_PIN = 6;
const ROUNDS = 600_000;
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));

async function pinKey(pin: string, salt: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  const raw = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: ROUNDS }, raw, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
const dataKey = (raw: Uint8Array<ArrayBuffer>) => crypto.subtle.importKey("raw", raw, "AES-GCM", true, ["encrypt", "decrypt"]);

/** Locks the key with a PIN: what is kept as the PIN's `check`. */
export async function wrapKey(key: CryptoKey, pin: string): Promise<string> {
  const salt = random(16);
  const iv = random(12);
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", key));
  const locked = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await pinKey(pin, salt), raw);
  return ["k1", b64(salt), b64(iv), b64(new Uint8Array(locked))].join(".");
}
export const newKey = () => dataKey(random(32));
/** The key, or null when the PIN is wrong. */
export async function openKey(check: string, pin: string): Promise<CryptoKey | null> {
  const [version, salt, iv, locked] = check.split(".");
  if (version !== "k1" || !salt || !iv || !locked) return null;
  try {
    return await dataKey(new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes(iv) }, await pinKey(pin, bytes(salt)), bytes(locked))));
  } catch {
    return null;
  }
}

export const LOCKED = "v1.";
export const isLocked = (value: string) => value.startsWith(LOCKED);
export async function lockText(key: CryptoKey, text: string): Promise<string> {
  const iv = random(12);
  return `${LOCKED}${b64(iv)}.${b64(new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(text))))}`;
}
export async function unlockText(key: CryptoKey, value: string): Promise<string> {
  const [, iv, locked] = value.split(".");
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes(iv!) }, key, bytes(locked!)));
}
