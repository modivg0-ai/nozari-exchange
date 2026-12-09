package com.nozari.exchange;

import android.app.Activity;
import android.os.Bundle;
import android.webkit.WebChromeClient;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebSettings;

import org.json.JSONObject;

public class MainActivity extends Activity {
    private WebView webView;
    private String pendingAuthUrl;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setStatusBarColor(android.graphics.Color.rgb(11, 48, 38));
        getWindow().setNavigationBarColor(android.graphics.Color.rgb(11, 48, 38));

        if (getIntent() != null && getIntent().getData() != null) {
            pendingAuthUrl = getIntent().getData().toString();
        }

        webView = new WebView(this);
        webView.setBackgroundColor(android.graphics.Color.WHITE);
        webView.setHapticFeedbackEnabled(false);
        webView.setLongClickable(false);
        webView.setOnLongClickListener(view -> true);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        // The app loads its bundled, trusted HTML from android_asset/www.
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(false);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setSupportZoom(false);
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                deliverPendingAuthUrl();
            }
        });
        webView.setWebChromeClient(new WebChromeClient());
        setContentView(webView);
        webView.loadUrl("file:///android_asset/www/index.html");
    }

    @Override
    protected void onNewIntent(android.content.Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (intent != null && intent.getData() != null) {
            pendingAuthUrl = intent.getData().toString();
            deliverPendingAuthUrl();
        }
    }

    private void deliverPendingAuthUrl() {
        if (webView == null || pendingAuthUrl == null) return;
        final String callbackUrl = pendingAuthUrl;
        pendingAuthUrl = null;
        String quotedUrl = JSONObject.quote(callbackUrl);
        webView.post(() -> webView.evaluateJavascript(
            "if (window.handleNozariAuthCallback) { window.handleNozariAuthCallback(" + quotedUrl + "); }",
            null
        ));
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) webView.goBack();
        else super.onBackPressed();
    }
}
