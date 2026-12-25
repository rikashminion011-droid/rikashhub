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

/** Put on the page by the phone app before anything else runs; absent in every browser. */
type PhoneWindow = Window & { Capacitor?: { isNativePlatform?: () => boolean; Plugins?: { LocalNotifications?: LocalNotifications } } };

const CHANNEL = "reminders";

export function isPhoneApp(): boolean {
  return typeof window !== "undefined" && (window as PhoneWindow).Capacitor?.isNativePlatform?.() === true;
}

const notifications = () => (isPhoneApp() ? (window as PhoneWindow).Capacitor?.Plugins?.LocalNotifications : undefined);

/** Makes the phone ring exactly these alerts. Asks for permission the first time there is something to ring. */
export async function setPhoneAlerts(alerts: readonly PhoneAlert[]): Promise<void> {
  const phone = notifications();
  if (!phone) return;
  const { set, cancel } = phoneChanges(alerts, (await phone.getPending()).notifications, Date.now());
  if (cancel.length > 0) await phone.cancel({ notifications: cancel.map((id) => ({ id })) });
  if (set.length === 0) return;
  let { display } = await phone.checkPermissions();
  if (display.startsWith("prompt")) ({ display } = await phone.requestPermissions());
  if (display !== "granted") return;
  await phone.createChannel({ id: CHANNEL, name: "Reminders", description: "Your reminders and schedule", importance: 4, visibility: 0, vibration: true });
  await phone.schedule({ notifications: set.map((a) => ({ id: a.id, title: a.title, body: a.body, channelId: CHANNEL, schedule: { at: new Date(a.at), allowWhileIdle: true }, extra: { at: a.at } })) });
}
