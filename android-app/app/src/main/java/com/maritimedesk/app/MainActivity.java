package com.maritimedesk.app;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.text.InputType;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

/**
 * Maritime Desk for Android.
 * Shows the GitHub Pages site produced by the maritime-news-aggregator repo
 * (news + markets) and, in the background, notifies you of new market alerts.
 */
public class MainActivity extends Activity {

    static final String PREFS = "maritime";
    static final int NAVY = Color.rgb(11, 46, 79);

    private WebView web;
    private ProgressBar progress;
    private Button newsBtn, marketsBtn;
    private String page = "index.html";

    // ------------------------------------------------------------------ settings helpers
    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static String baseUrl(Context c) {
        return prefs(c).getString("base", "");
    }

    /** Accepts a GitHub username, a github.io address, or any full URL of the site. */
    static String normalise(String input) {
        String s = input.trim();
        if (s.isEmpty()) return "";
        if (!s.contains("/") && !s.contains(".")) {
            s = "https://" + s.toLowerCase() + ".github.io/maritime-desk/";
        }
        if (!s.startsWith("http://") && !s.startsWith("https://")) s = "https://" + s;
        if (s.endsWith(".html") || s.endsWith(".xml") || s.endsWith(".json")) {
            s = s.substring(0, s.lastIndexOf('/') + 1);
        }
        if (!s.endsWith("/")) s = s + "/";
        return s;
    }

    private int dp(int v) {
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v,
                getResources().getDisplayMetrics()));
    }

    // ------------------------------------------------------------------ UI
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setStatusBarColor(NAVY);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);

        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setBackgroundColor(NAVY);
        bar.setPadding(dp(12), dp(4), dp(4), dp(4));

        TextView title = new TextView(this);
        title.setText("⚓ Maritime Desk");
        title.setTextColor(Color.WHITE);
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        bar.addView(title, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f));

        newsBtn = barButton("News", v -> show("index.html"));
        marketsBtn = barButton("Markets", v -> show("markets.html"));
        bar.addView(newsBtn);
        bar.addView(marketsBtn);
        bar.addView(barButton("↻", v -> show(page)));
        bar.addView(barButton("⚙", v -> openSettings(false)));
        root.addView(bar);

        progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progress.setMax(100);
        root.addView(progress, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, dp(4)));

        web = new WebView(this);
        WebSettings ws = web.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setLoadWithOverviewMode(true);
        ws.setUseWideViewPort(true);
        ws.setCacheMode(WebSettings.LOAD_DEFAULT);
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                progress.setProgress(newProgress);
                progress.setVisibility(newProgress >= 100 ? View.GONE : View.VISIBLE);
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return handleLink(request.getUrl());
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    view.loadDataWithBaseURL(null, errorPage(String.valueOf(error.getDescription())),
                            "text/html", "utf-8", null);
                }
            }
        });
        root.addView(web, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f));

        setContentView(root);

        askNotificationPermission();
        if (baseUrl(this).isEmpty()) {
            openSettings(true);
        } else {
            String start = getIntent().getStringExtra("page");
            show(start != null ? start : "index.html");
            if (prefs(this).getBoolean("alerts", true)) AlertJob.schedule(this);
        }
    }

    private Button barButton(String text, View.OnClickListener l) {
        Button b = new Button(this);
        b.setText(text);
        b.setAllCaps(false);
        b.setTextColor(Color.WHITE);
        b.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        b.setBackgroundColor(Color.TRANSPARENT);
        b.setMinWidth(0);
        b.setMinimumWidth(0);
        b.setPadding(dp(10), 0, dp(10), 0);
        b.setOnClickListener(l);
        return b;
    }

    private void show(String p) {
        page = p;
        String base = baseUrl(this);
        if (base.isEmpty()) return;
        newsBtn.setTypeface(null, p.startsWith("index") ? Typeface.BOLD : Typeface.NORMAL);
        marketsBtn.setTypeface(null, p.startsWith("markets") ? Typeface.BOLD : Typeface.NORMAL);
        web.loadUrl(base + p + "?t=" + System.currentTimeMillis());
    }

    /** Pages of our own site stay in the app; RSS links are copied; articles open in the browser. */
    private boolean handleLink(Uri uri) {
        String url = uri.toString();
        String base = baseUrl(this);
        if (url.endsWith(".xml") || url.contains(".xml?")) {
            ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
            cm.setPrimaryClip(ClipData.newPlainText("RSS feed", url.split("\\?")[0]));
            Toast.makeText(this, "RSS link copied – paste it into your RSS app", Toast.LENGTH_LONG).show();
            return true;
        }
        if (!base.isEmpty() && url.startsWith(base)) {
            String rest = url.substring(base.length());
            page = rest.isEmpty() ? "index.html" : rest.split("\\?")[0];
            return false;
        }
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (Exception e) {
            Toast.makeText(this, "No app can open this link", Toast.LENGTH_SHORT).show();
        }
        return true;
    }

    private String errorPage(String why) {
        String base = baseUrl(this);
        return "<html><body style='font-family:sans-serif;padding:24px;color:#345'>"
                + "<h2>Can't load Maritime Desk</h2>"
                + "<p>Address: <b>" + base + "</b></p>"
                + "<p>Reason: " + why + "</p>"
                + "<ul><li>Check your internet connection and tap ↻.</li>"
                + "<li>Make sure GitHub Pages is on (repo Settings → Pages, branch <i>main</i>, folder <i>/docs</i>) "
                + "and the 'Update maritime news' action has run successfully at least once.</li>"
                + "<li>Check the username/address in ⚙ settings.</li></ul></body></html>";
    }

    // ------------------------------------------------------------------ settings dialog
    private void openSettings(boolean firstRun) {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(dp(20), dp(8), dp(20), 0);

        TextView help = new TextView(this);
        help.setText("Enter your GitHub username (or the full address of your Maritime News page).");
        box.addView(help);

        EditText input = new EditText(this);
        input.setSingleLine(true);
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        input.setHint("e.g. captainjohn");
        input.setText(baseUrl(this));
        box.addView(input);

        CheckBox alerts = new CheckBox(this);
        alerts.setText("Notify me of market alerts (BDI, bunkers, commodities)");
        alerts.setChecked(prefs(this).getBoolean("alerts", true));
        box.addView(alerts);

        AlertDialog.Builder b = new AlertDialog.Builder(this)
                .setTitle(firstRun ? "Welcome to Maritime Desk" : "Settings")
                .setView(box)
                .setCancelable(!firstRun)
                .setPositiveButton("Save", (d, w) -> {
                    String base = normalise(input.getText().toString());
                    if (base.isEmpty()) {
                        Toast.makeText(this, "Please enter your GitHub username", Toast.LENGTH_LONG).show();
                        openSettings(firstRun);
                        return;
                    }
                    boolean changed = !base.equals(baseUrl(this));
                    SharedPreferences.Editor e = prefs(this).edit()
                            .putString("base", base)
                            .putBoolean("alerts", alerts.isChecked());
                    if (changed) e.remove("seen");   // new site: start alert history fresh
                    e.apply();
                    if (alerts.isChecked()) AlertJob.schedule(this);
                    else AlertJob.cancel(this);
                    show("index.html");
                });
        if (!firstRun) b.setNegativeButton("Cancel", null);
        b.show();
    }

    private void askNotificationPermission() {
        if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 1);
        }
    }

    // ------------------------------------------------------------------ navigation
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        String p = intent.getStringExtra("page");
        if (p != null) show(p);
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }
}
