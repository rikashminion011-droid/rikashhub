package com.rikashhub.app;

import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.Window;
import android.webkit.CookieManager;
import android.webkit.URLUtil;
import android.webkit.WebView;
import android.widget.Toast;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import com.getcapacitor.JSArray;
import com.getcapacitor.Logger;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Set;

/** What a phone app does that a web page cannot: saving files to Downloads and matching the phone's bars to the page. */
@CapacitorPlugin(name = "Hub")
public class HubPlugin extends Plugin {

    static final String SITE_HOST = "rikashhub.vercel.app";

    static boolean isOurSite(Uri uri) {
        return uri != null && "https".equals(uri.getScheme()) && SITE_HOST.equals(uri.getHost());
    }

    /** Joins a page to the phone: Back closes its pop-ups, and links to a second tab ask first. */
    static void addScript(WebView view) {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) return;
        try (InputStream in = view.getContext().getAssets().open("public/hub.js")) {
            ByteArrayOutputStream script = new ByteArrayOutputStream();
            byte[] part = new byte[8192];
            for (int n; (n = in.read(part)) != -1; ) script.write(part, 0, n);
            WebViewCompat.addDocumentStartJavaScript(view, script.toString(StandardCharsets.UTF_8.name()), Set.of("https://" + SITE_HOST));
        } catch (IOException e) {
            Logger.error("Could not add the app's script", e);
        }
    }

    @Override
    public void load() {
        addScript(bridge.getWebView());
        bridge.getWebView().setDownloadListener((url, userAgent, disposition, mime, length) -> download(url, userAgent, disposition, mime));
    }

    /** Excel and PDF exports: the phone's own downloader fetches them, with a progress notification. */
    private void download(String url, String userAgent, String disposition, String mime) {
        Uri uri = Uri.parse(url);
        // Saved by hub.js, which can read them.
        if ("blob".equals(uri.getScheme())) return;
        if (!isOurSite(uri)) {
            try {
                getActivity().startActivity(new Intent(Intent.ACTION_VIEW, uri));
            } catch (ActivityNotFoundException e) {
                toast(getContext().getString(R.string.save_failed));
            }
            return;
        }
        String name = URLUtil.guessFileName(url, disposition, mime);
        DownloadManager.Request request = new DownloadManager.Request(uri);
        // The sign-in goes only to our own site.
        String cookies = CookieManager.getInstance().getCookie(url);
        if (cookies != null) request.addRequestHeader("Cookie", cookies);
        request.addRequestHeader("User-Agent", userAgent);
        request.setMimeType(mime);
        request.setTitle(name);
        request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
        request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name);
        ((DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE)).enqueue(request);
        toast(getContext().getString(R.string.downloading, name));
    }

    /** Saves a file the page made itself (an Assistant report, a CSV) to Downloads. */
    @PluginMethod
    public void saveFile(PluginCall call) {
        String name = call.getString("name", "My Hub file");
        String data = call.getString("data");
        if (data == null) {
            call.reject("No file was given.");
            return;
        }
        ContentResolver files = getContext().getContentResolver();
        ContentValues details = new ContentValues();
        details.put(MediaStore.Downloads.DISPLAY_NAME, name);
        details.put(MediaStore.Downloads.MIME_TYPE, call.getString("mime", "application/octet-stream"));
        details.put(MediaStore.Downloads.IS_PENDING, 1);
        Uri file = null;
        try {
            byte[] bytes = Base64.decode(data, Base64.DEFAULT);
            file = files.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, details);
            if (file == null) throw new IOException("Downloads is not available");
            try (OutputStream out = files.openOutputStream(file)) {
                if (out == null) throw new IOException("Downloads could not be opened");
                out.write(bytes);
            }
            details.clear();
            details.put(MediaStore.Downloads.IS_PENDING, 0);
            files.update(file, details, null, null);
            toast(getContext().getString(R.string.saved_to_downloads, name));
            call.resolve();
        } catch (IOException | IllegalArgumentException | IllegalStateException e) {
            if (file != null) files.delete(file, null, null);
            toast(getContext().getString(R.string.save_failed));
            call.reject("The file could not be saved.", e);
        }
    }

    /** Paints the areas behind the status and navigation bars in the page's own colour. */
    @PluginMethod
    public void setBars(PluginCall call) {
        int red = call.getInt("red", 255);
        int green = call.getInt("green", 255);
        int blue = call.getInt("blue", 255);
        int color = Color.rgb(red, green, blue);
        boolean light = Color.luminance(color) > 0.4;
        getActivity().runOnUiThread(() -> {
            Window window = getActivity().getWindow();
            window.getDecorView().setBackgroundColor(color);
            WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(window, window.getDecorView());
            bars.setAppearanceLightStatusBars(light);
            bars.setAppearanceLightNavigationBars(light);
            call.resolve();
        });
    }

    /** The coming challenge notifications; also the moment to fill widgets that have nothing to show yet. */
    @PluginMethod
    public void setChallengeAlerts(PluginCall call) {
        JSArray alerts = call.getArray("alerts");
        if (alerts == null) {
            call.reject("No alerts were given.");
            return;
        }
        Context app = getContext().getApplicationContext();
        getActivity().runOnUiThread(() -> {
            Challenges.set(app, alerts, call.getString("sound", "DEFAULT"));
            Widgets.fillIfEmpty(app);
            call.resolve();
        });
    }

    /** The coming reminders and their snooze choices. */
    @PluginMethod
    public void setReminderAlerts(PluginCall call) {
        JSArray alerts = call.getArray("alerts");
        if (alerts == null) {
            call.reject("No alerts were given.");
            return;
        }
        Context app = getContext().getApplicationContext();
        getActivity().runOnUiThread(() -> {
            Reminders.set(app, alerts, call.getArray("snoozeMinutes"));
            call.resolve();
        });
    }

    /** Answered on the page, so its notification goes too. */
    @PluginMethod
    public void reminderAnswered(PluginCall call) {
        String id = call.getString("reminderId");
        if (id != null) Reminders.hide(getContext(), id);
        call.resolve();
    }

    @PluginMethod
    public void signedOut(PluginCall call) {
        Context app = getContext().getApplicationContext();
        getActivity().runOnUiThread(() -> {
            Challenges.clear(app);
            Reminders.clear(app);
            Widgets.signedOut(app);
            call.resolve();
        });
    }

    private void toast(String text) {
        getActivity().runOnUiThread(() -> Toast.makeText(getContext(), text, Toast.LENGTH_LONG).show());
    }
}
