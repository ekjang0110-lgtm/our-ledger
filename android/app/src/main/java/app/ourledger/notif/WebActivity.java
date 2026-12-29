package app.ourledger.notif;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.Intent;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.view.Gravity;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import org.json.JSONObject;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/** 가계부 화면(웹)을 보여 주고, 웹에서 못 하는 일(알림 연결, 지문 잠금, 파일 고르기·저장)을 window.LedgerApp으로 이어 준다. */
public class WebActivity extends Activity {
    private static final int REQ_FILE = 1, REQ_SAVE = 2, REQ_LOCK = 3;
    private WebView web; private FrameLayout frame; private LinearLayout offline;
    private ValueCallback<Uri[]> picking; private String saving;

    /** 가계부 주소 안쪽인지. 이 밖의 주소는 앱 안에서 열지 않는다(웹 연결 기능이 다른 사이트에 노출되지 않게). */
    private boolean inside(Uri u) {
        Uri h = Uri.parse(getString(R.string.start_url)); String p = u.getPath();
        return h.getScheme().equals(u.getScheme()) && h.getAuthority().equals(u.getAuthority()) && p != null && p.startsWith(h.getPath()) && !p.contains("..");
    }

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        // 설치 직후 '열기'로 연 뒤 아이콘을 누르면 화면이 겹쳐 뜨는 안드로이드 문제: 새로 뜬 것을 닫고 쓰던 화면으로 돌아간다
        if (!isTaskRoot() && getIntent().hasCategory(Intent.CATEGORY_LAUNCHER) && Intent.ACTION_MAIN.equals(getIntent().getAction())) { finish(); return; }
        frame = new FrameLayout(this); frame.setBackgroundColor(Ui.BG); web = new WebView(this); web.setBackgroundColor(Ui.BG); frame.addView(web); setContentView(frame);
        WebSettings s = web.getSettings(); s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setAllowFileAccess(false); s.setAllowContentAccess(false); s.setTextZoom(100); s.setUserAgentString(s.getUserAgentString() + " LedgerApp/3");
        web.addJavascriptInterface(new Bridge(), "LedgerApp");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                if (inside(r.getUrl())) return false;
                String sc = r.getUrl().getScheme();
                if (r.isForMainFrame() && ("https".equals(sc) || "mailto".equals(sc))) try { startActivity(new Intent(Intent.ACTION_VIEW, r.getUrl())); } catch (Exception ignored) {}
                return true;
            }
            @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) { if (r.isForMainFrame()) showOffline(); }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (picking != null) picking.onReceiveValue(null); picking = cb;
                Intent i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                try { startActivityForResult(i, REQ_FILE); return true; } catch (Exception e) { picking = null; toast("파일을 고르는 화면을 열 수 없습니다"); return false; }
            }
        });
        if (b == null || web.restoreState(b) == null) web.loadUrl(getString(R.string.start_url));
    }
    @Override protected void onSaveInstanceState(Bundle b) { super.onSaveInstanceState(b); if (web != null) web.saveState(b); }
    @Override protected void onResume() { super.onResume(); web.onResume(); if (offline != null) { reopen(); return; } js("window.__appResume&&window.__appResume()"); }
    @Override protected void onPause() { web.onPause(); super.onPause(); Widget.refresh(this, null); }
    @Override protected void onDestroy() { if (web != null) { frame.removeAllViews(); web.destroy(); } super.onDestroy(); }
    @Override public void onBackPressed() { if (offline == null && web.canGoBack()) web.goBack(); else super.onBackPressed(); }

    private void js(String code) { web.evaluateJavascript(code, null); }
    private void toast(String s) { Toast.makeText(this, s, Toast.LENGTH_LONG).show(); }
    private void reopen() { if (offline == null) return; frame.removeView(offline); offline = null; web.loadUrl(getString(R.string.start_url)); }
    private void showOffline() {
        if (offline != null) return; Ui u = new Ui(this); offline = u.col(); offline.setGravity(Gravity.CENTER); offline.setBackgroundColor(Ui.BG); offline.setPadding(u.dp(32), 0, u.dp(32), 0);
        TextView t = u.add(offline, u.heading("가계부를 열지 못했어요", 20), 0), m = u.add(offline, u.text("인터넷 연결을 확인해 주세요.", 15, Ui.MUT, false), 8); t.setGravity(Gravity.CENTER); m.setGravity(Gravity.CENTER);
        u.add(offline, u.solid("다시 열기", Ui.BRAND, this::reopen), 20);
        frame.addView(offline, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    }

    @Override protected void onActivityResult(int req, int res, Intent d) {
        if (req == REQ_FILE && picking != null) {
            Uri[] out = null;
            if (res == RESULT_OK && d != null) {
                if (d.getClipData() != null) { out = new Uri[d.getClipData().getItemCount()]; for (int i = 0; i < out.length; i++) out[i] = d.getClipData().getItemAt(i).getUri(); }
                else if (d.getData() != null) out = new Uri[]{d.getData()};
            }
            picking.onReceiveValue(out); picking = null;
        } else if (req == REQ_SAVE) {
            if (res == RESULT_OK && d != null && d.getData() != null && saving != null) {
                try (OutputStream o = getContentResolver().openOutputStream(d.getData())) { o.write(saving.getBytes(StandardCharsets.UTF_8)); toast("저장했습니다"); } catch (Exception e) { toast("저장하지 못했습니다"); }
            }
            saving = null;
        } else if (req == REQ_LOCK) bioDone(res == RESULT_OK);
    }

    // ---------- 지문·얼굴(없으면 폰 잠금 비밀번호)
    private void bioDone(boolean ok) { js("window.__appBio&&window.__appBio(" + ok + ")"); }
    private boolean secure() { KeyguardManager k = (KeyguardManager) getSystemService(KEYGUARD_SERVICE); return k != null && k.isDeviceSecure(); }
    @SuppressWarnings("deprecation") private void bio() {
        if (!secure()) { bioDone(false); return; }
        if (Build.VERSION.SDK_INT < 29) {
            Intent i = ((KeyguardManager) getSystemService(KEYGUARD_SERVICE)).createConfirmDeviceCredentialIntent("가계부 열기", "폰 잠금을 풀어 주세요"); if (i == null) bioDone(false); else startActivityForResult(i, REQ_LOCK); return;
        }
        BiometricPrompt.Builder b = new BiometricPrompt.Builder(this).setTitle("가계부 열기");
        if (Build.VERSION.SDK_INT >= 30) b.setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_WEAK | BiometricManager.Authenticators.DEVICE_CREDENTIAL); else b.setDeviceCredentialAllowed(true);
        b.build().authenticate(new CancellationSignal(), getMainExecutor(), new BiometricPrompt.AuthenticationCallback() {
            @Override public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult r) { bioDone(true); }
            @Override public void onAuthenticationError(int code, CharSequence m) { bioDone(false); }
        });
    }

    /** 웹 화면이 부르는 기능. 키 값은 웹으로 돌려주지 않는다. */
    private final class Bridge {
        @JavascriptInterface public String info() {
            try {
                String l = android.provider.Settings.Secure.getString(getContentResolver(), "enabled_notification_listeners");
                return new JSONObject().put("v", 3).put("key", !Store.key(WebActivity.this).isEmpty()).put("owner", Store.owner(WebActivity.this)).put("listener", l != null && l.contains(getPackageName() + "/"))
                        .put("conn", Store.conn(WebActivity.this)).put("waiting", Store.queue(WebActivity.this).length()).put("shown", Store.p(WebActivity.this).getBoolean("shown", false)).toString();
            } catch (Exception e) { return "{}"; }
        }
        @JavascriptInterface public void setKey(String key, String owner) {
            if (key == null || key.length() < 20 || owner == null || owner.isEmpty()) return;
            Store.setKey(WebActivity.this, key, owner); Sender.flushAsync(WebActivity.this, null);
            if (!Store.p(WebActivity.this).getBoolean("shown", false)) openAlerts(); // 처음 한 번만 설정 화면을 바로 보여 준다
        }
        @JavascriptInterface public void clearKey() { Store.dropKey(WebActivity.this); }
        @JavascriptInterface public void openAlerts() { runOnUiThread(() -> { Store.p(WebActivity.this).edit().putBoolean("shown", true).apply(); startActivity(new Intent(WebActivity.this, NotifActivity.class)); }); }
        @JavascriptInterface public boolean bioReady() { return secure(); }
        @JavascriptInterface public void bio() { runOnUiThread(WebActivity.this::bio); }
        @JavascriptInterface public void saveFile(String name, String text) {
            runOnUiThread(() -> { saving = text; try { startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/json").putExtra(Intent.EXTRA_TITLE, name), REQ_SAVE); } catch (Exception e) { saving = null; toast("저장 화면을 열 수 없습니다"); } });
        }
    }
}
