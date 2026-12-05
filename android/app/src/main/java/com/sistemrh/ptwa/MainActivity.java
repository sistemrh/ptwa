package com.sistemrh.ptwa;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.os.Bundle;
import android.view.Gravity;
import android.view.ViewGroup;
import android.view.inputmethod.EditorInfo;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

public class MainActivity extends Activity {

    private static final String PREFS = "ptwa";
    private static final String KEY_URL = "gateway_url";

    private SharedPreferences prefs;
    private FrameLayout root;
    private WebView webView;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        prefs = getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        root = new FrameLayout(this);
        setContentView(root);

        String url = prefs.getString(KEY_URL, "");
        if (url.isEmpty()) {
            showServerSetup(null);
        } else {
            openGateway(url);
        }
    }

    private void showServerSetup(final String previousUrl) {
        root.removeAllViews();

        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setPadding(64, 64, 64, 64);

        TextView title = new TextView(this);
        title.setText("PtWA Agent");
        title.setTextSize(26);
        title.setGravity(Gravity.CENTER);
        box.addView(title);

        TextView hint = new TextView(this);
        hint.setText("URL do gateway OpenWA\n(ex.: http://192.168.0.10:2785)");
        hint.setTextSize(14);
        hint.setPadding(0, 32, 0, 16);
        hint.setGravity(Gravity.CENTER);
        box.addView(hint);

        final EditText input = new EditText(this);
        input.setSingleLine(true);
        input.setImeOptions(EditorInfo.IME_ACTION_DONE);
        input.setText(previousUrl != null ? previousUrl : "http://");
        input.setSelection(input.getText().length());
        box.addView(input);

        Button connect = new Button(this);
        connect.setText("Conectar");
        connect.setOnClickListener(v -> {
            String url = input.getText().toString().trim().replaceAll("/+$", "");
            if (url.isEmpty() || !(url.startsWith("http://") || url.startsWith("https://"))) {
                Toast.makeText(this, "Informe a URL completa (http:// ou https://)", Toast.LENGTH_LONG).show();
                return;
            }
            prefs.edit().putString(KEY_URL, url).apply();
            openGateway(url);
        });
        box.addView(connect);

        if (previousUrl != null) {
            TextView back = new TextView(this);
            back.setText("Cancelar");
            back.setPadding(0, 32, 0, 0);
            back.setGravity(Gravity.CENTER);
            back.setOnClickListener(v -> openGateway(previousUrl));
            box.addView(back);
        }

        root.addView(box, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    }

    private void openGateway(String url) {
        root.removeAllViews();

        webView = new WebView(this);
        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);

        webView.setWebChromeClient(new WebChromeClient());
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    showServerError(url, String.valueOf(error.getDescription()));
                }
            }
        });

        webView.loadUrl(url);
        root.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    }

    private void showServerError(String url, String description) {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setPadding(64, 64, 64, 64);

        TextView title = new TextView(this);
        title.setText("Não foi possível conectar");
        title.setTextSize(20);
        title.setGravity(Gravity.CENTER);
        box.addView(title);

        TextView err = new TextView(this);
        err.setText(description + "\n\n" + url);
        err.setTextSize(13);
        err.setTextColor(Color.GRAY);
        err.setPadding(0, 24, 0, 24);
        err.setGravity(Gravity.CENTER);
        box.addView(err);

        Button retry = new Button(this);
        retry.setText("Tentar de novo");
        retry.setOnClickListener(v -> openGateway(url));
        box.addView(retry);

        Button change = new Button(this);
        change.setText("Trocar servidor");
        change.setOnClickListener(v -> showServerSetup(url));
        box.addView(change);

        root.removeAllViews();
        root.addView(box, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
