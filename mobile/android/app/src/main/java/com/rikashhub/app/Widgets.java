package com.rikashhub.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.SystemClock;
import android.text.format.DateUtils;
import android.util.SizeF;
import android.view.View;
import android.widget.RemoteViews;
import java.math.BigDecimal;
import java.text.DecimalFormat;
import java.text.NumberFormat;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The home-screen widgets: what they show and what their buttons do. The payment, food and sleep widgets' data is kept on the phone so
 * they can be drawn at once; balances and the Monthly Due figures are only fetched when asked for, shown for a short while and never kept.
 */
final class Widgets {

    static final String PAYMENT = "payment";
    static final String FOOD = "food";
    static final String BALANCE = "balance";
    static final String DUE = "due";
    static final String SAVINGS = "savings";
    static final String SLEEP = "sleep";

    static final String QUICK = "com.rikashhub.app.QUICK";
    static final String UNDO = "com.rikashhub.app.UNDO";
    static final String RETRY = "com.rikashhub.app.RETRY";
    static final String CLEAR = "com.rikashhub.app.CLEAR";
    static final String SHOW = "com.rikashhub.app.SHOW";
    static final String HIDE = "com.rikashhub.app.HIDE";
    static final String PRESS = "com.rikashhub.app.PRESS";
    static final String CONFIRM = "com.rikashhub.app.CONFIRM";
    static final String CANCEL = "com.rikashhub.app.CANCEL";

    private static final long NOTE_MS = 2 * 60_000;
    private static final long AMOUNTS_MS = 30_000;
    /** How long a sleep button waits for its second tap, and how soon one counts (a double tap by accident does not). */
    private static final long CONFIRM_MS = 10_000;
    private static final long CONFIRM_AFTER_MS = 500;
    private static final int[] SLEEP_BUTTONS = { R.id.sleep_1, R.id.sleep_2, R.id.sleep_3, R.id.sleep_4, R.id.sleep_5, R.id.sleep_6 };
    private static final int[] DUE_LINES = { R.id.line_1, R.id.line_2, R.id.line_3, R.id.line_4 };
    private static final int[] DUE_NAMES = { R.id.name_1, R.id.name_2, R.id.name_3, R.id.name_4 };
    private static final int[] DUE_AMOUNTS = { R.id.amount_1, R.id.amount_2, R.id.amount_3, R.id.amount_4 };
    private static final int[] FAVOURITES = { R.id.favourite_1, R.id.favourite_2, R.id.favourite_3, R.id.favourite_4 };

    /** Something was saved outside the open page, which should then read its data again. */
    static boolean changed = false;
    /** One saving at a time, so a double tap cannot save twice. */
    private static boolean saving = false;

    private Widgets() {}

    static SharedPreferences store(Context context) {
        return context.getSharedPreferences("widgets", Context.MODE_PRIVATE);
    }

    static JSONObject options(Context context, String kind) {
        try {
            return new JSONObject(store(context).getString(kind + ".options", "{}"));
        } catch (JSONException e) {
            return new JSONObject();
        }
    }

    /** "₹1,20,500" from paise. */
    static String rupees(long paise) {
        DecimalFormat format = (DecimalFormat) NumberFormat.getNumberInstance(new Locale("en", "IN"));
        boolean whole = paise % 100 == 0;
        format.setMinimumFractionDigits(whole ? 0 : 2);
        format.setMaximumFractionDigits(whole ? 0 : 2);
        return (paise < 0 ? "-₹" : "₹") + format.format(BigDecimal.valueOf(Math.abs(paise), 2));
    }

    // ───────────── Asking the website

    /** Reads the banks and one-tap payments, or the recent meals, again. */
    static void refresh(Context context, String kind, Runnable then) {
        HubApi.ask(
            question(kind),
            new HubApi.Answer() {
                @Override
                public void ok(JSONObject answer) {
                    store(context).edit().putString(kind + ".options", answer.toString()).putBoolean("signedOut", false).apply();
                    drawAll(context);
                    then.run();
                }

                @Override
                public void failed(HubApi.Failure why, String message) {
                    if (why == HubApi.Failure.SIGNED_OUT) signedOut(context);
                    then.run();
                }
            }
        );
    }

