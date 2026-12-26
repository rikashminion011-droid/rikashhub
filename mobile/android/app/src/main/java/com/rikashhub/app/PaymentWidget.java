package com.rikashhub.app;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;

public class PaymentWidget extends AppWidgetProvider {

    /** When it is added, when the phone starts, and every few hours. */
    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        Context app = context.getApplicationContext();
        Widgets.draw(app, Widgets.PAYMENT);
        PendingResult result = goAsync();
        Widgets.refresh(app, Widgets.PAYMENT, result::finish);
    }
}
