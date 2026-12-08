package com.maritimenews.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Keeps the 30-minute alert check running after a restart or an app update. */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        AlertJob.schedule(context);
    }
}
