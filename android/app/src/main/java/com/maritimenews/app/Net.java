package com.maritimenews.app;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.GZIPInputStream;

import org.json.JSONObject;

/** Plain HTTP GET used by the screens (through the bridge) and the background job. */
final class Net {
    static final String UA = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 "
            + "(KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36";
    private static final int MAX_BYTES = 6 * 1024 * 1024;

    static final class Result {
        int status;
        String body = "";
        String url = "";
    }

    private Net() {}

    static Result get(String address, JSONObject headers) throws IOException {
        String current = address;
        for (int hop = 0; hop < 6; hop++) {
            URL url = new URL(current);
            String scheme = url.getProtocol();
            if (!"https".equals(scheme) && !"http".equals(scheme)) throw new IOException("bad scheme");
            HttpURLConnection con = (HttpURLConnection) url.openConnection();
            con.setInstanceFollowRedirects(false);
            con.setConnectTimeout(15000);
            con.setReadTimeout(25000);
            con.setRequestProperty("User-Agent", UA);
            con.setRequestProperty("Accept", "text/html,application/xhtml+xml,application/xml,application/rss+xml,application/json;q=0.9,*/*;q=0.8");
            con.setRequestProperty("Accept-Encoding", "gzip");
            if (headers != null) {
                Iterator<String> it = headers.keys();
                while (it.hasNext()) {
                    String k = it.next();
                    con.setRequestProperty(k, headers.optString(k));
                }
            }
            try {
                int code = con.getResponseCode();
                if (code >= 300 && code < 400 && con.getHeaderField("Location") != null) {
                    current = new URL(url, con.getHeaderField("Location")).toString();
                    continue;
                }
                Result r = new Result();
                r.status = code;
                r.url = current;
                InputStream in = code >= 400 ? con.getErrorStream() : con.getInputStream();
                if (in != null) {
                    if ("gzip".equalsIgnoreCase(con.getContentEncoding())) in = new GZIPInputStream(in);
                    r.body = decode(read(in), con.getContentType());
                }
                return r;
            } finally {
                con.disconnect();
            }
        }
        throw new IOException("too many redirects");
    }

    private static byte[] read(InputStream in) throws IOException {
        try (InputStream s = in) {
            ByteArrayOutputStream buf = new ByteArrayOutputStream();
            byte[] b = new byte[16384];
            int n;
            while ((n = s.read(b)) > 0) {
                buf.write(b, 0, n);
                if (buf.size() > MAX_BYTES) break;
            }
            return buf.toByteArray();
        }
    }

    private static final Pattern CHARSET = Pattern.compile("charset=\"?([\\w.:-]+)", Pattern.CASE_INSENSITIVE);

    private static String decode(byte[] bytes, String contentType) {
        Charset cs = StandardCharsets.UTF_8;
        if (contentType != null) {
            Matcher m = CHARSET.matcher(contentType);
            if (m.find()) {
                try { cs = Charset.forName(m.group(1)); } catch (Exception ignored) { }
            }
        }
        return new String(bytes, cs);
    }
}