    interface Saved {
        void done(boolean ok, String message);
    }

    /** Saves a payment or a meal and says so on its widget, with Undo. `what` names it: "Tea ₹20", "Lunch". */
    static void save(Context context, String kind, JSONObject request, String what, Saved then) {
        if (saving) {
            then.done(false, context.getString(R.string.still_saving));
            return;
        }
        saving = true;
        String pressedAt = java.time.Instant.now().toString();
        note(context, kind, context.getString(R.string.saving), null, null);
        HubApi.ask(
            request,
            new HubApi.Answer() {
                @Override
                public void ok(JSONObject answer) {
                    saving = false;
                    changed = true;
                    long paise = answer.optLong("amountPaise");
                    // A meal not eaten has no amount.
                    String amount = FOOD.equals(kind) && paise != 0 ? " " + rupees(paise) : "";
                    String message = context.getString(R.string.saved, what + amount);
                    note(context, kind, message, answer.optString("id"), null);
                    refresh(context, kind, () -> then.done(true, message));
                }

                @Override
                public void failed(HubApi.Failure why, String message) {
                    saving = false;
                    String text = message;
                    JSONObject retry = null;
                    if (why == HubApi.Failure.SIGNED_OUT) {
                        signedOut(context);
                        text = context.getString(R.string.sign_in);
                    } else if (why == HubApi.Failure.NO_ANSWER) {
                        text = context.getString(R.string.no_answer, what);
                        retry = new JSONObject();
                        // Tried again later, a sleep action still counts from when it was pressed.
                        if (SLEEP.equals(kind) && !request.has("at")) put(request, "at", pressedAt);
                        put(retry, "request", request);
                        put(retry, "what", what);
                    }
                    if (why != HubApi.Failure.SIGNED_OUT) note(context, kind, text, null, retry);
                    then.done(false, text);
                }
            }
        );
    }

    /** The payment box saved an entry itself: says so on the widget, with Undo. */
    static String savedElsewhere(Context context, String id, String what) {
        changed = true;
        String message = context.getString(R.string.saved, what);
        note(context, PAYMENT, message, id, null);
        refresh(context, PAYMENT, () -> {});
        return message;
    }

    private static void undo(Context context, String kind, String id, Runnable then) {
        JSONObject request = question("undo-" + kind);
        put(request, "id", id);
        note(context, kind, context.getString(R.string.undoing), null, null);
        HubApi.ask(
            request,
            new HubApi.Answer() {
                @Override
                public void ok(JSONObject answer) {
                    changed = true;
                    note(context, kind, context.getString(R.string.undone), null, null);
                    refresh(context, kind, then);
                }

                @Override
                public void failed(HubApi.Failure why, String message) {
                    if (why == HubApi.Failure.SIGNED_OUT) signedOut(context);
                    else note(context, kind, context.getString(R.string.not_undone), id, null);
                    then.run();
                }
            }
        );
    }

