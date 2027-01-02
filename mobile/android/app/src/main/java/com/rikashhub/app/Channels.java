package com.rikashhub.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.media.AudioAttributes;
import android.net.Uri;
import org.json.JSONObject;

/** A phone fixes the sound, vibration and pop-up of a channel when it is made, so each mix of them chosen in My Hub has its own. */
final class Channels {

    /** Wait, vibrate, wait… in milliseconds: about five seconds, and it stops when the reminder is answered. */
    static final long[] VIBRATION = {0, 700, 300, 700, 300, 700, 600, 700, 300, 700, 300, 700};

    private Channels() {}

    static String id(String soundKey, boolean vibrate, boolean popup, boolean ring) {
        return (ring ? "ring-" : "alert-") + soundKey + (vibrate ? "-vibrate" : "") + (popup || ring ? "" : "-quiet");
    }

    /** The channel an alert goes through; made when it is not there yet. */
    static String of(Context context, JSONObject alert, boolean ring) {
        String sound = Sounds.playable(context, alert.optString("sound", "chime"));
        boolean vibrate = alert.optBoolean("vibrate", true);
        boolean popup = alert.optBoolean("popup", true);
        String id = id(Sounds.key(context, sound), vibrate, popup, ring);
        String name = Sounds.NONE.equals(sound) ? context.getString(R.string.sound_none) : Sounds.uploaded(sound) ? context.getString(R.string.sound_own) : Character.toUpperCase(sound.charAt(0)) + sound.substring(1);
        String title = context.getString(ring ? R.string.channel_ring : popup ? R.string.channel_popup : R.string.channel_plain, name);
        NotificationChannel channel = new NotificationChannel(id, vibrate ? title + ", " + context.getString(R.string.with_vibration) : title, popup || ring ? NotificationManager.IMPORTANCE_HIGH : NotificationManager.IMPORTANCE_DEFAULT);
        channel.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
        channel.enableVibration(vibrate);
        if (vibrate) channel.setVibrationPattern(VIBRATION);
        Uri uri = Sounds.uri(context, sound);
        AudioAttributes how = new AudioAttributes.Builder().setUsage(ring ? AudioAttributes.USAGE_ALARM : AudioAttributes.USAGE_NOTIFICATION).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
        channel.setSound(uri, uri == null ? null : how);
        context.getSystemService(NotificationManager.class).createNotificationChannel(channel);
        return id;
    }
}
