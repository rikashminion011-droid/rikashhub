package com.rikashhub.app;

import android.content.Intent;
import android.os.Bundle;
import android.text.format.DateFormat;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.TextView;
import androidx.appcompat.app.AppCompatActivity;
import java.util.Date;
import org.json.JSONException;
import org.json.JSONObject;

/** An alarm's box, also over the lock screen: Stop, or a few minutes more. */
public class RingActivity extends AppCompatActivity {

    private static RingActivity shown;
    private String alert;
    private String itemId;

    /** Closes the box of this alarm, or any with null. */
    static void close(String itemId) {
        if (shown != null && (itemId == null || itemId.equals(shown.itemId))) shown.finish();
    }

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        setShowWhenLocked(true);
        setTurnScreenOn(true);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        setContentView(R.layout.ring);
        getWindow().setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        shown = this;
        findViewById(R.id.stop).setOnClickListener((view) -> answer(0));
        int[] buttons = {R.id.snooze_1, R.id.snooze_2};
        for (int i = 0; i < buttons.length; i++) {
            int minutes = Rings.SNOOZES[i];
            Button button = findViewById(buttons[i]);
            button.setText(getString(R.string.snooze_for, minutes));
            button.setOnClickListener((view) -> answer(minutes));
        }
        fill();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        fill();
    }

    @Override
    protected void onDestroy() {
        if (shown == this) shown = null;
        super.onDestroy();
    }

    private void fill() {
        alert = getIntent().getStringExtra("alert");
        try {
            JSONObject ring = new JSONObject(alert == null ? "" : alert);
            itemId = Rings.itemId(ring);
            ((TextView) findViewById(R.id.title)).setText(ring.optString("title"));
            ((TextView) findViewById(R.id.time)).setText(DateFormat.getTimeFormat(this).format(new Date(ring.optLong("at"))));
        } catch (JSONException e) {
            finish();
        }
    }

    private void answer(int snooze) {
        Rings.answer(getApplicationContext(), alert, snooze, () -> {});
        finish();
    }
}
