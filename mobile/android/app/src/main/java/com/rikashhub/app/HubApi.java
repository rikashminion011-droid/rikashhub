package com.rikashhub.app;

import android.os.Handler;
import android.os.Looper;
import android.webkit.CookieManager;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONException;
import org.json.JSONObject;

/** Asks the website something for a widget or a notification, with the sign-in the app already has. Nothing else is stored or sent. */
final class HubApi {

    static final String SITE = "https://" + HubPlugin.SITE_HOST;

    static final String OLD_SITE = "Not done: the My Hub website needs its update first.";

    enum Failure {
        SIGNED_OUT,
        /** No answer came, so it is not known whether anything was saved: ask again with the same requestId. */
        NO_ANSWER,
        /** The website said no, and why. */
        REFUSED
    }

    interface Answer {
        void ok(JSONObject answer);

        void failed(Failure why, String message);
    }

    private static final ExecutorService WORK = Executors.newSingleThreadExecutor();
    private static final Handler MAIN = new Handler(Looper.getMainLooper());

    private HubApi() {}

    /** Call on the main thread; the answer comes back on it. */
    static void ask(JSONObject question, Answer then) {
        String cookies = CookieManager.getInstance().getCookie(SITE);
        if (cookies == null || cookies.isEmpty()) {
            then.failed(Failure.SIGNED_OUT, null);
            return;
        }
        byte[] body = question.toString().getBytes(StandardCharsets.UTF_8);
        WORK.execute(() -> {
            Runnable result;
            try {
                result = send(body, cookies, then);
            } catch (IOException | JSONException e) {
                result = () -> then.failed(Failure.NO_ANSWER, null);
            }
            MAIN.post(result);
        });
    }

    private static Runnable send(byte[] body, String cookies, Answer then) throws IOException, JSONException {
        HttpURLConnection http = (HttpURLConnection) new URL(SITE + "/api/app").openConnection();
        try {
            http.setConnectTimeout(10_000);
            http.setReadTimeout(25_000);
            // The sign-in must never follow a redirect to somewhere else.
            http.setInstanceFollowRedirects(false);
            http.setRequestMethod("POST");
            http.setRequestProperty("Content-Type", "application/json");
            http.setRequestProperty("X-My-Hub-App", "1");
            http.setRequestProperty("Cookie", cookies);
            http.setDoOutput(true);
            http.setFixedLengthStreamingMode(body.length);
            try (OutputStream out = http.getOutputStream()) {
                out.write(body);
            }
            int status = http.getResponseCode();
            keepCookies(http.getHeaderFields());
            if (status == HttpURLConnection.HTTP_UNAUTHORIZED) return () -> then.failed(Failure.SIGNED_OUT, null);
            // A website from before the widgets sends every such question to its sign-in page or finds nothing there.
            if ((status >= 300 && status < 400) || status == HttpURLConnection.HTTP_NOT_FOUND) return () -> then.failed(Failure.REFUSED, OLD_SITE);
            JSONObject answer = new JSONObject(read(status < 400 ? http.getInputStream() : http.getErrorStream()));
            if (answer.optBoolean("ok")) return () -> then.ok(answer);
            String message = answer.optString("error", "");
            // A server that broke half-way may have saved it.
            Failure why = status >= 500 ? Failure.NO_ANSWER : Failure.REFUSED;
            return () -> then.failed(why, message);
        } finally {
            http.disconnect();
        }
    }

    /** The website renews the sign-in now and then; the app's pages must get the new one too. */
    private static void keepCookies(Map<String, List<String>> headers) {
        CookieManager jar = CookieManager.getInstance();
        boolean any = false;
        for (Map.Entry<String, List<String>> header : headers.entrySet()) {
            if (!"set-cookie".equalsIgnoreCase(header.getKey())) continue;
            for (String cookie : header.getValue()) jar.setCookie(SITE, cookie);
            any = true;
        }
        if (any) jar.flush();
    }

    private static String read(InputStream in) throws IOException {
        if (in == null) return "";
        try (in) {
            ByteArrayOutputStream text = new ByteArrayOutputStream();
            byte[] part = new byte[8192];
            for (int n; (n = in.read(part)) != -1; ) text.write(part, 0, n);
            return text.toString(StandardCharsets.UTF_8.name());
        }
    }
}