    /** What a widget's button does; `finished` lets the phone put the app back to sleep. */
    static void act(Context context, Intent intent, Runnable finished) {
        String action = intent.getAction() == null ? "" : intent.getAction();
        String kind = intent.getStringExtra("kind");
        switch (action) {
            case QUICK: {
                JSONObject favourite = parse(intent.getStringExtra("favourite"));
                JSONObject request = question("save-payment");
                put(request, "requestId", java.util.UUID.randomUUID().toString());
                put(request, "type", "DEBIT");
                put(request, "amount", BigDecimal.valueOf(favourite.optLong("amountPaise"), 2).toPlainString());
                put(request, "reason", favourite.optString("reason"));
                put(request, "accountId", favourite.optString("accountId"));
                if (!favourite.isNull("categoryId")) put(request, "categoryId", favourite.optString("categoryId"));
                save(context, PAYMENT, request, label(favourite), (ok, message) -> finished.run());
                break;
            }
            case RETRY: {
                JSONObject retry = parse(store(context).getString(kind + ".retry", "{}"));
                JSONObject request = retry.optJSONObject("request");
                if (request == null) finished.run();
                else save(context, kind, request, retry.optString("what"), (ok, message) -> finished.run());
                break;
            }
            case UNDO:
                undo(context, kind, intent.getStringExtra("id"), finished);
                break;
            case CLEAR:
                // Something that may not have been saved stays until it is tried again.
                if (!saving && !store(context).contains(kind + ".retry")) note(context, kind, null, null, null);
                finished.run();
                break;
            case PRESS: {
                JSONObject press = new JSONObject();
                put(press, "id", intent.getStringExtra("id"));
                put(press, "name", intent.getStringExtra("name"));
                put(press, "at", SystemClock.elapsedRealtime());
                if (!options(context, SLEEP).optBoolean("confirm", true)) {
                    record(context, press, finished);
                    break;
                }
                store(context).edit().putString("sleep.asking", press.toString()).apply();
                draw(context, SLEEP);
                later(context, new Intent(CANCEL).putExtra("kind", SLEEP), CONFIRM_MS);
                finished.run();
                break;
            }
            case CONFIRM: {
                JSONObject press = asking(context);
                if (press == null) {
                    draw(context, SLEEP);
                    finished.run();
                } else if (SystemClock.elapsedRealtime() - press.optLong("at") < CONFIRM_AFTER_MS) {
                    finished.run();
                } else {
                    record(context, press, finished);
                }
                break;
            }
            case CANCEL:
                store(context).edit().remove("sleep.asking").apply();
                draw(context, SLEEP);
                finished.run();
                break;
            case SHOW:
                showAmounts(context, kind, finished);
                break;
            case HIDE:
                drawAmounts(context, kind, null, context.getString(R.string.balance_hidden));
                finished.run();
                break;
            default:
                finished.run();
        }
    }

    /** The sleep button waiting for its second tap, or null. One left from before the phone was restarted no longer waits. */
    private static JSONObject asking(Context context) {
        String kept = store(context).getString("sleep.asking", null);
        if (kept == null) return null;
        JSONObject press = parse(kept);
        long waited = SystemClock.elapsedRealtime() - press.optLong("at");
        return waited < 0 || waited > CONFIRM_MS + 5_000 ? null : press;
    }

    private static void record(Context context, JSONObject press, Runnable finished) {
        store(context).edit().remove("sleep.asking").apply();
        JSONObject request = question("save-sleep");
        put(request, "requestId", java.util.UUID.randomUUID().toString());
        put(request, "actionId", press.optString("id"));
        save(context, SLEEP, request, press.optString("name"), (ok, message) -> finished.run());
    }

    private static void showAmounts(Context context, String kind, Runnable then) {
        drawAmounts(context, kind, null, context.getString(R.string.loading));
        HubApi.ask(
            question(DUE.equals(kind) ? "monthly-due" : SAVINGS.equals(kind) ? "savings" : "balances"),
            new HubApi.Answer() {
                @Override
                public void ok(JSONObject answer) {
                    store(context).edit().putBoolean("signedOut", false).apply();
                    drawAmounts(context, kind, answer, null);
                    later(context, new Intent(HIDE).putExtra("kind", kind), AMOUNTS_MS);
                    then.run();
                }

                @Override
                public void failed(HubApi.Failure why, String message) {
                    if (why == HubApi.Failure.SIGNED_OUT) signedOut(context);
                    else drawAmounts(context, kind, null, why == HubApi.Failure.REFUSED ? message : context.getString(R.string.balance_failed));
                    then.run();
                }
            }
        );
    }

    // ───────────── What is kept

    private static void note(Context context, String kind, String text, String undoId, JSONObject retry) {
        store(context)
            .edit()
            .putString(kind + ".note", text)
            .putString(kind + ".undo", undoId == null || undoId.isEmpty() ? null : undoId)
            .putString(kind + ".retry", retry == null ? null : retry.toString())
            .apply();
        draw(context, kind);
        if (text != null) later(context, new Intent(CLEAR).putExtra("kind", kind), NOTE_MS);
    }

