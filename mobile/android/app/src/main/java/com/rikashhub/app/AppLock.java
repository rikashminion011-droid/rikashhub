package com.rikashhub.app;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.hardware.biometrics.BiometricManager.Authenticators;
import android.hardware.biometrics.BiometricPrompt;
import android.os.Build;
import android.os.CancellationSignal;
import android.os.SystemClock;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.view.inputmethod.InputMethodManager;
import android.widget.TextView;
import java.util.function.Consumer;
import org.json.JSONArray;
import org.json.JSONException;

/**
 * Covers the whole app, or the chosen pages, until the phone says it is its owner (fingerprint, face, or the phone's own PIN or
 * pattern). The choices stay on this phone. The phone only answers yes or no; nothing about the finger reaches the app.
 */
class AppLock {

    private static final String STORE = "lock";
    /** Opened in this run of the app. A fresh start is always locked. */
    private static boolean open;
    /** When the last locked page (or the app, when all of it is locked) was left. */
    private static long leftAt;

    private final Activity activity;
    private final Runnable goBack;
    private View cover;
    private String path;
    private boolean started;
    private boolean resumed;
    private boolean inside;
    private boolean asking;
    /** The phone's question comes up by itself once; after Cancel it waits for the button. */
    private boolean asked;

    AppLock(Activity activity, Runnable goBack) {
        this.activity = activity;
        this.goBack = goBack;
    }

    static SharedPreferences store(Context context) {
        return context.getSharedPreferences(STORE, Context.MODE_PRIVATE);
    }

    static boolean isSecure(Context context) {
        return context.getSystemService(KeyguardManager.class).isDeviceSecure();
    }

