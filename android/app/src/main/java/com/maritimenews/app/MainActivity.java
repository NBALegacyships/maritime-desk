package com.maritimenews.app;

import android.Manifest;
import android.app.Activity;
import android.app.NotificationManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.util.Log;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends Activity {
    static final String TAG = "MaritimeApp";
    private static final int REQ_NOTIFY = 7;
    private final ExecutorService http = Executors.newFixedThreadPool(6);
    private WebView web;
    private String startTab = "news";
    private boolean selftest;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        readIntent(getIntent());
        web = new WebView(this);
        web.setBackgroundColor(0xFF0A2540);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);
        web.addJavascriptInterface(new Bridge(), "AndroidBridge");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if ("file".equals(u.getScheme())) return false;
                openExternal(u.toString());
                return true;
            }
        });
        setContentView(web);
        web.loadUrl("file:///android_asset/index.html");

        Store.ensureChannel(this);
        AlertJob.schedule(this);
    }

    @Override
    protected void onDestroy() {
        http.shutdownNow();
        super.onDestroy();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        readIntent(intent);
        js("window.showTab && showTab(" + JSONObject.quote(startTab) + ")");
    }

    @Override
    protected void onResume() {
        super.onResume();
        js("window.onResumeApp && onResumeApp()");
    }

    private void readIntent(Intent i) {
        if (i == null) return;
        String t = i.getStringExtra("tab");
        if (t != null) startTab = t;
        if (i.getBooleanExtra("selftest", false)) selftest = true;
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        web.evaluateJavascript("window.onBack ? onBack() : false", v -> {
            if (!"true".equals(v)) MainActivity.super.onBackPressed();
        });
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        super.onRequestPermissionsResult(code, perms, results);
        if (code == REQ_NOTIFY) js("window.onNotifyChanged && onNotifyChanged()");
    }

    private void js(String code) {
        if (web != null) runOnUiThread(() -> web.evaluateJavascript(code, null));
    }

    private void openExternal(String url) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
        } catch (ActivityNotFoundException ignored) { }
    }

    private String notifyState() {
        if (!Store.notify(this)) return "off";
        if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            return "ask";
        }
        if (!getSystemService(NotificationManager.class).areNotificationsEnabled()) return "blocked";
        return "on";
    }

    /** What web/platform.js can call as AndroidBridge.xxx(). */
    private final class Bridge {
        @JavascriptInterface
        public void http(String url, String cb, String headers) {
            http.execute(() -> {
                int status = 0;
                String body = "", finalUrl = url;
                try {
                    Net.Result r = Net.get(url, headers == null || headers.isEmpty() ? null : new JSONObject(headers));
                    status = r.status;
                    body = r.body;
                    finalUrl = r.url;
                } catch (Exception e) {
                    body = String.valueOf(e.getMessage());
                }
                js("__androidHttp(" + JSONObject.quote(cb) + "," + status + "," + JSONObject.quote(body)
                        + "," + JSONObject.quote(finalUrl) + ")");
            });
        }

        @JavascriptInterface
        public void open(String url) { openExternal(url); }

        @JavascriptInterface
        public void share(String title, String url) {
            Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain")
                    .putExtra(Intent.EXTRA_SUBJECT, title)
                    .putExtra(Intent.EXTRA_TEXT, title + "\n" + url);
            startActivity(Intent.createChooser(i, "Share story"));
        }

        @JavascriptInterface
        public String notifyState() { return MainActivity.this.notifyState(); }

        @JavascriptInterface
        public void setNotify(boolean on) {
            Store.prefs(MainActivity.this).edit().putBoolean("notify", on).apply();
            if (!on) { js("onNotifyChanged()"); return; }
            String st = MainActivity.this.notifyState();
            if ("ask".equals(st)) {
                runOnUiThread(() -> requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIFY));
            } else if ("blocked".equals(st)) {
                openNotifySettings();
            } else {
                js("onNotifyChanged()");
            }
        }

        @JavascriptInterface
        public void openNotifySettings() {
            startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName()));
        }

        /** The app shows these alert stories itself, so the background job skips them. */
        @JavascriptInterface
        public void markSeen(String idsJson) {
            try {
                JSONArray a = new JSONArray(idsJson);
                SharedPreferences p = Store.prefs(MainActivity.this);
                Set<String> seen = new HashSet<>(p.getStringSet("seen", new HashSet<>()));
                for (int i = 0; i < a.length(); i++) seen.add(a.getString(i));
                p.edit().putStringSet("seen", seen).putBoolean("primed", true).apply();
            } catch (Exception ignored) { }
        }

        /** Feed list and alert words for the background job. */
        @JavascriptInterface
        public void configure(String json) {
            Store.prefs(MainActivity.this).edit().putString("config", json).apply();
        }

        @JavascriptInterface
        public String version() {
            try {
                return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
            } catch (PackageManager.NameNotFoundException e) {
                return "";
            }
        }

        @JavascriptInterface
        public void log(String s) {
            for (int i = 0; i < s.length(); i += 3000) Log.i(TAG, s.substring(i, Math.min(s.length(), i + 3000)));
        }

        @JavascriptInterface
        public String startTab() { return startTab; }

        @JavascriptInterface
        public boolean isSelftest() { return selftest; }
    }
}