    /** Nothing of the last person stays on the home screen. */
    static void signedOut(Context context) {
        store(context).edit().clear().putBoolean("signedOut", true).apply();
        drawAll(context);
    }

    /** After signing in, or the first time the app is used, widgets already on the home screen get their buttons. */
    static void fillIfEmpty(Context context) {
        if (present(context, PaymentWidget.class) && !store(context).contains(PAYMENT + ".options")) refresh(context, PAYMENT, () -> {});
        if (present(context, FoodWidget.class) && !store(context).contains(FOOD + ".options")) refresh(context, FOOD, () -> {});
        refreshSleep(context);
        if (store(context).getBoolean("signedOut", false)) {
            store(context).edit().putBoolean("signedOut", false).apply();
            drawAll(context);
        }
    }

    /** Sleep is recorded in the app too, so its widget is not only read when it is empty. */
    static void refreshSleep(Context context) {
        if (present(context, SleepWidget.class)) refresh(context, SLEEP, () -> {});
    }

    // ───────────── Drawing

    static void drawAll(Context context) {
        draw(context, PAYMENT);
        draw(context, FOOD);
        draw(context, SLEEP);
        drawAmounts(context, BALANCE, null, context.getString(R.string.balance_hidden));
        drawAmounts(context, DUE, null, context.getString(R.string.balance_hidden));
        drawAmounts(context, SAVINGS, null, context.getString(R.string.balance_hidden));
    }

    /** The widget of this kind, or null. */
    static Class<? extends AppWidgetProvider> provider(String kind) {
        switch (kind) {
            case PAYMENT:
                return PaymentWidget.class;
            case FOOD:
                return FoodWidget.class;
            case BALANCE:
                return BalanceWidget.class;
            case SAVINGS:
                return SavingsWidget.class;
            case DUE:
                return DueWidget.class;
            case SLEEP:
                return SleepWidget.class;
            default:
                return null;
        }
    }

    /** From Android 12: a name and one thing below it, where the widget is a single row or column of the home screen. */
    private static RemoteViews tiny(Context context, int title, String value, PendingIntent tap) {
        RemoteViews view = new RemoteViews(context.getPackageName(), R.layout.widget_tiny);
        view.setTextViewText(R.id.title, context.getString(title));
        view.setTextViewText(R.id.value, value);
        view.setOnClickPendingIntent(R.id.widget, tap);
        return view;
    }

    private static final SizeF TINY = new SizeF(40, 40);

    static void draw(Context context, String kind) {
        if (PAYMENT.equals(kind)) show(context, PaymentWidget.class, payment(context));
        else if (SLEEP.equals(kind)) show(context, SleepWidget.class, sleep(context));
        else show(context, FoodWidget.class, food(context));
    }

    /** From Android 12 the phone picks the drawing that fits: a low widget has only Debit and Credit, a taller one the usual payments too. */
    private static RemoteViews payment(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return payment(context, FAVOURITES.length);
        return new RemoteViews(Map.of(TINY, tiny(context, R.string.widget_payment, context.getString(R.string.tiny_payment), box(context, PAYMENT, "DEBIT")), new SizeF(110, 100), payment(context, 0), new SizeF(110, 175), payment(context, 2), new SizeF(110, 230), payment(context, FAVOURITES.length)));
    }

    private static RemoteViews payment(Context context, int most) {
        RemoteViews view = new RemoteViews(context.getPackageName(), R.layout.widget_payment);
        view.setOnClickPendingIntent(R.id.title, page(context, "/quick-pay"));
        view.setOnClickPendingIntent(R.id.debit, box(context, PAYMENT, "DEBIT"));
        view.setOnClickPendingIntent(R.id.credit, box(context, PAYMENT, "CREDIT"));
        JSONArray favourites = options(context, PAYMENT).optJSONArray("favourites");
        int all = favourites == null ? 0 : favourites.length();
        int count = Math.min(all, most);
        view.setViewVisibility(R.id.favourites, count > 0 ? View.VISIBLE : View.GONE);
        view.setViewVisibility(R.id.more_favourites, count > 2 ? View.VISIBLE : View.GONE);
        for (int i = 0; i < FAVOURITES.length; i++) {
            if (i >= count) {
                view.setViewVisibility(FAVOURITES[i], View.GONE);
                continue;
            }
            JSONObject favourite = favourites.optJSONObject(i);
            String label = label(favourite);
            view.setViewVisibility(FAVOURITES[i], View.VISIBLE);
            view.setTextViewText(FAVOURITES[i], label);
            view.setContentDescription(FAVOURITES[i], context.getString(R.string.save_favourite, label));
            Intent tap = new Intent(QUICK).putExtra("favourite", favourite.toString()).setData(Uri.parse("hub://favourite/" + i));
            view.setOnClickPendingIntent(FAVOURITES[i], tap(context, tap));
        }
        foot(context, view, PAYMENT, count > 0 ? context.getString(R.string.payment_hint) : all > 0 ? "" : context.getString(R.string.payment_empty));
        return view;
    }

