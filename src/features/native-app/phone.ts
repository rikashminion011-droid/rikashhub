import type { ChallengeAlerts } from "./challenges";
import { phoneChanges, type PendingAlert, type PhoneAlert } from "./model";

type Permission = { display: "granted" | "denied" | "prompt" | "prompt-with-rationale" };

interface LocalNotifications {
  checkPermissions(): Promise<Permission>;
  requestPermissions(): Promise<Permission>;
  createChannel(channel: { id: string; name: string; description: string; importance: number; visibility: number; vibration: boolean }): Promise<void>;
  getPending(): Promise<{ notifications: PendingAlert[] }>;
  schedule(options: { notifications: { id: number; title: string; body: string; channelId: string; schedule: { at: Date; allowWhileIdle: boolean }; extra: { at: number } }[] }): Promise<unknown>;
  cancel(options: { notifications: { id: number }[] }): Promise<void>;
}

/** The app's own part (HubPlugin.java). */
interface Hub {
  /** From app version 1.1: sets exactly these challenge notifications, which have their own sound and Done button. */
  setChallengeAlerts(options: ChallengeAlerts): Promise<void>;
  /** From app version 1.1: takes away the challenge notifications and everything the home-screen widgets show. */
  signedOut(): Promise<void>;
}

/** Put on the page by the phone app before anything else runs; absent in every browser. */
type PhoneWindow = Window & { Capacitor?: { isNativePlatform?: () => boolean; Plugins?: { LocalNotifications?: LocalNotifications; Hub?: Partial<Hub> } } };

const CHANNEL = "reminders";

export function isPhoneApp(): boolean {
  return typeof window !== "undefined" && (window as PhoneWindow).Capacitor?.isNativePlatform?.() === true;
}

const notifications = () => (isPhoneApp() ? (window as PhoneWindow).Capacitor?.Plugins?.LocalNotifications : undefined);

const hub = () => (isPhoneApp() ? (window as PhoneWindow).Capacitor?.Plugins?.Hub : undefined);

async function allowed(phone: LocalNotifications): Promise<boolean> {
  let { display } = await phone.checkPermissions();
  if (display.startsWith("prompt")) ({ display } = await phone.requestPermissions());
  return display === "granted";
}

/** Hands the phone the coming challenge notifications. App version 1.0 cannot show them and is left alone. */
export async function setPhoneChallenges(challenges: ChallengeAlerts): Promise<void> {
  const app = hub();
  const phone = notifications();
  if (!app?.setChallengeAlerts || !phone) return;
  if (challenges.alerts.length > 0) await allowed(phone);
  await app.setChallengeAlerts(challenges);
}

/** A signed-out phone rings and shows nothing of the last person's. */
export async function clearPhone(): Promise<void> {
  await setPhoneAlerts([]);
  await hub()?.signedOut?.();
}

/** Makes the phone ring exactly these alerts. Asks for permission the first time there is something to ring. */
export async function setPhoneAlerts(alerts: readonly PhoneAlert[]): Promise<void> {
  const phone = notifications();
  if (!phone) return;
  const { set, cancel } = phoneChanges(alerts, (await phone.getPending()).notifications, Date.now());
  if (cancel.length > 0) await phone.cancel({ notifications: cancel.map((id) => ({ id })) });
  if (set.length === 0) return;
  if (!(await allowed(phone))) return;
  await phone.createChannel({ id: CHANNEL, name: "Reminders", description: "Your reminders and schedule", importance: 4, visibility: 0, vibration: true });
  await phone.schedule({ notifications: set.map((a) => ({ id: a.id, title: a.title, body: a.body, channelId: CHANNEL, schedule: { at: new Date(a.at), allowWhileIdle: true }, extra: { at: a.at } })) });
}
