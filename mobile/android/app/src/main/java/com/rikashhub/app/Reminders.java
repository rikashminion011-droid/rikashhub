package com.rikashhub.app;

import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.widget.Toast;
import androidx.core.app.NotificationCompat;
import java.util.Objects;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Reminders with Completed, Decline and Snooze. One rings as a notification that drops down over whatever is open; with the
 * screen off or locked its box (ReminderActivity) opens by itself. After a snooze it all comes again.
 */
final class Reminders {

    static final String RING = "com.rikashhub.app.REMINDER_RING";
    static final String ANSWER = "com.rikashhub.app.REMINDER_ANSWER";
    static final String DONE = "reminder-done";
    static final String DECLINE = "reminder-decline";
    static final String SNOOZE = "reminder-snooze";
    private static final String TAG = "reminder:";

    private static final AlarmList LIST = new AlarmList("reminders", (context, id) -> {
        Intent intent = new Intent(RING, Uri.parse("hub://reminder/" + id), context, ReminderReceiver.class).putExtra("id", id);
        return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    });

    private Reminders() {}

    static void set(Context context, JSONArray alerts, JSONArray snoozeMinutes) {
        if (snoozeMinutes != null && snoozeMinutes.length() > 0) LIST.store(context).edit().putString("snooze", snoozeMinutes.toString()).apply();
        LIST.set(context, alerts);
    }

