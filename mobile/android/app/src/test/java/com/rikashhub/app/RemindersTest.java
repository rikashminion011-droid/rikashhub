package com.rikashhub.app;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;

import android.app.Application;
import android.app.Notification;
import android.app.NotificationManager;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.TextView;
import java.io.File;
import java.io.FileOutputStream;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import org.robolectric.shadows.ShadowToast;

/** A reminder ringing, being answered without internet or a sign-in, and coming back after a snooze. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = {29, 34}, qualifiers = "w390dp-h844dp-xhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class RemindersTest {

    private Application app;
    private JSONObject alert;

    @Before
    public void set() throws Exception {
        app = RuntimeEnvironment.getApplication();
        alert = new JSONObject().put("id", 5).put("title", "Drink water").put("body", "Two glasses").put("at", System.currentTimeMillis() + 60_000).put("reminderId", "r1");
        Reminders.set(app, new JSONArray().put(alert), new JSONArray("[5,10,30,60,1440]"));
    }

    private Notification shown() {
        var all = app.getSystemService(NotificationManager.class).getActiveNotifications();
        return all.length == 0 ? null : all[0].getNotification();
    }

    private JSONArray kept() throws Exception {
        return new JSONArray(app.getSharedPreferences("reminders", 0).getString("alerts", "[]"));
    }

    @Test
    public void ringsOnceWithItsThreeButtons() throws Exception {
        Reminders.rang(app, 5);
        assertEquals("Drink water", shown().extras.getString(Notification.EXTRA_TITLE));
        assertEquals(3, shown().actions.length);
        var channel = app.getSystemService(NotificationManager.class).getNotificationChannel(shown().getChannelId());
        assertTrue(channel.shouldVibrate());
        assertArrayEquals(Reminders.VIBRATION, channel.getVibrationPattern());
        assertNotNull(shown().fullScreenIntent);
        assertEquals(0, kept().length());
        Reminders.hide(app, "r1");
        Reminders.rang(app, 5);
        assertNull(shown());
    }

    @Test
    public void comesBackAfterASnooze() throws Exception {
        Reminders.rang(app, 5);
        long before = System.currentTimeMillis();
        Reminders.answer(app, alert.toString(), Reminders.SNOOZE, 10, () -> {});
        assertNull(shown());
        assertEquals("I will remind you again in 10 min", ShadowToast.getTextOfLatestToast());
        JSONObject again = kept().getJSONObject(0);
        assertTrue(again.getLong("at") >= before + 600_000);
        Reminders.rang(app, again.getInt("id"));
        assertEquals("Drink water", shown().extras.getString(Notification.EXTRA_TITLE));
    }

    @Test
    public void declineClearsItAndAnUnsavedCompletedStays() {
        Reminders.rang(app, 5);
        Reminders.answer(app, alert.toString(), Reminders.DECLINE, 0, () -> {});
        assertNull(shown());
        Reminders.answer(app, alert.toString(), Reminders.DONE, 0, () -> {});
        assertEquals(app.getString(R.string.sign_in), shown().extras.getCharSequence(Notification.EXTRA_TEXT).toString());
    }

    @Test
    public void theBoxAsksForHowLong() throws Exception {
        ReminderActivity box = Robolectric.buildActivity(ReminderActivity.class, new Intent().putExtra("alert", alert.toString())).setup().get();
        assertEquals("Drink water", ((TextView) box.findViewById(R.id.title)).getText().toString());
        picture(box, "answers");
        box.findViewById(R.id.snooze).performClick();
        assertEquals(View.GONE, box.findViewById(R.id.answers).getVisibility());
        picture(box, "times");
        ViewGroup row = (ViewGroup) ((ViewGroup) box.findViewById(R.id.choices)).getChildAt(0);
        assertEquals("5 min", ((Button) row.getChildAt(0)).getText().toString());
        row.getChildAt(0).performClick();
        assertTrue(box.isFinishing());
        assertEquals(2, kept().length());
    }

    /** What the box looks like, in build/reminder-*.png. */
    private static void picture(ReminderActivity box, String name) throws Exception {
        View view = box.getWindow().getDecorView();
        view.measure(View.MeasureSpec.makeMeasureSpec(720, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(1600, View.MeasureSpec.AT_MOST));
        view.layout(0, 0, view.getMeasuredWidth(), view.getMeasuredHeight());
        Bitmap image = Bitmap.createBitmap(view.getWidth(), view.getHeight(), Bitmap.Config.ARGB_8888);
        view.draw(new Canvas(image));
        try (FileOutputStream out = new FileOutputStream(new File("build/reminder-" + name + ".png"))) {
            image.compress(Bitmap.CompressFormat.PNG, 100, out);
        }
    }
}
