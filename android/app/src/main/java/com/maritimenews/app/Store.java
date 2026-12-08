package com.maritimenews.app;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.content.SharedPreferences;

/** Small settings store shared by the screen bridge and the background job. */
final class Store {
    static final String CHANNEL = "alerts";

    private Store() {}

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("mnm", Context.MODE_PRIVATE);
    }

    static boolean notify(Context c) {
        return prefs(c).getBoolean("notify", true);
    }

    static void ensureChannel(Context c) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm.getNotificationChannel(CHANNEL) != null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Maritime alerts",
                NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription("Piracy, attacks, casualties, detentions, weather and port disruption");
        nm.createNotificationChannel(ch);
    }
}
