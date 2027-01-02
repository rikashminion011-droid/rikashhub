package com.rikashhub.app;

import android.app.KeyguardManager;
import android.content.Intent;
import android.os.Bundle;
import android.text.format.DateFormat;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.appcompat.app.AppCompatActivity;
import java.util.Date;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** A reminder's box: Completed, Decline or Snooze, and Snooze then asks for how long. It also shows over the lock screen. */
public class ReminderActivity extends AppCompatActivity {

    private String alert;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        setShowWhenLocked(true);
        setTurnScreenOn(true);
        setContentView(R.layout.reminder);
        getWindow().setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        findViewById(R.id.completed).setOnClickListener((view) -> answer(Reminders.DONE, 0));
        findViewById(R.id.decline).setOnClickListener((view) -> answer(Reminders.DECLINE, 0));
        findViewById(R.id.snooze).setOnClickListener((view) -> choose(true));
        findViewById(R.id.back).setOnClickListener((view) -> choose(false));
        fill();
    }

    /** The next reminder rang while this box was open; the first one keeps its notification. */
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        fill();
    }

    private void fill() {
        alert = getIntent().getStringExtra("alert");
        JSONObject reminder;
        try {
            reminder = new JSONObject(alert == null ? "" : alert);
        } catch (JSONException e) {
            finish();
            return;
        }
        ((TextView) findViewById(R.id.title)).setText(reminder.optString("title"));
        ((Button) findViewById(R.id.completed)).setText(Reminders.doneText(this, reminder));
        String time = DateFormat.getTimeFormat(this).format(new Date(reminder.optLong("at")));
        // Over a locked screen anyone can read it, so the description waits for the phone to be unlocked.
        boolean locked = getSystemService(KeyguardManager.class).isDeviceLocked();
        String body = reminder.optString("body");
        ((TextView) findViewById(R.id.body)).setText(locked || body.isEmpty() ? time : time + " · " + body);
        fillChoices();
        choose(getIntent().getBooleanExtra("snooze", false));
    }

    private void fillChoices() {
        LinearLayout rows = findViewById(R.id.choices);
        rows.removeAllViews();
        JSONArray minutes = Reminders.snoozeMinutes(this);
        LinearLayout row = null;
        for (int i = 0; i < minutes.length(); i++) {
            if (i % 2 == 0) {
                row = new LinearLayout(this);
                rows.addView(row, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
            }
            int choice = minutes.optInt(i);
            Button button = (Button) getLayoutInflater().inflate(R.layout.reminder_choice, row, false);
            button.setText(Reminders.snoozeLabel(this, choice));
            button.setOnClickListener((view) -> answer(Reminders.SNOOZE, choice));
            row.addView(button);
        }
        // An odd last one keeps its half of the row.
        if (minutes.length() % 2 == 1) {
            View space = getLayoutInflater().inflate(R.layout.reminder_choice, row, false);
            space.setVisibility(View.INVISIBLE);
            row.addView(space);
        }
    }

    private void choose(boolean time) {
        findViewById(R.id.answers).setVisibility(time ? View.GONE : View.VISIBLE);
        findViewById(R.id.times).setVisibility(time ? View.VISIBLE : View.GONE);
    }

    private void answer(String answer, int minutes) {
        Reminders.answer(getApplicationContext(), alert, answer, minutes, () -> {});
        finish();
    }
}
