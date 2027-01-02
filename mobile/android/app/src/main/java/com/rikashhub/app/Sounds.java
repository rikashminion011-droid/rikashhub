package com.rikashhub.app;

import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;
import android.provider.MediaStore;
import android.webkit.CookieManager;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Collections;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;

/** The sounds of reminders and alarms: My Hub's own, which are in the app, and uploaded ones, which are fetched once and kept with the phone's sounds. */
final class Sounds {

    static final String NONE = "none";
    private static final String USUAL = "chime";
    /** Named here, so the build keeps them. */
    private static final Map<String, Integer> OURS = Map.ofEntries(
        Map.entry("chime", R.raw.chime),
        Map.entry("bell", R.raw.bell),
        Map.entry("marimba", R.raw.marimba),
        Map.entry("harp", R.raw.harp),
        Map.entry("drops", R.raw.drops),
        Map.entry("birds", R.raw.birds),
        Map.entry("sunrise", R.raw.sunrise),
        Map.entry("flute", R.raw.flute),
        Map.entry("temple", R.raw.temple),
        Map.entry("piano", R.raw.piano),
        Map.entry("digital", R.raw.digital),
        Map.entry("buzzer", R.raw.buzzer),
        Map.entry("siren", R.raw.siren),
        Map.entry("pulse", R.raw.pulse)
    );
    private static final ExecutorService WORK = Executors.newSingleThreadExecutor();
    private static final Set<String> FETCHING = Collections.synchronizedSet(new HashSet<>());

    private Sounds() {}

    static boolean uploaded(String sound) {
        return sound != null && sound.matches("[0-9a-f-]{36}");
    }

    private static SharedPreferences store(Context context) {
        return context.getSharedPreferences("sounds", Context.MODE_PRIVATE);
    }

    /** What the phone plays now: the sound itself, or the usual one while an uploaded sound is not on the phone. */
    static String playable(Context context, String sound) {
        if (NONE.equals(sound) || OURS.containsKey(sound)) return sound;
        return uploaded(sound) && store(context).contains(sound) ? sound : USUAL;
    }

    /** A name for the notification channel of a playable sound. A sound fetched again is a new file, so it gets a new name. */
    static String key(Context context, String playable) {
        return uploaded(playable) ? "own" + store(context).getLong(playable, 0) : playable;
    }

    /** Where a playable sound is, or null for none. */
    static Uri uri(Context context, String playable) {
        if (NONE.equals(playable)) return null;
        if (uploaded(playable)) return ContentUris.withAppendedId(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, store(context).getLong(playable, 0));
        // By name: its number can change with an update of the app, and a channel keeps the address it was made with.
        return Uri.parse("android.resource://" + context.getPackageName() + "/raw/" + playable);
    }

    /** Fetches the uploaded sounds these alerts need, while there is internet. */
    static void prepare(Context context, JSONArray alerts) {
        for (int i = 0; i < alerts.length(); i++) {
            String sound = alerts.optJSONObject(i).optString("sound");
            if (!uploaded(sound) || store(context).contains(sound) || !FETCHING.add(sound)) continue;
            WORK.execute(() -> {
                try {
                    fetch(context, sound);
                } catch (IOException | RuntimeException e) {
                    // The usual sound plays; the next time My Hub is open it tries again.
                } finally {
                    FETCHING.remove(sound);
                }
            });
        }
    }

    private static void fetch(Context context, String sound) throws IOException {
        String cookies = CookieManager.getInstance().getCookie(HubApi.SITE);
        if (cookies == null) return;
        HttpURLConnection http = (HttpURLConnection) new URL(HubApi.SITE + "/api/files/" + sound).openConnection();
        Uri file = null;
        ContentResolver files = context.getContentResolver();
        try {
            http.setConnectTimeout(10_000);
            http.setReadTimeout(25_000);
            http.setInstanceFollowRedirects(false);
            http.setRequestProperty("Cookie", cookies);
            String mime = http.getContentType();
            if (http.getResponseCode() != HttpURLConnection.HTTP_OK || mime == null || !mime.startsWith("audio/")) return;
            ContentValues details = new ContentValues();
            details.put(MediaStore.Audio.Media.DISPLAY_NAME, "My Hub " + sound.substring(0, 8));
            details.put(MediaStore.Audio.Media.MIME_TYPE, mime);
            details.put(MediaStore.Audio.Media.RELATIVE_PATH, "Notifications/My Hub");
            details.put(MediaStore.Audio.Media.IS_PENDING, 1);
            file = files.insert(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, details);
            if (file == null) throw new IOException("The phone's sounds are not available");
            try (InputStream in = http.getInputStream(); OutputStream out = files.openOutputStream(file)) {
                if (out == null) throw new IOException("The sound could not be written");
                byte[] part = new byte[8192];
                for (int n; (n = in.read(part)) != -1; ) out.write(part, 0, n);
            }
            details.clear();
            details.put(MediaStore.Audio.Media.IS_PENDING, 0);
            files.update(file, details, null, null);
            store(context).edit().putLong(sound, ContentUris.parseId(file)).apply();
        } catch (IOException | RuntimeException e) {
            if (file != null) files.delete(file, null, null);
            throw e;
        } finally {
            http.disconnect();
        }
    }

    /** Signed out: the last person's own sounds go too. */
    static void clear(Context context) {
        for (Object id : store(context).getAll().values()) {
            try {
                context.getContentResolver().delete(ContentUris.withAppendedId(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, (Long) id), null, null);
            } catch (RuntimeException e) {
                // Already deleted on the phone.
            }
        }
        store(context).edit().clear().apply();
    }
}
