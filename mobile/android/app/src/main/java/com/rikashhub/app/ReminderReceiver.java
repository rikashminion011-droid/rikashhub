package com.rikashhub.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** A reminder's alarm, the Completed and Decline buttons of its notification, and the phone having restarted. */
public class ReminderReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        Context app = context.getApplicationContext();
        String action = intent.getAction();
        if (Reminders.RING.equals(action)) {
            Reminders.rang(app, intent.getIntExtra("id", 0));
        } else if (Reminders.ANSWER.equals(action)) {
            PendingResult result = goAsync();
            Reminders.answer(app, intent.getStringExtra("alert"), intent.getStringExtra("answer"), 0, result::finish);
        } else if (Rings.RING.equals(action)) {
            Rings.rang(app, intent.getIntExtra("id", 0));
        } else if (Rings.STOP.equals(action) || Rings.SNOOZE.equals(action)) {
            PendingResult result = goAsync();
            Rings.answer(app, intent.getStringExtra("alert"), intent.getIntExtra("minutes", 0), result::finish);
        } else if (Intent.ACTION_BOOT_COMPLETED.equals(action) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) {
            Reminders.restore(app);
            Rings.restore(app);
        }
    }
}
