import { revalidatePath } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { ExpenseError } from "@/features/expenses/server/service";
import { deleteFoodEntryAction, saveFoodEntryAction } from "@/features/food/actions";
import { MEALS, type Meal } from "@/features/food/pricing";
import { LEGACY_ID } from "@/features/native-app/challenges";
import { balanceWidget, finishChallengeDay, foodWidget, paymentWidget, phoneChallengeAlerts, phoneReminderAlerts, phoneRings, savingsWidget, sleepWidget } from "@/features/native-app/server/service";
import { dueRows, widgetEntry } from "@/features/native-app/widgets";
import { monthlyDueFigures } from "@/features/monthly-due/server/figures";
import { deleteEntryAction, saveEntryAction } from "@/features/quick-pay/actions";
import { getSettings } from "@/features/quick-pay/server/prefs";
import { getQuickPayOptions } from "@/features/quick-pay/server/settings";
import { answerReminder } from "@/features/reminders/server/service";
import { undoSleepAction } from "@/features/sleep/server/tracking";
import { sleepEventAction } from "@/features/sleep/tracking-actions";
import { stopRing } from "@/features/sleep/server/alarms";
import { withFour } from "@/features/sleep/tracking";
import { canOpen } from "@/features/users/plans";
import { accessOf, getCurrentUser } from "@/lib/auth/session";
import { getPrisma } from "@/lib/db/prisma";
import { RateLimiter } from "@/lib/security/rate-limit";

/**
 * What the phone app's home-screen widgets, challenge notifications and reminder pop-ups ask for, with the app's own signed-in session. The header
 * is one no other website can add to a request here, so another site can never use the session (as Server Actions check theirs).
 */
const APP_HEADER = "x-my-hub-app";

const limiter = new RateLimiter(60, 60_000);
const id = z.uuid();

const requestSchema = z.discriminatedUnion("do", [
  z.object({ do: z.literal("payment") }),
  z.object({ do: z.literal("save-payment"), requestId: id, type: z.enum(["DEBIT", "CREDIT"]), amount: z.string().max(20), reason: z.string().max(1000), accountId: id, categoryId: id.nullable().optional() }),
  z.object({ do: z.literal("undo-payment"), id }),
  z.object({ do: z.literal("food") }),
  z.object({ do: z.literal("save-food"), requestId: id, meal: z.enum(MEALS as unknown as [Meal, ...Meal[]]), notes: z.string().max(2000), amount: z.string().max(20).optional() }),
  z.object({ do: z.literal("undo-food"), id }),
  z.object({ do: z.literal("balances") }),
  z.object({ do: z.literal("savings") }),
  z.object({ do: z.literal("monthly-due") }),
  z.object({ do: z.literal("sleep") }),
  // `at` is only sent when trying again after no answer came: the moment the button was pressed.
  z.object({ do: z.literal("save-sleep"), requestId: id, actionId: z.string().min(1).max(40), at: z.iso.datetime().optional() }),
  z.object({ do: z.literal("undo-sleep"), id }),
  z.object({ do: z.literal("challenge-done"), challengeId: z.union([id, z.literal(LEGACY_ID)]), date: z.iso.date() }),
  z.object({ do: z.literal("ring-stop"), itemId: id }),
  z.object({ do: z.literal("reminder-done"), reminderId: id }),
  z.object({ do: z.literal("reminder-decline"), reminderId: id }),
  z.object({ do: z.literal("reminder-snooze"), reminderId: id, minutes: z.number().int().min(1).max(10_080) }),
]);
type AppRequest = z.infer<typeof requestSchema>;

/** The page whose access a request needs. */
const PAGE: Record<AppRequest["do"], string> = {
  payment: "/quick-pay",
  "save-payment": "/quick-pay",
  "undo-payment": "/quick-pay",
  food: "/food",
  "save-food": "/food",
  "undo-food": "/food",
  balances: "/quick-pay",
  savings: "/savings",
  "monthly-due": "/monthly-due",
  sleep: "/sleep",
  "save-sleep": "/sleep",
  "undo-sleep": "/sleep",
  "challenge-done": "/habits",
  "ring-stop": "/sleep",
  "reminder-done": "/reminders",
  "reminder-decline": "/reminders",
  "reminder-snooze": "/reminders",
};