    static JSONArray list(Context context, String key) {
        try {
            return new JSONArray(store(context).getString(key, "[]"));
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    /** A page is locked with the pages below it, except those below it that have their own place in the list and are not ticked. */
    static boolean isLocked(String path, JSONArray locked, JSONArray free) {
        return path != null && longest(path, locked) > longest(path, free);
    }

    private static int longest(String path, JSONArray pages) {
        int best = -1;
        for (int i = 0; i < pages.length(); i++) {
            String page = pages.optString(i);
            if (path.equals(page) || path.startsWith(page + "/")) best = Math.max(best, page.length());
        }
        return best;
    }

    private boolean isWhole() {
        return store(activity).getBoolean("whole", false);
    }

    private boolean guarded() {
        return isWhole() || isLocked(path, list(activity, "pages"), list(activity, "free"));
    }

    boolean isCovered() {
        return cover != null && cover.getVisibility() == View.VISIBLE;
    }

    boolean isWholeCovered() {
        return isCovered() && isWhole();
    }

    void start() {
        started = true;
        update();
    }

    void resume() {
        resumed = true;
        update();
    }

    void pause() {
        resumed = false;
    }

    void stop() {
        // On Android 10 the phone's PIN screen is a page of its own in front of this one; that is not leaving.
        if (asking && Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return;
        started = false;
        asked = false;
        update();
    }

    void page(String newPath) {
        path = newPath;
        update();
    }

    /** Saves the choices once the phone's owner agrees, so nobody else can switch the lock off. */
    void change(boolean whole, JSONArray pages, JSONArray free, int afterSeconds, Consumer<Boolean> done) {
        Consumer<Boolean> answer = (yes) -> {
            if (yes) {
                store(activity).edit().putBoolean("whole", whole).putString("pages", pages.toString()).putString("free", free.toString()).putInt("after", afterSeconds).apply();
                open = true;
                leftAt = SystemClock.elapsedRealtime();
                inside = started && guarded();
                update();
            }
            done.accept(yes);
        };
        // Without a screen lock on the phone there is nobody to ask, and nothing is locked.
        if (!isSecure(activity)) answer.accept(true);
        else ask(activity.getString(R.string.lock_change), answer);
    }

    private void update() {
        boolean guarded = guarded();
        boolean now = started && guarded;
        if (now && !inside) {
            long after = store(activity).getInt("after", 0) * 1000L;
            if (SystemClock.elapsedRealtime() - leftAt >= after) open = false;
            asked = false;
        } else if (!now && inside) {
            leftAt = SystemClock.elapsedRealtime();
        }
        inside = now;
        // The phone's own lock was taken off, which already needed its PIN: the app must not stay shut for ever.
        if (now && !open && !isSecure(activity)) open = true;
        hideInRecents(guarded);
        show(guarded && !open);
        if (isCovered() && resumed && !asked) unlock();
    }

    private void unlock() {
        if (asking) return;
        asked = true;
        ask(activity.getString(isWhole() ? R.string.lock_app : R.string.lock_page), (yes) -> {
            if (!yes) return;
            open = true;
            update();
        });
    }

    private void ask(String title, Consumer<Boolean> done) {
        if (asking) {
            done.accept(false);
            return;
        }
        asking = true;
        prompt(title, (yes) -> {
            asking = false;
            done.accept(yes);
        });
    }

    /** The phone's own question. */
    @SuppressWarnings("deprecation")
    void prompt(String title, Consumer<Boolean> done) {
        BiometricPrompt.Builder question = new BiometricPrompt.Builder(activity).setTitle(title).setConfirmationRequired(false);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) question.setAllowedAuthenticators(Authenticators.BIOMETRIC_WEAK | Authenticators.DEVICE_CREDENTIAL);
        else question.setDeviceCredentialAllowed(true);
        question
            .build()
            .authenticate(
                new CancellationSignal(),
                activity.getMainExecutor(),
                new BiometricPrompt.AuthenticationCallback() {
                    @Override
                    public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                        done.accept(true);
                    }

                    @Override
                    public void onAuthenticationError(int code, CharSequence message) {
                        done.accept(false);
                    }
                }
            );
    }

    private void show(boolean on) {
        if (on == isCovered()) {
            if (on) describe();
            return;
        }
        ViewGroup all = activity.findViewById(android.R.id.content);
        if (on && cover == null) {
            cover = activity.getLayoutInflater().inflate(R.layout.lock, all, false);
            cover.findViewById(R.id.unlock).setOnClickListener((v) -> unlock());
            cover.findViewById(R.id.back).setOnClickListener((v) -> goBack.run());
            all.addView(cover);
        }
        cover.setVisibility(on ? View.VISIBLE : View.GONE);
        // Screen readers and keyboards must not reach the page under the cover.
        for (int i = 0; i < all.getChildCount(); i++) {
            View page = all.getChildAt(i);
            if (page == cover) continue;
            page.setImportantForAccessibility(on ? View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS : View.IMPORTANT_FOR_ACCESSIBILITY_AUTO);
            if (page instanceof ViewGroup) ((ViewGroup) page).setDescendantFocusability(on ? ViewGroup.FOCUS_BLOCK_DESCENDANTS : ViewGroup.FOCUS_BEFORE_DESCENDANTS);
        }
        if (!on) return;
        describe();
        cover.bringToFront();
        cover.requestFocus();
        activity.getSystemService(InputMethodManager.class).hideSoftInputFromWindow(cover.getWindowToken(), 0);
    }

    private void describe() {
        boolean whole = isWhole();
        ((TextView) cover.findViewById(R.id.title)).setText(whole ? R.string.lock_app_title : R.string.lock_page_title);
        cover.findViewById(R.id.back).setVisibility(whole ? View.GONE : View.VISIBLE);
    }

    /** The phone's list of recent apps shows an empty card for a locked page. Before Android 13 that also stops screenshots of it. */
    private void hideInRecents(boolean hide) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) activity.setRecentsScreenshotEnabled(!hide);
        else if (hide) activity.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        else activity.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
    }

    static void forgetForTest() {
        open = false;
        leftAt = 0;
    }
}
