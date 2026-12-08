package com.maritimenews.app;

import android.app.Notification;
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
import android.net.Uri;
import android.util.Xml;

import org.json.JSONArray;
import org.json.JSONObject;
import org.xmlpull.v1.XmlPullParser;

import java.io.StringReader;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Runs every 30 minutes, also when the app is closed: reads the news feeds,
 * and posts a notification for each new alert story. The feed list and the
 * alert words come from the screens (news.js), so there is one list only.
 */
public class AlertJob extends JobService {
    private static final int JOB_ID = 3030;
    private static final long PERIOD = 30 * 60 * 1000L;
    private static final int MAX_NOTIFY = 5;
    private Thread worker;

    static void schedule(Context c) {
        JobScheduler js = c.getSystemService(JobScheduler.class);
        JobInfo pending = js.getPendingJob(JOB_ID);
        if (pending != null && pending.getIntervalMillis() == PERIOD) return;
        js.schedule(new JobInfo.Builder(JOB_ID, new ComponentName(c, AlertJob.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPeriodic(PERIOD, 10 * 60 * 1000L)
                .setPersisted(true)
                .build());
    }

    @Override
    public boolean onStartJob(JobParameters params) {
        worker = new Thread(() -> {
            try {
                check(getApplicationContext());
            } catch (Exception ignored) {
                // offline: try again next time
            }
            jobFinished(params, false);
        });
        worker.start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        if (worker != null) worker.interrupt();
        return true;
    }

    static final class Story {
        String id, title, link, source, reason;
    }

    static void check(Context c) throws Exception {
        SharedPreferences p = Store.prefs(c);
        String cfgText = p.getString("config", null);
        if (cfgText == null) return; // the app has not been opened yet
        JSONObject cfg = new JSONObject(cfgText);
        Pattern alert = Pattern.compile(cfg.getString("alert"), Pattern.CASE_INSENSITIVE);
        Pattern notAlert = Pattern.compile(cfg.getString("alertFalse"), Pattern.CASE_INSENSITIVE);
        JSONArray feeds = cfg.getJSONArray("feeds");

        ExecutorService pool = Executors.newFixedThreadPool(4);
        List<Future<List<Story>>> jobs = new ArrayList<>();
        for (int i = 0; i < feeds.length(); i++) {
            final JSONObject f = feeds.getJSONObject(i);
            jobs.add(pool.submit(() -> readFeed(f.getString("name"), f.getString("url"), alert, notAlert)));
        }
        pool.shutdown();
        pool.awaitTermination(3, TimeUnit.MINUTES);
        List<Story> found = new ArrayList<>();
        Set<String> titles = new HashSet<>();
        for (Future<List<Story>> j : jobs) {
            try {
                for (Story s : j.get()) if (titles.add(s.title.toLowerCase())) found.add(s);
            } catch (Exception ignored) { }
        }

        Set<String> seen = new HashSet<>(p.getStringSet("seen", new HashSet<>()));
        boolean primed = p.getBoolean("primed", false);
        List<Story> fresh = new ArrayList<>();
        for (Story s : found) if (!seen.contains(s.id)) fresh.add(s);
        if (primed && Store.notify(c)) {
            for (int i = 0; i < Math.min(MAX_NOTIFY, fresh.size()); i++) post(c, fresh.get(i));
            if (fresh.size() > MAX_NOTIFY) summary(c, fresh.size() - MAX_NOTIFY);
        }
        for (Story s : found) seen.add(s.id);
        if (seen.size() > 3000) seen.clear();
        p.edit().putStringSet("seen", seen).putBoolean("primed", true).apply();
    }

    /** Same id scheme as news.js so stories seen in the app are not notified again. */
    static String hash(String s) {
        int h = 5381, g = 52711;
        for (int i = 0; i < s.length(); i++) {
            int ch = s.charAt(i);
            h = (h * 33) ^ ch;
            g = (g * 33) ^ ch;
        }
        return Integer.toHexString(h) + Integer.toHexString(g);
    }

    private static final Pattern GN_SUFFIX = Pattern.compile("\\s+-\\s+[^-]{2,60}$");

    static List<Story> readFeed(String name, String url, Pattern alert, Pattern notAlert) throws Exception {
        List<Story> out = new ArrayList<>();
        Net.Result r = Net.get(url, null);
        if (r.status >= 400) return out;
        XmlPullParser x = Xml.newPullParser();
        x.setFeature(XmlPullParser.FEATURE_PROCESS_NAMESPACES, false);
        x.setInput(new StringReader(r.body));
        String title = null, link = null, source = null, tag = null;
        boolean inItem = false;
        int ev = x.getEventType();
        while (ev != XmlPullParser.END_DOCUMENT) {
            if (ev == XmlPullParser.START_TAG) {
                tag = x.getName();
                if ("item".equals(tag) || "entry".equals(tag)) {
                    inItem = true; title = link = source = null;
                } else if (inItem && "link".equals(tag) && x.getAttributeValue(null, "href") != null && link == null) {
                    link = x.getAttributeValue(null, "href");
                }
            } else if (ev == XmlPullParser.TEXT && inItem && tag != null) {
                String t = x.getText();
                if ("title".equals(tag)) title = (title == null ? "" : title) + t;
                else if ("link".equals(tag) && t.trim().length() > 0) link = t.trim();
                else if ("source".equals(tag)) source = t.trim();
            } else if (ev == XmlPullParser.END_TAG) {
                String n = x.getName();
                if (("item".equals(n) || "entry".equals(n)) && title != null && link != null) {
                    inItem = false;
                    String clean = title.replaceAll("<[^>]+>", "").replaceAll("\\s+", " ").trim();
                    if (name.startsWith("Google News")) clean = GN_SUFFIX.matcher(clean).replaceAll("");
                    Matcher m = alert.matcher(clean);
                    if (!notAlert.matcher(clean).find() && m.find()) {
                        Story s = new Story();
                        s.id = hash(link);
                        s.title = clean;
                        s.link = link;
                        s.source = source != null && name.startsWith("Google News") ? source : name;
                        s.reason = m.group().toLowerCase();
                        out.add(s);
                    }
                }
                tag = null;
            }
            ev = x.next();
        }
        return out;
    }

    private static void post(Context c, Story s) {
        Store.ensureChannel(c);
        PendingIntent pi = PendingIntent.getActivity(c, s.link.hashCode(),
                new Intent(Intent.ACTION_VIEW, Uri.parse(s.link)),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification n = new Notification.Builder(c, Store.CHANNEL)
                .setSmallIcon(R.drawable.ic_stat)
                .setColor(0xFFFF5C8A)
                .setContentTitle(s.title)
                .setContentText(s.source + " · " + s.reason)
                .setStyle(new Notification.BigTextStyle().bigText(s.title))
                .setSubText(s.source)
                .setContentIntent(pi)
                .setAutoCancel(true)
                .setGroup("alerts")
                .build();
        try {
            c.getSystemService(NotificationManager.class).notify(s.id.hashCode(), n);
        } catch (SecurityException ignored) { }
    }

    private static void summary(Context c, int more) {
        PendingIntent pi = PendingIntent.getActivity(c, 1,
                new Intent(c, MainActivity.class).putExtra("tab", "alerts").addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification n = new Notification.Builder(c, Store.CHANNEL)
                .setSmallIcon(R.drawable.ic_stat)
                .setColor(0xFFFF5C8A)
                .setContentTitle(more + " more maritime alerts")
                .setContentText("Open the app to see them all")
                .setContentIntent(pi)
                .setAutoCancel(true)
                .setGroup("alerts")
                .build();
        try {
            c.getSystemService(NotificationManager.class).notify(1, n);
        } catch (SecurityException ignored) { }
    }
}
