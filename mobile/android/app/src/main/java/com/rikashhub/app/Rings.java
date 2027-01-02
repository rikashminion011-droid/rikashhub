package com.rikashhub.app;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.text.format.DateFormat;
import android.widget.Toast;
import androidx.core.app.NotificationCompat;
import java.util.Date;
import java.util.Objects;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** The sleep page's alarms and naps: each rings, vibrates and shows its box until it is stopped or snoozed. */
final class Rings {

    static final String RING = "com.rikashhub.app.ALARM_RING";
    static final String STOP = "com.rikashhub.app.ALARM_STOP";
    static final String SNOOZE = "com.rikashhub.app.ALARM_SNOOZE";
    static final int[] SNOOZES = {5, 10};
    private static final String TAG = "ring:";

    private static final AlarmList LIST = new AlarmList("rings", (context, id) -> {
        Intent intent = new Intent(RING, Uri.parse("hub://ring/" + id), context, ReminderReceiver.class).putExtra("id", id);
        return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    });

    private Rings() {}

    static void set(Context context, JSONArray rings) {
        LIST.set(context, rings);
    }

    static void restore(Context context) {
        LIST.restore(context);
    }

    static void clear(Context context) {
        LIST.clear(context);
        NotificationManager shown = context.getSystemService(NotificationManager.class);
        for (var one : shown.getActiveNotifications()) if (one.getTag() != null && one.getTag().startsWith(TAG)) shown.cancel(one.getTag(), one.getId());
        RingActivity.close(null);
    }

    static String itemId(JSONObject alert) {
        JSONObject ring = alert.optJSONObject("ring");
        return ring == null ? "" : ring.optString("itemId");
    }

    static void rang(Context context, int id) {
        JSONObject alert = LIST.take(context, id);
        if (alert == null) return;
        PendingIntent box = PendingIntent.getActivity(
            context,
            0,
            new Intent(context, RingActivity.class).setData(Uri.parse("hub://ring-box/" + itemId(alert))).putExtra("alert", alert.toString()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, Channels.of(context, alert, true))
            .setSmallIcon(R.drawable.ic_stat_hub)
            .setColor(0xFFFFC400)
            .setContentTitle(alert.optString("title"))
            .setContentText(DateFormat.getTimeFormat(context).format(new Date(alert.optLong("at"))))
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setOngoing(true)
            .setContentIntent(box)
            .setFullScreenIntent(box, true)
            // Swiped away counts as stopped: it would otherwise fall silent with nothing to show for it.
            .setDeleteIntent(button(context, alert, STOP, 0))
            .addAction(0, context.getString(R.string.stop), button(context, alert, STOP, 0));
        for (int minutes : SNOOZES) builder.addAction(0, context.getString(R.string.snooze_for, minutes), button(context, alert, SNOOZE, minutes));
        Notification notification = builder.build();
        // Sound and vibration again and again.
        notification.flags |= Notification.FLAG_INSISTENT;
        context.getSystemService(NotificationManager.class).notify(TAG + itemId(alert), 1, notification);
    }

    private static PendingIntent button(Context context, JSONObject alert, String action, int minutes) {
        Intent intent = new Intent(action, Uri.parse("hub://ring-answer/" + itemId(alert) + "/" + minutes), context, ReminderReceiver.class).putExtra("alert", alert.toString()).putExtra("minutes", minutes);
        return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** Silent, on the phone and in its box. */
    private static void quiet(Context context, String itemId) {
        context.getSystemService(NotificationManager.class).cancel(TAG + itemId, 1);
        RingActivity.close(itemId);
    }

    /** Stopped on the page; a snooze still waiting goes too. */
    static void stopped(Context context, String itemId) {
        quiet(context, itemId);
        LIST.remove(context, (alert) -> alert.optBoolean("local") && itemId.equals(itemId(alert)));
    }

    static void answer(Context context, String text, int snooze, Runnable finished) {
        JSONObject alert;
        try {
            alert = new JSONObject(text == null ? "" : text);
        } catch (JSONException e) {
            finished.run();
            return;
        }
        String itemId = itemId(alert);
        if (snooze > 0) {
            quiet(context, itemId);
            long at = System.currentTimeMillis() + snooze * 60_000L;
            Widgets.put(alert, "at", at);
            Widgets.put(alert, "id", (Objects.hash(itemId, at) & 0x7ffffffe) + 1);
            // Only this phone knows of it, so the website's list must not take it away.
            Widgets.put(alert, "local", true);
            LIST.add(context, alert);
            Toast.makeText(context, context.getString(R.string.ring_snoozed, snooze), Toast.LENGTH_SHORT).show();
            finished.run();
            return;
        }
        stopped(context, itemId);
        JSONObject request = Widgets.question("ring-stop");
        Widgets.put(request, "itemId", itemId);
        HubApi.ask(
            request,
            new HubApi.Answer() {
                @Override
                public void ok(JSONObject reply) {
                    JSONArray next = reply.optJSONArray("rings");
                    if (next != null) set(context, next);
                    Widgets.changed = true;
                    finished.run();
                }

                @Override
                public void failed(HubApi.Failure why, String message) {
                    // It is silent, which is what matters; the page only misses when it was stopped.
                    finished.run();
                }
            }
        );
    }
}
