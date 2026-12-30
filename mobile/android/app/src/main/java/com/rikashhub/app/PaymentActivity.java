package com.rikashhub.app;

import android.annotation.SuppressLint;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.TextView;
import android.widget.Toast;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import java.util.Set;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The box the payment widget opens over the home screen. It shows the website's own Quick Entry form (bank, category, split, debt
 * and the rest), so an option added there is here too. A bank SMS shared to the app opens it with the payment filled in. Every other page opens in the app itself.
 */
public class PaymentActivity extends AppCompatActivity {

    private static final String BOX = "/quick-pay/box";
    private static final int TALLEST_DP = 640;
    private static final int LONGEST_SMS = 2000;

    private WebView web;
    private View loading;
    private View problem;
    private String address;
    /** The page could not be shown, so what the WebView draws instead must stay hidden. */
    private boolean failed;

    @Override
    @SuppressLint("SetJavaScriptEnabled")
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        EdgeToEdge.enable(this);
        setContentView(R.layout.entry_payment);
        web = findViewById(R.id.web);
        loading = findViewById(R.id.loading);
        problem = findViewById(R.id.problem);
        address = addressFor(getIntent());
        findViewById(R.id.close).setOnClickListener((view) -> finish());
        fitAboveKeyboard();

        // The website draws its own light or dark page; until then the box keeps the phone's colour.
        web.setBackgroundColor(getColor(R.color.box));
        // Without this the phone puts its saved cards and passwords above the keyboard.
        web.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setUserAgentString(settings.getUserAgentString() + " MyHubApp/1");
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new Pages());
        HubPlugin.addScript(web);
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(web, "HubBox", Set.of(HubApi.SITE), (view, message, from, mainFrame, reply) -> {
                if (mainFrame) saved(message.getData());
            });
        }
        getOnBackPressedDispatcher().addCallback(
            this,
            new OnBackPressedCallback(true) {
                @Override
                public void handleOnBackPressed() {
                    // An open list or pop-up closes first.
                    web.evaluateJavascript("window.__hubBack ? window.__hubBack() : false", (closed) -> {
                        if (!"true".equals(closed)) finish();
                    });
                }
            }
        );
        load();
    }

    /** Another SMS shared while the box is still open. */
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        address = addressFor(intent);
        load();
    }

    private static String addressFor(Intent intent) {
        CharSequence shared = Intent.ACTION_SEND.equals(intent.getAction()) ? intent.getCharSequenceExtra(Intent.EXTRA_TEXT) : null;
        if (shared == null) return HubApi.SITE + BOX + "?type=" + ("CREDIT".equals(intent.getStringExtra("choice")) ? "CREDIT" : "DEBIT");
        String text = shared.length() > LONGEST_SMS ? shared.subSequence(0, LONGEST_SMS).toString() : shared.toString();
        // What follows # stays on the phone. The time makes a second SMS load the page again.
        return HubApi.SITE + BOX + "?type=DEBIT&at=" + System.currentTimeMillis() + "#sms=" + Uri.encode(text);
    }

    private void load() {
        failed = false;
        problem.setVisibility(View.GONE);
        loading.setVisibility(View.VISIBLE);
        web.setVisibility(View.INVISIBLE);
        web.loadUrl(address);
    }

    /** As tall as the form needs, but never behind the keyboard or the phone's bars. */
    private void fitAboveKeyboard() {
        View room = findViewById(R.id.room);
        View sheet = findViewById(R.id.sheet);
        ViewCompat.setOnApplyWindowInsetsListener(room, (view, insets) -> {
            Insets edge = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime());
            view.setPadding(edge.left, edge.top, edge.right, edge.bottom);
            return WindowInsetsCompat.CONSUMED;
        });
        room.addOnLayoutChangeListener((view, left, top, right, bottom, a, b, c, d) -> {
            int free = bottom - top - view.getPaddingTop() - view.getPaddingBottom();
            ViewGroup.MarginLayoutParams size = (ViewGroup.MarginLayoutParams) sheet.getLayoutParams();
            int height = Math.min(Math.round(TALLEST_DP * getResources().getDisplayMetrics().density), free - size.topMargin - size.bottomMargin);
            if (height <= 0 || size.height == height) return;
            size.height = height;
            // Not during this layout pass, which would ignore it.
            sheet.post(() -> sheet.setLayoutParams(size));
        });
    }

    private void saved(String message) {
        JSONObject entry;
        try {
            entry = new JSONObject(message == null ? "" : message);
        } catch (JSONException e) {
            return;
        }
        Context app = getApplicationContext();
        String reason = entry.optString("reason");
        String amount = ("CREDIT".equals(entry.optString("type")) ? "+" : "") + Widgets.rupees(entry.optLong("amountPaise"));
        Toast.makeText(app, Widgets.savedElsewhere(app, entry.optString("id"), reason.isEmpty() ? amount : reason + " " + amount), Toast.LENGTH_SHORT).show();
        finish();
    }

    @Override
    protected void onDestroy() {
        // A self transfer, a new category or a new person may have been added without an entry.
        Widgets.changed = true;
        web.destroy();
        super.onDestroy();
    }

    private void fail(String text, int action, Runnable then) {
        failed = true;
        web.setVisibility(View.INVISIBLE);
        loading.setVisibility(View.GONE);
        problem.setVisibility(View.VISIBLE);
        ((TextView) findViewById(R.id.error)).setText(text);
        Button button = findViewById(R.id.problem_action);
        button.setText(action);
        button.setOnClickListener((view) -> then.run());
    }

    private void openApp(Uri page) {
        startActivity(Widgets.pageIntent(this, page));
        finish();
    }

    /** Whether this page is not the form; it is then opened where it belongs. */
    private boolean leaves(Uri page) {
        if (HubPlugin.isOurSite(page)) {
            if (BOX.equals(page.getPath())) return false;
            if ("/login".equals(page.getPath())) fail(getString(R.string.sign_in), R.string.open_app, () -> openApp(Uri.parse(HubApi.SITE + "/")));
            else openApp(page);
            return true;
        }
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, page));
        } catch (ActivityNotFoundException e) {
            // Nothing on this phone opens it.
        }
        return true;
    }

    private final class Pages extends WebViewClient {

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return request.isForMainFrame() && leaves(request.getUrl());
        }

        /** The website also changes pages without loading them. */
        @Override
        public void doUpdateVisitedHistory(WebView view, String url, boolean isReload) {
            Uri page = Uri.parse(url);
            if (!isFinishing() && HubPlugin.isOurSite(page) && !BOX.equals(page.getPath())) leaves(page);
        }

        @Override
        public void onPageCommitVisible(WebView view, String url) {
            if (failed) return;
            loading.setVisibility(View.GONE);
            web.setVisibility(View.VISIBLE);
            web.requestFocus();
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame()) fail(getString(R.string.box_offline), R.string.try_again, PaymentActivity.this::load);
        }

        @Override
        public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
            if (request.isForMainFrame()) fail(response.getStatusCode() == 404 ? HubApi.OLD_SITE : getString(R.string.box_failed), R.string.try_again, PaymentActivity.this::load);
        }
    }
}