    private static RemoteViews food(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return foodFull(context);
        return new RemoteViews(Map.of(TINY, tiny(context, R.string.widget_food, context.getString(R.string.tiny_food), box(context, FOOD, "LUNCH")), new SizeF(110, 100), foodFull(context)));
    }

    private static RemoteViews foodFull(Context context) {
        RemoteViews view = new RemoteViews(context.getPackageName(), R.layout.widget_food);
        view.setOnClickPendingIntent(R.id.title, page(context, "/food"));
        view.setOnClickPendingIntent(R.id.tiffin, box(context, FOOD, "TIFFIN"));
        view.setOnClickPendingIntent(R.id.lunch, box(context, FOOD, "LUNCH"));
        view.setOnClickPendingIntent(R.id.dinner, box(context, FOOD, "DINNER"));
        foot(context, view, FOOD, context.getString(R.string.food_hint));
        return view;
    }

    /** From Android 12 a low widget has one row of buttons and a taller one two; before that, all of them always show. */
    private static RemoteViews sleep(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return sleep(context, SLEEP_BUTTONS.length);
        return new RemoteViews(Map.of(TINY, tiny(context, R.string.widget_sleep, context.getString(R.string.tiny_sleep), page(context, "/sleep")), new SizeF(110, 100), sleep(context, 2), new SizeF(150, 100), sleep(context, 3), new SizeF(150, 170), sleep(context, SLEEP_BUTTONS.length)));
    }

    private static RemoteViews sleep(Context context, int most) {
        RemoteViews view = new RemoteViews(context.getPackageName(), R.layout.widget_sleep);
        JSONObject now = options(context, SLEEP);
        PendingIntent open = page(context, "/sleep");
        view.setOnClickPendingIntent(R.id.title, open);
        view.setOnClickPendingIntent(R.id.timer, open);

        long since = millis(now.isNull("since") ? "" : now.optString("since"));
        view.setViewVisibility(R.id.title, since == 0 ? View.VISIBLE : View.GONE);
        view.setViewVisibility(R.id.timer, since == 0 ? View.GONE : View.VISIBLE);
        if (since != 0) {
            long base = SystemClock.elapsedRealtime() - Math.max(0, System.currentTimeMillis() - since);
            view.setChronometer(R.id.timer, base, now.optString("sinceLabel").replace("%", "%%") + " %s", true);
        }

        JSONObject asking = asking(context);
        view.setViewVisibility(R.id.ask, asking == null ? View.GONE : View.VISIBLE);
        JSONArray buttons = now.optJSONArray("buttons");
        int count = asking != null || buttons == null ? 0 : Math.min(buttons.length(), most);
        view.setViewVisibility(R.id.row_1, count > 0 ? View.VISIBLE : View.GONE);
        view.setViewVisibility(R.id.row_2, count > 3 ? View.VISIBLE : View.GONE);
        for (int i = 0; i < SLEEP_BUTTONS.length; i++) {
            view.setViewVisibility(SLEEP_BUTTONS[i], i < count ? View.VISIBLE : View.GONE);
            if (i >= count) continue;
            JSONObject button = buttons.optJSONObject(i);
            view.setTextViewText(SLEEP_BUTTONS[i], button.optString("name"));
            Intent press = new Intent(PRESS).putExtra("id", button.optString("id")).putExtra("name", button.optString("name")).setData(Uri.parse("hub://sleep/" + i));
            view.setOnClickPendingIntent(SLEEP_BUTTONS[i], tap(context, press));
        }
        if (asking != null) {
            view.setTextViewText(R.id.confirm, context.getString(R.string.sleep_confirm, asking.optString("name")));
            view.setOnClickPendingIntent(R.id.confirm, tap(context, new Intent(CONFIRM)));
            view.setOnClickPendingIntent(R.id.cancel, tap(context, new Intent(CANCEL)));
        }

        JSONObject last = now.optJSONObject("last");
        String hint = context.getString(buttons == null ? R.string.sleep_empty : R.string.sleep_hint);
        if (last != null) {
            long at = millis(last.optString("at"));
            int day = DateUtils.isToday(at) ? 0 : DateUtils.FORMAT_SHOW_DATE | DateUtils.FORMAT_ABBREV_MONTH;
            hint = context.getString(R.string.sleep_last, last.optString("name"), DateUtils.formatDateTime(context, at, DateUtils.FORMAT_SHOW_TIME | day));
        }
        foot(context, view, SLEEP, asking != null ? context.getString(R.string.sleep_ask) : hint);
        return view;
    }

