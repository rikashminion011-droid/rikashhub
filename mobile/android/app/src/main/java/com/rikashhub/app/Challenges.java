package com.rikashhub.app;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import androidx.core.app.NotificationCompat;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Challenge notifications: alarms the website hands over days ahead, each with a Done button that ticks the day without opening the app. */
final class Challenges {

    static final String RING = "com.rikashhub.app.CHALLENGE_RING";
    static final String DONE = "com.rikashhub.app.CHALLENGE_DONE";

    /** Around its moment an alarm is left alone: it is just about to ring. */
    private static final long RINGING_MS = 30_000;
    /** The phone was off at the time: still worth ringing this much later. */
    private static final long LATE_MS = 3 * 60 * 60_000;

    private Challenges() {}

    private static SharedPreferences store(Context context) {
        return context.getSharedPreferences("challenges", Context.MODE_PRIVATE);
    }

    private static JSONArray kept(Context context) {
        try {
            return new JSONArray(store(context).getString("alerts", "[]"));
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    /** Rings exactly these from now on. */
    static void set(Context context, JSONArray alerts, String sound) {
        store(context).edit().putString("sound", sound).apply();
        JSONArray before = kept(context);
        if (before.toString().equals(alerts.toString())) return;
        Set<Integer> wanted = new HashSet<>();
        Set<Integer> had = new HashSet<>();
        for (int i = 0; i < alerts.length(); i++) wanted.add(alerts.optJSONObject(i).optInt("id"));
        JSONArray next = new JSONArray();
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        long now = System.currentTimeMillis();
        for (int i = 0; i < before.length(); i++) {
            JSONObject alert = before.optJSONObject(i);
            had.add(alert.optInt("id"));
            if (wanted.contains(alert.optInt("id"))) continue;
            if (alert.optLong("at") <= now + RINGING_MS) next.put(alert);
            else alarms.cancel(ring(context, alert.optInt("id")));
        }
        for (int i = 0; i < alerts.length(); i++) {
            JSONObject alert = alerts.optJSONObject(i);
            next.put(alert);
            if (!had.contains(alert.optInt("id"))) Alarms.set(context, AlarmManager.RTC_WAKEUP, alert.optLong("at"), ring(context, alert.optInt("id")));
        }
        store(context).edit().putString("alerts", next.toString()).apply();
    }

    /** Signed out: nothing rings and nothing stays on the screen. */
    static void clear(Context context) {
        JSONArray alerts = kept(context);
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        NotificationManager shown = context.getSystemService(NotificationManager.class);
        for (int i = 0; i < alerts.length(); i++) alarms.cancel(ring(context, alerts.optJSONObject(i).optInt("id")));
        for (var one : shown.getActiveNotifications()) if (one.getTag() != null && one.getTag().startsWith("challenge:")) shown.cancel(one.getTag(), one.getId());
        store(context).edit().clear().apply();
    }

    /** A phone forgets its alarms when it restarts or the app is updated. */
    static void restore(Context context) {
        JSONArray alerts = kept(context);
        JSONArray next = new JSONArray();
        long now = System.currentTimeMillis();
        for (int i = 0; i < alerts.length(); i++) {
            JSONObject alert = alerts.optJSONObject(i);
            if (alert.optLong("at") < now - LATE_MS) continue;
            next.put(alert);
            Alarms.set(context, AlarmManager.RTC_WAKEUP, alert.optLong("at"), ring(context, alert.optInt("id")));
        }
        store(context).edit().putString("alerts", next.toString()).apply();
    }

    private static PendingIntent ring(Context context, int id) {
        Intent intent = new Intent(RING, Uri.parse("hub://challenge/" + id), context, ChallengeReceiver.class).putExtra("id", id);
        return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static void rang(Context context, int id) {
        JSONArray alerts = kept(context);
        JSONArray next = new JSONArray();
        JSONObject due = null;
        for (int i = 0; i < alerts.length(); i++) {
            JSONObject alert = alerts.optJSONObject(i);
            if (alert.optInt("id") == id) due = alert;
            else next.put(alert);
        }
        if (due == null) return;
        store(context).edit().putString("alerts", next.toString()).apply();
        show(context, due, due.optString("body"), false);
    }

    private static void show(Context context, JSONObject alert, String body, boolean quiet) {
        String sound = store(context).getString("sound", "DEFAULT");
        String channel = channel(context, sound);
        String challenge = alert.optString("challengeId");
        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, channel)
            .setSmallIcon(R.drawable.ic_stat_hub)
            .setColor(0xFFFFC400)
            .setContentTitle(alert.optString("title"))
            .setContentText(body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setAutoCancel(true)
            .setOnlyAlertOnce(quiet)
            .setContentIntent(Widgets.page(context, "/habits"));
        if (!alert.isNull("done")) {
            Intent done = new Intent(DONE, Uri.parse("hub://challenge-done/" + challenge), context, ChallengeReceiver.class).putExtra("alert", alert.toString());
            builder.addAction(0, alert.optString("done"), PendingIntent.getBroadcast(context, 0, done, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        }
        // One for each challenge: the evening's takes the place of the morning's.
        context.getSystemService(NotificationManager.class).notify(tag(alert), 1, builder.build());
    }

    private static String tag(JSONObject alert) {
        return "challenge:" + alert.optString("challengeId");
    }

    /** The Done button. */
    static void done(Context context, String text, Runnable finished) {
        JSONObject alert;
        try {
            alert = new JSONObject(text == null ? "" : text);
        } catch (JSONException e) {
            finished.run();
            return;
        }
        show(context, alert, context.getString(R.string.saving), true);
        JSONObject request = Widgets.question("challenge-done");
        Widgets.put(request, "challengeId", alert.optString("challengeId"));
        Widgets.put(request, "date", alert.optString("date"));
        HubApi.ask(
            request,
            new HubApi.Answer() {
                @Override
                public void ok(JSONObject answer) {
                    Widgets.changed = true;
                    context.getSystemService(NotificationManager.class).cancel(tag(alert), 1);
                    JSONObject next = answer.optJSONObject("challenges");
                    if (next != null && next.optJSONArray("alerts") != null) set(context, next.optJSONArray("alerts"), next.optString("sound", "DEFAULT"));
                    finished.run();
                }

                @Override
                public void failed(HubApi.Failure why, String message) {
                    String body = why == HubApi.Failure.SIGNED_OUT ? context.getString(R.string.sign_in) : why == HubApi.Failure.REFUSED ? message : context.getString(R.string.challenge_failed);
                    show(context, alert, body, true);
                    finished.run();
                }
            }
        );
    }

    /** A phone fixes the sound of a channel when it is made, so each sound has its own. */
    private static String channel(Context context, String sound) {
        boolean alarm = "ALARM".equals(sound);
        boolean silent = "SILENT".equals(sound);
        String id = alarm ? "challenges-alarm" : silent ? "challenges-silent" : "challenges";
        int name = alarm ? R.string.channel_alarm : silent ? R.string.channel_silent : R.string.channel_default;
        NotificationChannel channel = new NotificationChannel(id, context.getString(name), NotificationManager.IMPORTANCE_HIGH);
        channel.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
        channel.enableVibration(true);
        if (silent) channel.setSound(null, null);
        if (alarm) channel.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM), new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
        context.getSystemService(NotificationManager.class).createNotificationChannel(channel);
        return id;
    }
}
