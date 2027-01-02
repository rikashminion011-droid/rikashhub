package com.rikashhub.app;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.webkit.WebBackForwardList;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONArray;

public class MainActivity extends BridgeActivity {

    final AppLock lock = new AppLock(this, this::goBack);

    private static final String OFFLINE_PAGE = "file:///android_asset/public/index.html";
    /** Pages that send a signed-in person straight back, so Back must never land on them. */
    private static final Set<String> SIGN_IN_PAGES = Set.of("/login", "/signup");

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen.installSplashScreen(this);
        registerPlugin(HubPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        if (bridge == null) return;

        bridge.setWebViewClient(
            new BridgeWebViewClient(bridge) {
                @Override
                public void doUpdateVisitedHistory(WebView view, String url, boolean isReload) {
                    super.doUpdateVisitedHistory(view, url, isReload);
                    // Saved passwords are offered where you sign in; on every other page nothing sits above the keyboard.
                    String path = Uri.parse(url).getPath();
                    lock.page(path);
                    boolean signingIn = path != null && SIGN_IN_PAGES.contains(path);
                    view.setImportantForAutofill(signingIn ? View.IMPORTANT_FOR_AUTOFILL_AUTO : View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
                }

                @Override
                public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                    super.onReceivedError(view, request, error);
                    // Only when the page itself cannot be reached, not one of its pictures.
                    if (request.isForMainFrame()) view.loadUrl(OFFLINE_PAGE + "#" + Uri.encode(request.getUrl().toString()));
                }
            }
        );

        getOnBackPressedDispatcher().addCallback(
            this,
            new OnBackPressedCallback(true) {
                @Override
                public void handleOnBackPressed() {
                    if (lock.isCovered()) {
                        goBack();
                        return;
                    }
                    // An open pop-up or menu closes first.
                    bridge.getWebView().evaluateJavascript("window.__hubBack ? window.__hubBack() : false", (closed) -> {
                        if (!"true".equals(closed)) goBack();
                    });
                }
            }
        );
    }

    /** The previous page, or out to the phone's home screen when there is none (the app stays open behind it). */
    private void goBack() {
        WebView view = bridge.getWebView();
        String url = view.getUrl();
        WebBackForwardList history = view.copyBackForwardList();
        int previous = history.getCurrentIndex() - 1;
        boolean offline = url != null && url.startsWith(OFFLINE_PAGE);
        // Under the cover of the whole app every page is locked, so Back leaves the app.
        if (lock.isWholeCovered() || offline || previous < 0 || !view.canGoBack()) {
            moveTaskToBack(true);
            return;
        }
        String path = Uri.parse(history.getItemAtIndex(previous).getUrl()).getPath();
        if (path != null && SIGN_IN_PAGES.contains(path)) moveTaskToBack(true);
        else view.goBack();
    }

    /** The page on the screen, while there is one. */
    private static MainActivity shown;
    /** Reminders answered outside the page, which then closes its own pop-up of them. */
    private static final Set<String> ANSWERED = new HashSet<>();

    @Override
    public void onResume() {
        super.onResume();
        shown = this;
        lock.resume();
        tellPage();
    }

    @Override
    public void onPause() {
        if (shown == this) shown = null;
        lock.pause();
        super.onPause();
    }

    /** A widget or a notification saved something while this page was away: the page reads its data again. */
    private void tellPage() {
        if (bridge == null) return;
        if (!ANSWERED.isEmpty()) {
            bridge.getWebView().evaluateJavascript("window.dispatchEvent(new CustomEvent('my-hub-reminder-answered', { detail: " + new JSONArray(ANSWERED) + " }))", null);
            ANSWERED.clear();
        }
        if (!Widgets.changed) return;
        Widgets.changed = false;
        bridge.getWebView().evaluateJavascript("window.dispatchEvent(new Event('my-hub-changed'))", null);
    }

    static void reminderAnswered(String id) {
        ANSWERED.add(id);
        if (shown != null) shown.tellPage();
    }

    /** The open page shows its pop-up at once instead of at its next look. */
    static void reminderRang() {
        if (shown != null && shown.bridge != null) shown.bridge.getWebView().evaluateJavascript("window.dispatchEvent(new Event('my-hub-reminder-rang'))", null);
    }

    @Override
    public void onStart() {
        super.onStart();
        lock.start();
    }

    /** Sleep may have been recorded in the app, so its widget reads again as the app is left. */
    @Override
    public void onStop() {
        super.onStop();
        lock.stop();
        Widgets.refreshSleep(getApplicationContext());
    }

    /** Opens the page a shortcut (press and hold the app's icon), a widget or a notification asks for. */
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        Uri page = intent == null ? null : intent.getData();
        if (bridge != null && HubPlugin.isOurSite(page)) bridge.getWebView().loadUrl(page.toString());
    }
}
