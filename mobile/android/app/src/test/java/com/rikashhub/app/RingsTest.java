package com.rikashhub.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import android.app.Application;
import android.app.Notification;
import android.app.NotificationManager;
import android.content.Intent;
import android.media.AudioAttributes;
import android.widget.TextView;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;

/** An alarm ringing until it is stopped, its snooze, and the sound of each alert. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = {29, 34})
public class RingsTest {

    private Application app;
    private JSONObject ring;

    @Before
    public void set() throws Exception {
        app = RuntimeEnvironment.getApplication();
        ring = new JSONObject().put("id", 7).put("title", "Wake up").put("at", System.currentTimeMillis() + 60_000).put("sound", "siren").put("vibrate", true).put("ring", new JSONObject().put("itemId", "a1"));
        Rings.set(app, new JSONArray().put(ring));
    }

    private Notification shown() {
        var all = app.getSystemService(NotificationManager.class).getActiveNotifications();
        return all.length == 0 ? null : all[0].getNotification();
    }

    private JSONArray kept(String list) throws Exception {
        return new JSONArray(app.getSharedPreferences(list, 0).getString("alerts", "[]"));
    }

    @Test
    public void ringsAgainAndAgainUntilStopped() throws Exception {
        Rings.rang(app, 7);
        assertTrue((shown().flags & Notification.FLAG_INSISTENT) != 0);
        assertEquals(3, shown().actions.length);
        var channel = app.getSystemService(NotificationManager.class).getNotificationChannel(shown().getChannelId());
        assertEquals("android.resource://com.rikashhub.app/raw/siren", channel.getSound().toString());
        assertEquals(AudioAttributes.USAGE_ALARM, channel.getAudioAttributes().getUsage());
        Rings.answer(app, ring.toString(), 0, () -> {});
        assertNull(shown());
        assertEquals(0, kept("rings").length());
    }

    @Test
    public void aSnoozeOutlivesTheWebsitesListButNotAStopOnThePage() throws Exception {
        Rings.rang(app, 7);
        Rings.answer(app, ring.toString(), 5, () -> {});
        assertNull(shown());
        Rings.set(app, new JSONArray());
        assertEquals(1, kept("rings").length());
        Rings.stopped(app, "a1");
        assertEquals(0, kept("rings").length());
    }

    @Test
    public void theBoxStops() {
        RingActivity box = Robolectric.buildActivity(RingActivity.class, new Intent().putExtra("alert", ring.toString())).setup().get();
        assertEquals("Wake up", ((TextView) box.findViewById(R.id.title)).getText().toString());
        box.findViewById(R.id.stop).performClick();
        assertTrue(box.isFinishing());
    }

    @Test
    public void eachReminderHasItsOwnSoundAndPopUp() throws Exception {
        JSONObject quiet = new JSONObject().put("id", 1).put("title", "Bill").put("body", "").put("at", 1).put("reminderId", "r").put("sound", "none").put("vibrate", false).put("popup", false).put("doneText", "Paid");
        JSONObject plain = new JSONObject().put("id", 2).put("title", "Doctor").put("body", "").put("at", 1).put("sound", "00000000-0000-0000-0000-000000000000");
        Reminders.set(app, new JSONArray().put(quiet).put(plain), null);
        NotificationManager manager = app.getSystemService(NotificationManager.class);
        Reminders.rang(app, 1);
        assertNull(shown().fullScreenIntent);
        assertEquals("Paid", shown().actions[0].title.toString());
        var channel = manager.getNotificationChannel(shown().getChannelId());
        assertNull(channel.getSound());
        assertFalse(channel.shouldVibrate());
        manager.cancelAll();
        Reminders.rang(app, 2);
        assertNull(shown().actions);
        // Not fetched yet, so the usual sound plays.
        assertEquals("android.resource://com.rikashhub.app/raw/chime", manager.getNotificationChannel(shown().getChannelId()).getSound().toString());
    }
}
