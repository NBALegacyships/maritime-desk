package com.maritimedesk.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Background check (every ~30 min, when online) of alerts.xml; posts a notification per new alert. */
public class AlertJob extends JobService {

    static final int JOB_ID = 1001;
    static final String CHANNEL = "alerts";
    private static final Pattern ITEM = Pattern.compile(
            "<item>.*?<title>(.*?)</title>.*?<guid[^>]*>(.*?)</guid>.*?<description>(.*?)</description>.*?</item>",
            Pattern.DOTALL);

    static void schedule(Context c) {
        JobScheduler js = (JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (js == null) return;
        JobInfo info = new JobInfo.Builder(JOB_ID, new ComponentName(c, AlertJob.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPeriodic(30L * 60L * 1000L)
                .setPersisted(true)
                .build();
        js.schedule(info);
    }

    static void cancel(Context c) {
        JobScheduler js = (JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (js != null) js.cancel(JOB_ID);
    }

    @Override
    public boolean onStartJob(final JobParameters params) {
        final Context ctx = getApplicationContext();
        new Thread(() -> {
            try {
                check(ctx);
            } catch (Exception ignored) {
                // offline or site not ready: try again next period
            }
            jobFinished(params, false);
        }).start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        return true;
    }

    /** Returns the number of new alerts. The very first check only records existing alerts. */
    static int check(Context c) throws Exception {
        SharedPreferences p = MainActivity.prefs(c);
        String base = p.getString("base", "");
        if (base.isEmpty()) return 0;

        String xml = get(base + "alerts.xml?t=" + System.currentTimeMillis());
        if (!xml.contains("<rss")) return 0;

        String seen = p.getString("seen", null);
        StringBuilder all = new StringBuilder("|");
        List<String[]> fresh = new ArrayList<>();
        Matcher m = ITEM.matcher(xml);
        while (m.find()) {
            String guid = m.group(2).trim();
            all.append(guid).append('|');
            if (seen != null && !seen.contains("|" + guid + "|")) {
                fresh.add(new String[]{unescape(m.group(1)), unescape(m.group(3))});
            }
        }
        p.edit().putString("seen", all.toString()).apply();

        int shown = Math.min(3, fresh.size());   // feed is newest-first
        for (int i = 0; i < shown; i++) {
            notifyAlert(c, (int) (System.currentTimeMillis() % 100000) + i, fresh.get(i)[0], fresh.get(i)[1]);
        }
        return fresh.size();
    }

    static String get(String url) throws Exception {
        HttpURLConnection con = (HttpURLConnection) new URL(url).openConnection();
        con.setConnectTimeout(15000);
        con.setReadTimeout(20000);
        con.setRequestProperty("Cache-Control", "no-cache");
        try (InputStream in = con.getInputStream()) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            return out.toString("UTF-8");
        } finally {
            con.disconnect();
        }
    }

    static String unescape(String s) {
        return s.replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"")
                .replace("&apos;", "'").replace("&#39;", "'").replace("&amp;", "&");
    }

    static void notifyAlert(Context c, int id, String title, String text) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        nm.createNotificationChannel(new NotificationChannel(
                CHANNEL, "Market alerts", NotificationManager.IMPORTANCE_DEFAULT));

        Intent open = new Intent(c, MainActivity.class)
                .putExtra("page", "markets.html")
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(c, 0, open,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);

        Notification n = new Notification.Builder(c, CHANNEL)
                .setSmallIcon(R.drawable.ic_stat)
                .setContentTitle(title)
                .setContentText(text)
                .setStyle(new Notification.BigTextStyle().bigText(text))
                .setContentIntent(pi)
                .setAutoCancel(true)
                .build();
        nm.notify(id, n);
    }
}
