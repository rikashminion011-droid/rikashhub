package com.rikashhub.app;

import android.app.DownloadManager;
import android.appwidget.AppWidgetManager;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.Environment;
import android.provider.MediaStore;
import android.speech.RecognizerIntent;
import android.speech.tts.Voice;
import android.util.Base64;
import android.view.Window;
import android.webkit.CookieManager;
import android.webkit.URLUtil;
import android.webkit.WebView;
import android.widget.Toast;
import androidx.activity.result.ActivityResult;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Logger;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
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

    private Speaker speaker;

    @Override
    public void load() {
        speaker = new Speaker(getContext().getApplicationContext());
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

    /** From version 2.1: a game without the phone's bars, turned sideways when it is a wide one. */
    @PluginMethod
    public void fullScreen(PluginCall call) {
        boolean on = call.getBoolean("on", false);
        boolean wide = call.getBoolean("wide", false);
        getActivity().runOnUiThread(() -> {
            Window window = getActivity().getWindow();
            WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(window, window.getDecorView());
            bars.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            if (on) bars.hide(WindowInsetsCompat.Type.systemBars());
            else bars.show(WindowInsetsCompat.Type.systemBars());
            getActivity().setRequestedOrientation(on && wide ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE : ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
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

    /** From version 1.8: the coming reminders, and the alarms and naps, each with its own sound. */
    @PluginMethod
    public void setAlerts(PluginCall call) {
        JSArray alerts = call.getArray("alerts");
        JSArray rings = call.getArray("rings");
        if (alerts == null || rings == null) {
            call.reject("No alerts were given.");
            return;
        }
        Context app = getContext().getApplicationContext();
        getActivity().runOnUiThread(() -> {
            Sounds.prepare(app, alerts);
            Sounds.prepare(app, rings);
            Reminders.set(app, alerts, call.getArray("snoozeMinutes"));
            Rings.set(app, rings);
            call.resolve();
        });
    }

    /** Stopped on the page. */
    @PluginMethod
    public void ringStopped(PluginCall call) {
        String id = call.getString("itemId");
        Context app = getContext().getApplicationContext();
        getActivity().runOnUiThread(() -> {
            if (id != null) Rings.stopped(app, id);
            call.resolve();
        });
    }

    /** Asks the phone to put a widget on the home screen; the phone asks the person. */
    @PluginMethod
    public void addWidget(PluginCall call) {
        Class<?> widget = Widgets.provider(call.getString("kind", ""));
        AppWidgetManager manager = AppWidgetManager.getInstance(getContext());
        boolean asked = widget != null && manager.isRequestPinAppWidgetSupported() && manager.requestPinAppWidget(new ComponentName(getContext(), widget), null, null);
        call.resolve(new JSObject().put("asked", asked));
    }

    /** Answered on the page, so its notification goes too. */
    @PluginMethod
    public void reminderAnswered(PluginCall call) {
        String id = call.getString("reminderId");
        if (id != null) Reminders.hide(getContext(), id);
        call.resolve();
    }

    /** From version 1.9: what App Lock covers on this phone. `secure` is false on a phone without a screen lock. */
    @PluginMethod
    public void getLock(PluginCall call) {
        Context app = getContext();
        call.resolve(
            new JSObject()
                .put("secure", AppLock.isSecure(app))
                .put("whole", AppLock.store(app).getBoolean("whole", false))
                .put("pages", AppLock.list(app, "pages"))
                .put("after", AppLock.store(app).getInt("after", 0))
        );
    }

    /** From version 1.9: changes App Lock after the phone's owner agrees. */
    @PluginMethod
    public void setLock(PluginCall call) {
        JSArray pages = call.getArray("pages");
        JSArray free = call.getArray("free");
        Boolean whole = call.getBoolean("whole");
        int after = call.getInt("after", 0);
        if (pages == null || free == null || whole == null || after < 0 || after > 3600) {
            call.reject("The lock's choices are not complete.");
            return;
        }
        if ((whole || pages.length() > 0) && !AppLock.isSecure(getContext())) {
            call.reject("This phone has no screen lock.");
            return;
        }
        getActivity().runOnUiThread(() -> ((MainActivity) getActivity()).lock.change(whole, pages, free, after, (yes) -> call.resolve(new JSObject().put("saved", yes))));
    }

    /** From version 2.0: the phone's voices, for reading books aloud. */
    @PluginMethod
    public void voices(PluginCall call) {
        getActivity().runOnUiThread(() ->
            speaker.voices((found) -> {
                JSArray voices = new JSArray();
                for (Voice v : found) voices.put(new JSObject().put("id", v.getName()).put("lang", v.getLocale().toLanguageTag()));
                call.resolve(new JSObject().put("voices", voices));
            })
        );
    }

    /** From version 2.0: says one sentence, and answers when it ended. */
    @PluginMethod
    public void speak(PluginCall call) {
        String text = call.getString("text");
        if (text == null || text.trim().isEmpty()) {
            call.reject("No words were given.");
            return;
        }
        float rate = call.getFloat("rate", 1f);
        float pitch = call.getFloat("pitch", 1f);
        float volume = call.getFloat("volume", 1f);
        getActivity().runOnUiThread(() -> speaker.speak(text, call.getString("voice", ""), rate, pitch, volume, (whole) -> call.resolve(new JSObject().put("done", whole))));
    }

    @PluginMethod
    public void hush(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            speaker.hush();
            call.resolve();
        });
    }

    /** From version 2.0: the phone's own listening box. It has the microphone, so this app never asks for it. */
    @PluginMethod
    public void listen(PluginCall call) {
        Intent ask = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-IN");
        try {
            startActivityForResult(call, ask, "heard");
        } catch (ActivityNotFoundException e) {
            call.reject("This phone has no voice typing. Type instead.");
        }
    }

    @ActivityCallback
    private void heard(PluginCall call, ActivityResult result) {
        if (call == null) return;
        ArrayList<String> words = result.getData() == null ? null : result.getData().getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
        call.resolve(new JSObject().put("text", words == null || words.isEmpty() ? "" : words.get(0)));
    }

    @Override
    protected void handleOnDestroy() {
        speaker.close();
    }

    @PluginMethod
    public void signedOut(PluginCall call) {
        Context app = getContext().getApplicationContext();
        getActivity().runOnUiThread(() -> {
            Challenges.clear(app);
            Reminders.clear(app);
            Rings.clear(app);
            Sounds.clear(app);
            Widgets.signedOut(app);
            call.resolve();
        });
    }

    private void toast(String text) {
        getActivity().runOnUiThread(() -> Toast.makeText(getContext(), text, Toast.LENGTH_LONG).show());
    }
}