const no = (error: string, status: number) => NextResponse.json({ ok: false, error }, { status });

async function answer(userId: string, ask: AppRequest): Promise<{ ok: boolean }> {
  const db = getPrisma();
  switch (ask.do) {
    case "payment":
      return { ok: true, ...(await paymentWidget(db, userId)) };
    case "save-payment": {
      const { requestId, type, amount, reason, accountId, categoryId } = ask;
      const entry = widgetEntry({ type, amount, reason, accountId, categoryId }, await getQuickPayOptions(db, userId));
      return saveEntryAction({ ...entry, requestId, entryId: null });
    }
    case "undo-payment":
      return deleteEntryAction({ id: ask.id });
    case "food":
      return { ok: true, ...(await foodWidget(db, userId)) };
    case "save-food": {
      const { requestId, meal, notes, amount } = ask;
      const saved = await saveFoodEntryAction({ requestId, meal, notes, amount });
      return saved.ok ? { ok: true, ...{ id: saved.entry.id, amountPaise: saved.entry.amountPaise } } : saved;
    }
    case "undo-food":
      return deleteFoodEntryAction({ id: ask.id });
    case "balances":
      return { ok: true, ...(await balanceWidget(db, userId)) };
    case "savings":
      return { ok: true, ...(await savingsWidget(db, userId)) };
    case "monthly-due": {
      const [figures, settings] = await Promise.all([monthlyDueFigures(db, userId), getSettings(db, userId)]);
      return { ok: true, ...{ rows: dueRows(figures, settings.dueWidget) } };
    }
    case "sleep":
      return { ok: true, ...(await sleepWidget(db, userId)) };
    case "save-sleep": {
      const saved = await sleepEventAction({ requestId: ask.requestId, actionId: ask.actionId, at: ask.at ?? null, note: null });
      return saved.ok ? { ok: true, ...{ id: saved.eventId } } : saved;
    }
    case "undo-sleep": {
      await undoSleepAction(db, userId, withFour((await getSettings(db, userId)).sleepTrack), ask.id);
      for (const path of ["/sleep", "/calendar", "/quick-pay"]) revalidatePath(path);
      return { ok: true };
    }
    case "challenge-done": {
      await finishChallengeDay(db, userId, ask.challengeId, ask.date);
      for (const path of ["/habits", "/calendar", "/dashboard"]) revalidatePath(path);
      return { ok: true, ...{ challenges: await phoneChallengeAlerts(db, userId, await getSettings(db, userId)) } };
    }
    case "ring-stop": {
      await stopRing(db, userId, ask.itemId);
      for (const path of ["/sleep", "/alarms", "/quick-pay"]) revalidatePath(path);
      return { ok: true, ...{ rings: await phoneRings(db, userId) } };
    }
    case "reminder-done":
    case "reminder-decline":
    case "reminder-snooze": {
      await answerReminder(db, userId, ask.reminderId, ask.do === "reminder-snooze" ? { answer: "SNOOZE", minutes: ask.minutes } : { answer: ask.do === "reminder-done" ? "DONE" : "DECLINE" });
      for (const path of ["/reminders", "/calendar", "/planner", "/todo", "/credit-cards"]) revalidatePath(path);
      return { ok: true, ...{ reminders: await phoneReminderAlerts(db, userId, await getSettings(db, userId)) } };
    }
  }
}

export async function POST(request: NextRequest) {
  if (request.headers.get(APP_HEADER) !== "1") return no("Only the My Hub app can use this.", 403);
  const user = await getCurrentUser();
  if (!user) return no("Sign in to My Hub.", 401);
  const access = await accessOf(user.id);
  if (access.status === "SUSPENDED") return no("This account is suspended.", 403);
  if (!limiter.check(user.id).allowed) return no("Too many tries. Wait a moment.", 429);

  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return no("That could not be read. Update the My Hub app.", 400);
  if (!canOpen(access, PAGE[parsed.data.do])) return no("Your plan does not include this page.", 403);

  try {
    return NextResponse.json(await answer(user.id, parsed.data), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof ExpenseError) return NextResponse.json({ ok: false, error: error.message });
    console.error(`[app] ${parsed.data.do} failed`, error);
    return no("Something went wrong. Please try again.", 500);
  }
}