    /** The snooze choices from Settings › Reminders, in minutes. */
    static JSONArray snoozeMinutes(Context context) {
        try {
            return new JSONArray(LIST.store(context).getString("snooze", "[5,10,30,60]"));
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    static String snoozeLabel(Context context, int minutes) {
        if (minutes >= 1440 && minutes % 1440 == 0) return context.getResources().getQuantityString(R.plurals.days, minutes / 1440, minutes / 1440);
        if (minutes >= 60 && minutes % 60 == 0) return context.getString(R.string.hours, minutes / 60);
        return context.getString(R.string.minutes, minutes);
    }

    static void restore(Context context) {
        LIST.restore(context);
    }

    static void clear(Context context) {
        LIST.clear(context);
        NotificationManager shown = context.getSystemService(NotificationManager.class);
        for (var one : shown.getActiveNotifications()) if (one.getTag() != null && one.getTag().startsWith(TAG)) shown.cancel(one.getTag(), one.getId());
    }

    /** Answered on the page. */
    static void hide(Context context, String reminderId) {
        context.getSystemService(NotificationManager.class).cancel(TAG + reminderId, 1);
    }

    static void rang(Context context, int id) {
        JSONObject alert = LIST.take(context, id);
        if (alert == null) return;
        show(context, alert, alert.optString("body"), false);
        MainActivity.reminderRang();
    }

    private static void show(Context context, JSONObject alert, String body, boolean quiet) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (alert.optString("reminderId").isEmpty()) {
            plain(context, alert, body, manager);
            return;
        }
        PendingIntent box = box(context, alert, false);
        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, Channels.of(context, alert, false))
            .setSmallIcon(R.drawable.ic_stat_hub)
            .setColor(0xFFFFC400)
            .setContentTitle(alert.optString("title"))
            .setContentText(body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setOnlyAlertOnce(quiet)
            .setContentIntent(box)
            .addAction(0, doneText(context, alert), button(context, alert, DONE))
            .addAction(0, context.getString(R.string.decline), button(context, alert, DECLINE))
            .addAction(0, context.getString(R.string.snooze), box(context, alert, true));
        if (!quiet && alert.optBoolean("popup", true)) builder.setFullScreenIntent(box, true);
        manager.notify(TAG + alert.optString("reminderId"), 1, builder.build());
    }

    /** "Completed", or what suits this one ("Paid"). */
    static String doneText(Context context, JSONObject alert) {
        return alert.optString("doneText", context.getString(R.string.completed));
    }

    /** An entry of My Schedule has nothing to answer: it opens the page. */
    private static void plain(Context context, JSONObject alert, String body, NotificationManager manager) {
        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, Channels.of(context, alert, false))
            .setSmallIcon(R.drawable.ic_stat_hub)
            .setColor(0xFFFFC400)
            .setContentTitle(alert.optString("title"))
            .setContentText(body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setCategory(NotificationCompat.CATEGORY_EVENT)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setAutoCancel(true)
            .setContentIntent(Widgets.page(context, "/schedule"));
        manager.notify(TAG + "schedule:" + alert.optInt("id"), 1, builder.build());
    }

    /** The website's answer has only the reminders with buttons; the others stay as they are. */
    private static JSONArray withOthers(Context context, JSONArray reminders) {
        JSONArray kept = LIST.kept(context);
        for (int i = 0; i < kept.length(); i++) if (kept.optJSONObject(i).optString("reminderId").isEmpty()) reminders.put(kept.optJSONObject(i));
        return reminders;
    }

    private static PendingIntent box(Context context, JSONObject alert, boolean snooze) {
        Intent intent = new Intent(context, ReminderActivity.class)
            .setData(Uri.parse("hub://reminder-box/" + alert.optString("reminderId") + (snooze ? "/snooze" : "")))
            .putExtra("alert", alert.toString())
            .putExtra("snooze", snooze)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent button(Context context, JSONObject alert, String answer) {
        Intent intent = new Intent(ANSWER, Uri.parse("hub://" + answer + "/" + alert.optString("reminderId")), context, ReminderReceiver.class).putExtra("alert", alert.toString()).putExtra("answer", answer);
        return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** One of the three answers, from the notification or the box. */
    static void answer(Context context, String text, String answer, int minutes, Runnable finished) {
        JSONObject alert;
        try {
            alert = new JSONObject(text == null ? "" : text);
        } catch (JSONException e) {
            finished.run();
            return;
        }
        String reminderId = alert.optString("reminderId");
        boolean snooze = SNOOZE.equals(answer);
        if (DONE.equals(answer)) show(context, alert, context.getString(R.string.saving), true);
        else hide(context, reminderId);
        if (snooze) {
            // Set here first, so it comes back even without internet. The website's own list then takes its place.
            long at = System.currentTimeMillis() + minutes * 60_000L;
            JSONObject again = copy(alert);
            Widgets.put(again, "at", at);
            Widgets.put(again, "id", (Objects.hash(reminderId, at) & 0x7ffffffe) + 1);
            LIST.add(context, again);
            toast(context, context.getString(R.string.snoozed, snoozeLabel(context, minutes)));
        }
        JSONObject request = Widgets.question(answer);
        Widgets.put(request, "reminderId", reminderId);
        if (snooze) Widgets.put(request, "minutes", minutes);
        HubApi.ask(
            request,
            new HubApi.Answer() {
                @Override
                public void ok(JSONObject reply) {
                    hide(context, reminderId);
                    JSONObject next = reply.optJSONObject("reminders");
                    if (next != null && next.optJSONArray("alerts") != null) set(context, withOthers(context, next.optJSONArray("alerts")), next.optJSONArray("snoozeMinutes"));
                    if (!snooze) toast(context, context.getString(DONE.equals(answer) ? R.string.completed_saved : R.string.declined));
                    Widgets.changed = true;
                    MainActivity.reminderAnswered(reminderId);
                    finished.run();
                }

                @Override
                public void failed(HubApi.Failure why, String message) {
                    String body = why == HubApi.Failure.SIGNED_OUT ? context.getString(R.string.sign_in) : why == HubApi.Failure.REFUSED ? message : context.getString(R.string.reminder_failed);
                    // A snooze still rings from this phone, and a decline has nothing more to do: only Completed must be pressed again.
                    if (DONE.equals(answer)) {
                        show(context, alert, body, true);
                        toast(context, body);
                    }
                    finished.run();
                }
            }
        );
    }

    private static JSONObject copy(JSONObject alert) {
        try {
            return new JSONObject(alert.toString());
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }

    private static void toast(Context context, String text) {
        Toast.makeText(context, text, Toast.LENGTH_SHORT).show();
    }
}