    /** The moment of a time from the website, or 0. */
    private static long millis(String iso) {
        try {
            return java.time.Instant.parse(iso).toEpochMilli();
        } catch (java.time.format.DateTimeParseException e) {
            return 0;
        }
    }

    /** The line at the bottom: what was just saved with Undo, what went wrong with Try again, or a hint. */
    private static void foot(Context context, RemoteViews view, String kind, String hint) {
        SharedPreferences kept = store(context);
        boolean signedOut = kept.getBoolean("signedOut", false);
        String note = kept.getString(kind + ".note", null);
        String undo = kept.getString(kind + ".undo", null);
        boolean retry = kept.contains(kind + ".retry");
        view.setTextViewText(R.id.note, signedOut ? context.getString(R.string.sign_in) : note == null ? hint : note);
        view.setViewVisibility(R.id.note_action, !signedOut && (undo != null || retry) ? View.VISIBLE : View.GONE);
        view.setOnClickPendingIntent(R.id.note, page(context, signedOut ? "/" : PAYMENT.equals(kind) ? "/quick-pay" : SLEEP.equals(kind) ? "/sleep" : "/food"));
        if (undo == null && !retry) return;
        view.setTextViewText(R.id.note_action, context.getString(undo != null ? R.string.undo : R.string.try_again));
        Intent tap = new Intent(undo != null ? UNDO : RETRY).putExtra("kind", kind).putExtra("id", undo).setData(Uri.parse("hub://note/" + kind));
        view.setOnClickPendingIntent(R.id.note_action, tap(context, tap));
    }

    /** The balance and Monthly Due widgets: the amounts, or hidden with a message when there is no answer to show. They are only ever in this drawing, never in the phone's storage. */
    private static void drawAmounts(Context context, String kind, JSONObject answer, String message) {
        boolean due = DUE.equals(kind);
        Class<? extends AppWidgetProvider> widget = provider(kind);
        if (!present(context, widget)) return;
        boolean signedOut = store(context).getBoolean("signedOut", false);
        JSONObject shown = signedOut ? null : answer;
        String text = signedOut ? context.getString(R.string.sign_in) : message;
        Intent toggle = new Intent(shown != null ? HIDE : SHOW).putExtra("kind", kind).setData(Uri.parse("hub://amounts/" + kind));
        PendingIntent tap = signedOut ? page(context, "/") : tap(context, toggle);
        show(context, widget, due ? due(context, shown, text, tap) : balance(context, kind, shown, text, tap));
    }

