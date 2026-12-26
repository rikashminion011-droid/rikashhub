package com.rikashhub.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.os.Build;

final class Alarms {

    private Alarms() {}

    /** At the exact moment where the phone allows it, otherwise as near to it as the phone chooses. */
    static void set(Context context, int type, long at, PendingIntent then) {
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarms.canScheduleExactAlarms()) alarms.setExactAndAllowWhileIdle(type, at, then);
        else alarms.setAndAllowWhileIdle(type, at, then);
    }
}
