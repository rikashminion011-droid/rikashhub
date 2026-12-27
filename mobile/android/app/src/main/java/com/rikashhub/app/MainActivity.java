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
import java.util.Set;

public class MainActivity extends BridgeActivity {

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
        if (offline || previous < 0 || !view.canGoBack()) {
            moveTaskToBack(true);
            return;
        }
        String path = Uri.parse(history.getItemAtIndex(previous).getUrl()).getPath();
        if (path != null && SIGN_IN_PAGES.contains(path)) moveTaskToBack(true);
        else view.goBack();
    }

    /** A widget or a notification saved something while this page was away: the page reads its data again. */
    @Override
    public void onResume() {
        super.onResume();
        if (!Widgets.changed || bridge == null) return;
        Widgets.changed = false;
        bridge.getWebView().evaluateJavascript("window.dispatchEvent(new Event('my-hub-changed'))", null);
    }

    /** Sleep may have been recorded in the app, so its widget reads again as the app is left. */
    @Override
    public void onStop() {
        super.onStop();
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
