package com.rikashhub.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.SharedPreferences;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Alarms the website hands over days ahead, each with its own number ("id") and moment ("at"), kept so they outlive a restart of the phone. */
final class AlarmList {

    interface Ring {
        /** What the alarm with this number starts. */
        PendingIntent of(Context context, int id);
    }

    /** Around its moment an alarm is left alone: it is just about to ring. */
    private static final long RINGING_MS = 30_000;
    /** The phone was off at the time: still worth ringing this much later. */
    private static final long LATE_MS = 3 * 60 * 60_000;

    private final String name;
    private final Ring ring;

    AlarmList(String name, Ring ring) {
        this.name = name;
        this.ring = ring;
    }

    SharedPreferences store(Context context) {
        return context.getSharedPreferences(name, Context.MODE_PRIVATE);
    }

    JSONArray kept(Context context) {
        try {
            return new JSONArray(store(context).getString("alerts", "[]"));
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    private void keep(Context context, JSONArray alerts) {
        store(context).edit().putString("alerts", alerts.toString()).apply();
    }

    private void start(Context context, JSONObject alert) {
        Alarms.set(context, AlarmManager.RTC_WAKEUP, alert.optLong("at"), ring.of(context, alert.optInt("id")));
    }

    /** Rings exactly these from now on. */
    void set(Context context, JSONArray alerts) {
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
            // Set by this phone alone (an alarm's snooze).
            if (alert.optBoolean("local")) {
                next.put(alert);
                continue;
            }
            if (alert.optLong("at") <= now + RINGING_MS) next.put(alert);
            else alarms.cancel(ring.of(context, alert.optInt("id")));
        }
        for (int i = 0; i < alerts.length(); i++) {
            JSONObject alert = alerts.optJSONObject(i);
            next.put(alert);
            if (!had.contains(alert.optInt("id"))) start(context, alert);
        }
        keep(context, next);
    }

    /** One more, beside those already set. */
    void add(Context context, JSONObject alert) {
        JSONArray alerts = kept(context);
        alerts.put(alert);
        keep(context, alerts);
        start(context, alert);
    }

    /** Takes some off the list. */
    void remove(Context context, java.util.function.Predicate<JSONObject> which) {
        JSONArray alerts = kept(context);
        JSONArray next = new JSONArray();
        for (int i = 0; i < alerts.length(); i++) {
            JSONObject alert = alerts.optJSONObject(i);
            if (which.test(alert)) context.getSystemService(AlarmManager.class).cancel(ring.of(context, alert.optInt("id")));
            else next.put(alert);
        }
        if (next.length() < alerts.length()) keep(context, next);
    }

    /** Signed out: nothing rings. */
    void clear(Context context) {
        JSONArray alerts = kept(context);
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        for (int i = 0; i < alerts.length(); i++) alarms.cancel(ring.of(context, alerts.optJSONObject(i).optInt("id")));
        store(context).edit().clear().apply();
    }

    /** A phone forgets its alarms when it restarts or the app is updated. */
    void restore(Context context) {
        JSONArray alerts = kept(context);
        JSONArray next = new JSONArray();
        long now = System.currentTimeMillis();
        for (int i = 0; i < alerts.length(); i++) {
            JSONObject alert = alerts.optJSONObject(i);
            if (alert.optLong("at") < now - LATE_MS) continue;
            next.put(alert);
            start(context, alert);
        }
        keep(context, next);
    }

    /** The one that rang, taken off the list; null when it is no longer wanted. */
    JSONObject take(Context context, int id) {
        JSONArray alerts = kept(context);
        JSONArray next = new JSONArray();
        JSONObject due = null;
        for (int i = 0; i < alerts.length(); i++) {
            JSONObject alert = alerts.optJSONObject(i);
            if (alert.optInt("id") == id) due = alert;
            else next.put(alert);
        }
        if (due != null) keep(context, next);
        return due;
    }
}
