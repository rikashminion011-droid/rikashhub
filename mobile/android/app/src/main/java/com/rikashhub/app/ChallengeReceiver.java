package com.rikashhub.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** A challenge's alarm, its Done button, and the phone having restarted. */
public class ChallengeReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        Context app = context.getApplicationContext();
        String action = intent.getAction();
        if (Challenges.RING.equals(action)) {
            Challenges.rang(app, intent.getIntExtra("id", 0));
        } else if (Challenges.DONE.equals(action)) {
            PendingResult result = goAsync();
            Challenges.done(app, intent.getStringExtra("alert"), result::finish);
        } else if (Intent.ACTION_BOOT_COMPLETED.equals(action) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) {
            Challenges.restore(app);
        }
    }
}
