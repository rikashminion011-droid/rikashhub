import type { ChallengeAlerts } from "./challenges";
import type { LockOptions, PhoneLock } from "./lock";
import { phoneChanges, type PendingAlert, type PhoneAlert, type ReminderAlerts } from "./model";

type Permission = { display: "granted" | "denied" | "prompt" | "prompt-with-rationale" };

interface LocalNotifications {
  checkPermissions(): Promise<Permission>;
  requestPermissions(): Promise<Permission>;
  createChannel(channel: { id: string; name: string; description: string; importance: number; visibility: number; vibration: boolean }): Promise<void>;
  getPending(): Promise<{ notifications: PendingAlert[] }>;
  schedule(options: { notifications: { id: number; title: string; body: string; channelId: string; schedule: { at: Date; allowWhileIdle: boolean }; extra: { at: number } }[] }): Promise<unknown>;
  cancel(options: { notifications: { id: number }[] }): Promise<void>;
}

export type PhoneWidget = "payment" | "food" | "balance" | "savings" | "due" | "sleep";

/** The app's own part (HubPlugin.java). */
interface Hub {
  /** From app version 1.1: sets exactly these challenge notifications, which have their own sound and Done button. */
  setChallengeAlerts(options: ChallengeAlerts): Promise<void>;
  /** From app version 1.1: takes away the challenge notifications and everything the home-screen widgets show. */
  signedOut(): Promise<void>;
  /** From app version 1.6: sets exactly these reminders, which pop up with Completed, Decline and Snooze. */
  setReminderAlerts(options: ReminderAlerts): Promise<void>;
  /** From app version 1.8: sets exactly these reminders and alarms, each with its own sound. Alarms ring until they are stopped. */
  setAlerts(options: ReminderAlerts & { rings: PhoneAlert[] }): Promise<void>;
  /** From app version 1.8: an alarm or nap stopped here stops on the phone too. */
  ringStopped(options: { itemId: string }): Promise<void>;
  /** From app version 1.8: asks the phone to put a widget on the home screen. `asked` is false where the phone cannot. */
  addWidget(options: { kind: PhoneWidget }): Promise<{ asked: boolean }>;
  /** From app version 1.6: takes a reminder answered here off the phone's notifications. */
  reminderAnswered(options: { reminderId: string }): Promise<void>;
  /** From app version 1.9: App Lock on this phone. Changing it asks for the fingerprint; `saved` is false when that was refused. */
  getLock(): Promise<PhoneLock>;
  setLock(options: LockOptions): Promise<{ saved: boolean }>;
  /** From app version 2.0: the phone reads aloud and listens, for the Reading Lounge (the app's web view can do neither). */
  voices(): Promise<{ voices: { id: string; lang: string }[] }>;
  /** `done` is false when it was stopped before the end. */
  speak(options: { text: string; voice: string; rate: number; pitch: number; volume: number }): Promise<{ done: boolean }>;
  hush(): Promise<void>;
  listen(): Promise<{ text: string }>;
  /** From app version 2.1: hides the phone's bars, and turns the screen sideways when `wide`. */
  fullScreen(options: { on: boolean; wide: boolean }): Promise<void>;
}

/** Sent by the app (MainActivity.java) when it is opened again after a widget or a notification saved something; also here after a reminder is answered. */
export const CHANGED = "my-hub-changed";
/** Sent by the app when a reminder rings while a page is open, and when some were answered outside the page (their ids). */
export const REMINDER_RANG = "my-hub-reminder-rang";
export const REMINDER_ANSWERED = "my-hub-reminder-answered";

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

/** Whether the phone itself rings alarms, so the page need not. */
export const phoneRings = () => !!hub()?.setAlerts;
export async function ringStopped(itemId: string): Promise<void> {
  await hub()?.ringStopped?.({ itemId });
}
/** A notification now, for good news while My Hub is open on the phone. */
export async function notifyPhone(id: number, title: string, body: string): Promise<void> {
  const phone = notifications();
  if (!phone || !(await allowed(phone))) return;
  await phone.createChannel({ id: CHANNEL, name: "Reminders", description: "Your reminders and schedule", importance: 4, visibility: 0, vibration: true });
  const at = Date.now() + 1000;
  await phone.schedule({ notifications: [{ id, title, body, channelId: CHANNEL, schedule: { at: new Date(at), allowWhileIdle: true }, extra: { at } }] });
}

export const canAddPhoneWidget = () => !!hub()?.addWidget;
export const addPhoneWidget = async (kind: PhoneWidget): Promise<boolean> => (await hub()?.addWidget?.({ kind }))?.asked === true;

export const canLockPhone = () => !!hub()?.setLock;
export const readPhoneLock = (): Promise<PhoneLock> => hub()!.getLock!();
export const savePhoneLock = async (options: LockOptions): Promise<boolean> => (await hub()!.setLock!(options)).saved;

/** The phone's voices; missing in a browser and in app versions before 2.0. */
export function phoneSpeech(): Pick<Hub, "voices" | "speak" | "hush"> | null {
  const app = hub();
  return app?.voices && app.speak && app.hush ? (app as Pick<Hub, "voices" | "speak" | "hush">) : null;
}
export async function heardOnPhone(): Promise<string> {
  const app = hub();
  if (!app?.listen) throw new Error("Update the My Hub app to talk, or type.");
  return (await app.listen()).text;
}

/** False in a browser and in app versions before 2.1. */
export async function phoneFullScreen(on: boolean, wide: boolean): Promise<boolean> {
  const app = hub();
  if (!app?.fullScreen) return false;
  await app.fullScreen({ on, wide });
  return true;
}

/** Takes a reminder answered on the page off the phone's notifications. */
export async function clearPhoneReminder(reminderId: string): Promise<void> {
  await hub()?.reminderAnswered?.({ reminderId });
}

/** Makes the phone ring exactly these alerts. Asks for permission the first time there is something to ring. */
export async function setPhoneAlerts(all: readonly PhoneAlert[], snoozeMinutes: number[] = [], rings: readonly PhoneAlert[] = []): Promise<void> {
  const phone = notifications();
  if (!phone) return;
  const app = hub();
  if (app?.setAlerts) {
    if (all.length + rings.length > 0) await allowed(phone);
    await app.setAlerts({ alerts: [...all], rings: [...rings], snoozeMinutes });
    // What an older version of the app had set.
    const old = (await phone.getPending()).notifications;
    if (old.length) await phone.cancel({ notifications: old.map(({ id }) => ({ id })) });
    return;
  }
  // Older app versions ring every alert as a plain notification.
  const popUps = app?.setReminderAlerts ? all.filter((a) => a.reminderId) : [];
  const alerts = app?.setReminderAlerts ? all.filter((a) => !a.reminderId) : all;
  if (app?.setReminderAlerts) {
    if (popUps.length > 0) await allowed(phone);
    await app.setReminderAlerts({ alerts: popUps, snoozeMinutes });
  }
  const { set, cancel } = phoneChanges(alerts, (await phone.getPending()).notifications, Date.now());
  if (cancel.length > 0) await phone.cancel({ notifications: cancel.map((id) => ({ id })) });
  if (set.length === 0) return;
  if (!(await allowed(phone))) return;
  await phone.createChannel({ id: CHANNEL, name: "Reminders", description: "Your reminders and schedule", importance: 4, visibility: 0, vibration: true });
  await phone.schedule({ notifications: set.map((a) => ({ id: a.id, title: a.title, body: a.body, channelId: CHANNEL, schedule: { at: new Date(a.at), allowWhileIdle: true }, extra: { at: a.at } })) });
}