    /** Balances or My Savings: the total, and a line for each account or goal. */
    private static RemoteViews balance(Context context, String kind, JSONObject shown, String message, PendingIntent tap) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return balanceFull(context, kind, shown, message, tap);
        String total = shown != null ? rupees(shown.optLong("totalPaise")) : context.getString(R.string.tiny_hidden);
        return new RemoteViews(Map.of(TINY, tiny(context, SAVINGS.equals(kind) ? R.string.widget_savings : R.string.widget_balance, total, tap), new SizeF(100, 100), balanceFull(context, kind, shown, message, tap)));
    }

    private static RemoteViews balanceFull(Context context, String kind, JSONObject shown, String message, PendingIntent tap) {
        RemoteViews view = new RemoteViews(context.getPackageName(), SAVINGS.equals(kind) ? R.layout.widget_savings : R.layout.widget_balance);
        boolean scrolls = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S;
        view.setViewVisibility(scrolls ? R.id.list : R.id.rows, shown != null ? View.VISIBLE : View.GONE);
        view.setViewVisibility(R.id.note, shown != null ? View.GONE : View.VISIBLE);
        view.setTextViewText(R.id.total, shown != null ? rupees(shown.optLong("totalPaise")) : context.getString(R.string.hidden_amount));
        view.setTextViewText(R.id.note, message);
        view.removeAllViews(R.id.rows);
        JSONArray rows = shown != null ? shown.optJSONArray("rows") : null;
        List<RemoteViews> lines = new ArrayList<>();
        if (shown != null && !shown.isNull("leftPaise")) lines.add(line(context, context.getString(R.string.savings_left), shown.optLong("leftPaise")));
        for (int i = 0; rows != null && i < rows.length(); i++) {
            JSONObject row = rows.optJSONObject(i);
            lines.add(line(context, row.optString("name"), row.optLong("amountPaise")));
        }
        if (scrolls) {
            RemoteViews.RemoteCollectionItems.Builder items = new RemoteViews.RemoteCollectionItems.Builder().setHasStableIds(true).setViewTypeCount(1);
            for (int i = 0; i < lines.size(); i++) items.addItem(i, lines.get(i));
            view.setRemoteAdapter(R.id.list, items.build());
        } else {
            for (RemoteViews line : lines) view.addView(R.id.rows, line);
        }
        view.setOnClickPendingIntent(R.id.widget, tap);
        return view;
    }

    private static RemoteViews line(Context context, String name, long paise) {
        RemoteViews line = new RemoteViews(context.getPackageName(), R.layout.widget_balance_row);
        line.setTextViewText(R.id.name, name);
        line.setTextViewText(R.id.amount, rupees(paise));
        return line;
    }

    /** From Android 12 a wide widget has the full names and a heading; a narrow one (and before that, every one) has short names, so nothing is cut off. */
    private static RemoteViews due(Context context, JSONObject shown, String message, PendingIntent tap) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return due(context, shown, message, tap, false);
        return new RemoteViews(Map.of(TINY, tiny(context, R.string.widget_due, mainAmount(context, shown), tap), new SizeF(100, 100), due(context, shown, message, tap, false), new SizeF(210, 150), due(context, shown, message, tap, true)));
    }

    /** What will be left after the dues, or the first amount when that one is not shown. */
    private static String mainAmount(Context context, JSONObject shown) {
        JSONArray rows = shown == null ? null : shown.optJSONArray("rows");
        if (rows == null || rows.length() == 0) return context.getString(R.string.tiny_hidden);
        JSONObject main = rows.optJSONObject(0);
        for (int i = 0; i < rows.length(); i++) if (rows.optJSONObject(i).optString("name").startsWith("Balance ") && !rows.optJSONObject(i).optString("name").equals("Balance Amount")) main = rows.optJSONObject(i);
        return rupees(main.optLong("amountPaise"));
    }

    /** "Balance on <date>" is large at the top, with the other amounts below it; all of them share the height, so all are always in view. */
    private static RemoteViews due(Context context, JSONObject shown, String message, PendingIntent tap, boolean wide) {
        RemoteViews view = new RemoteViews(context.getPackageName(), R.layout.widget_due);
        view.setOnClickPendingIntent(R.id.widget, tap);
        view.setViewVisibility(R.id.heading, shown == null || wide ? View.VISIBLE : View.GONE);
        view.setViewVisibility(R.id.total, shown == null ? View.VISIBLE : View.GONE);
        view.setViewVisibility(R.id.note, shown == null ? View.VISIBLE : View.GONE);
        view.setTextViewText(R.id.note, message);
        view.setViewVisibility(R.id.main_name, View.GONE);
        view.setViewVisibility(R.id.main_amount, View.GONE);
        int line = 0;
        JSONArray rows = shown == null ? null : shown.optJSONArray("rows");
        for (int i = 0; rows != null && i < rows.length(); i++) {
            JSONObject row = rows.optJSONObject(i);
            String name = row.optString("name");
            String amount = rupees(row.optLong("amountPaise"));
            if (name.startsWith("Balance on ") || name.equals("Balance after dues")) {
                view.setViewVisibility(R.id.main_name, View.VISIBLE);
                view.setViewVisibility(R.id.main_amount, View.VISIBLE);
                // "Balance on 6th December" as "Balance on 6th Dec" where there is little room.
                view.setTextViewText(R.id.main_name, wide ? name : name.replaceAll("(\\d\\w+ \\p{L}{3})\\p{L}+", "$1"));
                view.setTextViewText(R.id.main_amount, amount);
            } else if (line < DUE_LINES.length) {
                view.setViewVisibility(DUE_LINES[line], View.VISIBLE);
                view.setTextViewText(DUE_NAMES[line], wide ? name : shortName(name));
                view.setTextViewText(DUE_AMOUNTS[line], amount);
                line++;
            }
        }
        for (; line < DUE_LINES.length; line++) view.setViewVisibility(DUE_LINES[line], View.GONE);
        return view;
    }

    /** The website's names, shortened to fit beside an amount in a narrow widget. */
    private static String shortName(String name) {
        switch (name) {
            case "My Monthly Bills":
                return "Bills";
            case "Debt Amount":
                return "Debt";
            case "Balance Amount":
                return "Balance";
            default:
                return name;
        }
    }

    private static String label(JSONObject favourite) {
        return favourite.optString("reason") + " " + rupees(favourite.optLong("amountPaise"));
    }

    private static void show(Context context, Class<? extends AppWidgetProvider> widget, RemoteViews view) {
        AppWidgetManager.getInstance(context).updateAppWidget(new ComponentName(context, widget), view);
    }

    private static boolean present(Context context, Class<? extends AppWidgetProvider> widget) {
        return AppWidgetManager.getInstance(context).getAppWidgetIds(new ComponentName(context, widget)).length > 0;
    }

    // ───────────── Taps

    private static PendingIntent tap(Context context, Intent intent) {
        intent.setClass(context, WidgetReceiver.class);
        return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** Opens the small entry box over the home screen. */
    private static PendingIntent box(Context context, String kind, String choice) {
        Intent intent = new Intent(context, PAYMENT.equals(kind) ? PaymentActivity.class : EntryActivity.class)
            .setData(Uri.parse("hub://entry/" + kind + "/" + choice))
            .putExtra("kind", kind)
            .putExtra("choice", choice)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
        return PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static PendingIntent page(Context context, String path) {
        return PendingIntent.getActivity(context, 0, pageIntent(context, Uri.parse(HubApi.SITE + path)), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static Intent pageIntent(Context context, Uri page) {
        return new Intent(Intent.ACTION_VIEW, page, context, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    }

    private static void later(Context context, Intent intent, long ms) {
        String kind = intent.getStringExtra("kind");
        if (kind != null) intent.setData(Uri.parse("hub://later/" + kind));
        Alarms.set(context, AlarmManager.ELAPSED_REALTIME, SystemClock.elapsedRealtime() + ms, tap(context, intent));
    }

    static JSONObject question(String what) {
        JSONObject question = new JSONObject();
        put(question, "do", what);
        return question;
    }

    static void put(JSONObject object, String key, Object value) {
        try {
            object.put(key, value);
        } catch (JSONException e) {
            throw new IllegalArgumentException(e);
        }
    }

    private static JSONObject parse(String text) {
        try {
            return new JSONObject(text == null ? "{}" : text);
        } catch (JSONException e) {
            return new JSONObject();
        }
    }
}
