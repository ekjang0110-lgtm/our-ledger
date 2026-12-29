package app.ourledger.notif;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * 홈 화면 위젯: 이번 달 손익과 줄마다의 내역(큰 금액순). 서버의 읽기 전용 함수 ledger_widget을 알림 키로 부른다.
 * 새로 읽는 때: 카드·통장 알림을 보낸 직후, 폰 잠금을 풀 때(5분에 한 번까지), 가계부 화면을 닫을 때, 새로고침을 누를 때, 30분마다.
 */
public class Widget extends AppWidgetProvider {
    /** 작은 것도 크기를 늘리면 큰 화면이 된다. 처음 크기만 다르다. */
    public static class Small extends Widget {}

    private static final String ACT = "app.ourledger.WIDGET";
    private static final ExecutorService EX = Executors.newSingleThreadExecutor();
    private static volatile boolean busy; private static Fin fin; private static String finOf = "";

    static SharedPreferences p(Context c) { return c.getApplicationContext().getSharedPreferences("widget", Context.MODE_PRIVATE); }
    static synchronized Fin fin(Context c) {
        String d = p(c).getString("data", ""); if (d.isEmpty()) return null;
        if (!d.equals(finOf)) try { fin = new Fin(new JSONObject(d)); finOf = d; } catch (Exception e) { return null; }
        return fin;
    }
    /** 로그아웃하거나 사람이 바뀌면 읽어 둔 금액을 지운다. */
    static void clear(Context c) { p(c).edit().remove("data").remove("at").remove("err").apply(); synchronized (Widget.class) { fin = null; finOf = ""; } draw(c); }

    private static int[] ids(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c); if (m == null) return new int[0];
        int[] a = m.getAppWidgetIds(new ComponentName(c, Widget.class)), b = m.getAppWidgetIds(new ComponentName(c, Small.class)), o = new int[a.length + b.length];
        System.arraycopy(a, 0, o, 0, a.length); System.arraycopy(b, 0, o, a.length, b.length); return o;
    }

    /** 새로 읽어서 다시 그린다. 위젯이 없으면 아무것도 하지 않는다. */
    static void refresh(Context c, Runnable done) {
        final Context app = c.getApplicationContext();
        if (ids(app).length == 0) { if (done != null) done.run(); return; }
        EX.execute(() -> { try { fetch(app); draw(app); } catch (Exception ignored) {} finally { if (done != null) done.run(); } });
    }
    static void refreshIfOld(Context c) { if (System.currentTimeMillis() - p(c).getLong("tried", 0) > 5 * 60000L) refresh(c, null); }

    private static void fetch(Context c) {
        String key = Store.key(c); if (key.isEmpty()) return; p(c).edit().putLong("tried", System.currentTimeMillis()).apply(); HttpURLConnection h = null;
        try {
            h = (HttpURLConnection) new URL(c.getString(R.string.endpoint).replace("notif_in", "ledger_widget")).openConnection();
            h.setConnectTimeout(4000); h.setReadTimeout(5000); h.setRequestMethod("POST"); h.setDoOutput(true);
            h.setRequestProperty("apikey", c.getString(R.string.public_key)); h.setRequestProperty("x-notif-key", key); h.setRequestProperty("Content-Type", "application/json");
            try (OutputStream o = h.getOutputStream()) { o.write(new byte[]{'{', '}'}); }
            int code = h.getResponseCode(); String res = read(code >= 400 ? h.getErrorStream() : h.getInputStream());
            if (code >= 200 && code < 300) { new Fin(new JSONObject(res)); if (key.equals(Store.key(c))) p(c).edit().putString("data", res).putLong("at", System.currentTimeMillis()).putString("err", "").apply(); } // 읽히는 자료일 때만, 그 사이 로그아웃하지 않았을 때만 바꾼다
            else p(c).edit().putString("err", res.contains("unauthorized") ? "auth" : "net").apply();
        } catch (Exception e) { p(c).edit().putString("err", "net").apply(); } finally { if (h != null) h.disconnect(); }
    }
    private static String read(InputStream in) throws java.io.IOException {
        if (in == null) return ""; try (InputStream i = in) { ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[8192]; int n; while ((n = i.read(b)) > 0) { o.write(b, 0, n); if (o.size() > 2000000) throw new java.io.IOException("too long"); } return o.toString("UTF-8"); }
    }

    // ---------- 그리기
    static void draw(Context c) { AppWidgetManager m = AppWidgetManager.getInstance(c); if (m != null) for (int id : ids(c)) draw(c, m, id); }
    static String title(String line) { switch (line) { case "income": return "수입"; case "spent": return "쓴 돈"; case "fixed": return "고정 이체"; case "card": return "카드"; case "inst": return "할부"; default: return "통장"; } }
    static String title(Fin f, String line) { return f.names.containsKey(line) ? f.names.get(line) : title(line); }
    /** 고른 탭: pl 손익계산서, bs 재무상태표, cf 다음 달 말 예상. */
    static String tab(Context c, int id) { return p(c).getString("tab" + id, "pl"); }
    static String mon(String m) { return Integer.parseInt(m.substring(5)) + "월"; }
    private static final int[] TABS = {R.id.w_t0, R.id.w_t1, R.id.w_t2}; private static final String[] TAB = {"pl", "bs", "cf"};
    static String open(Context c, int id) { return p(c).getString("open" + id, ""); }
    /** 세로로 든 폰에서의 높이(dp). */
    static int height(Context c, int id) { Bundle o = AppWidgetManager.getInstance(c).getAppWidgetOptions(id); return o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0); }

    private static PendingIntent act(Context c, int id, String what) {
        Intent i = new Intent(c, Widget.class).setAction(ACT).setData(Uri.parse("ledger://w/" + id + "/" + what)).putExtra("id", id).putExtra("do", what).addFlags(Intent.FLAG_RECEIVER_FOREGROUND);
        return PendingIntent.getBroadcast(c, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | (what.equals("line") ? Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0 : PendingIntent.FLAG_IMMUTABLE));
    }
    private static PendingIntent app(Context c) { return PendingIntent.getActivity(c, 0, new Intent(c, WebActivity.class).setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE); }

    private static void draw(Context c, AppWidgetManager m, int id) {
        Bundle o = m.getAppWidgetOptions(id); int w = o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0), ht = height(c, id);
        boolean small = w > 0 ? w < 230 || ht < 150 : Small.class.getName().equals(m.getAppWidgetInfo(id) == null ? "" : m.getAppWidgetInfo(id).provider.getClassName());
        RemoteViews v = new RemoteViews(c.getPackageName(), small ? R.layout.widget_small : R.layout.widget);
        Fin f = fin(c); String err = p(c).getString("err", ""), line = small || f == null ? "" : open(c, id), tab = tab(c, id); if (f != null && !f.sum.containsKey(line)) line = ""; boolean login = Store.key(c).isEmpty() || err.equals("auth");
        v.setOnClickPendingIntent(R.id.w_sync, act(c, id, "sync"));
        if (login || f == null) {
            v.setTextViewText(R.id.w_title, small ? "가계부" : "이번 달 손익"); v.setViewVisibility(R.id.w_foot, View.GONE); v.setViewVisibility(R.id.w_msg, View.VISIBLE);
            v.setTextViewText(R.id.w_msg, login ? "눌러서 가계부에 로그인해 주세요" : busy ? "읽는 중" : err.equals("net") ? "인터넷 연결을 확인해 주세요" : "새로고침을 눌러 주세요"); v.setOnClickPendingIntent(R.id.w_msg, app(c));
            if (!small) { v.setViewVisibility(R.id.w_tabs, View.GONE); v.setViewVisibility(R.id.w_list, View.GONE); v.setTextViewText(R.id.w_note, ""); }
            m.updateAppWidget(id, v); return;
        }
        String mon = Integer.parseInt(f.month.substring(5)) + "월";
        v.setViewVisibility(R.id.w_msg, View.GONE); v.setOnClickPendingIntent(R.id.w_foot, app(c)); ink(c, v, R.id.w_left, f.left < 0 ? R.color.w_minus : R.color.w_result);
        String at = new SimpleDateFormat("MM-dd HH:mm", Locale.KOREA).format(new Date(p(c).getLong("at", 0)));
        if (small) {
            v.setTextViewText(R.id.w_title, busy ? "읽는 중" : mon + " 손익"); v.setTextViewText(R.id.w_left, Fin.man(f.left)); v.setViewVisibility(R.id.w_foot, View.VISIBLE);
            v.setViewVisibility(R.id.w_two, !f.more || ht > 0 && ht < 160 ? View.GONE : View.VISIBLE); v.setTextViewText(R.id.w_when, mon(f.next) + " 말 예상 잔액"); v.setTextViewText(R.id.w_end, Fin.man(f.end)); ink(c, v, R.id.w_end, f.end < 0 ? R.color.w_minus : R.color.w_result);
            m.updateAppWidget(id, v); return;
        }
        boolean list = !line.isEmpty(), bs = tab.equals("bs"), cf = tab.equals("cf"), wait = !f.more && (bs || cf);
        v.setViewVisibility(R.id.w_tabs, list ? View.GONE : View.VISIBLE); v.setTextViewText(R.id.w_t2, mon(f.next) + " 말 예상");
        for (int i = 0; i < 3; i++) { boolean on = TAB[i].equals(tab); v.setInt(TABS[i], "setBackgroundResource", on ? R.drawable.w_tab : 0); ink(c, v, TABS[i], on ? R.color.w_result : R.color.w_on_band_soft); v.setOnClickPendingIntent(TABS[i], act(c, id, "tab-" + TAB[i])); v.setContentDescription(TABS[i], (i == 0 ? "손익계산서" : i == 1 ? "재무상태표" : mon(f.next) + " 말 예상") + (on ? ", 보는 중" : "")); }
        v.setViewVisibility(R.id.w_back, list ? View.VISIBLE : View.GONE); v.setOnClickPendingIntent(R.id.w_back, act(c, id, "back")); v.setViewPadding(R.id.w_title, dp(c, list ? 0 : 20), 0, 0, 0);
        v.setTextViewText(R.id.w_title, list ? title(f, line) : bs ? "재무상태" : cf ? f.next + " 예상" : f.month + " 손익");
        v.setTextViewText(R.id.w_note, busy ? "읽는 중" : list ? Fin.comma(f.sum.get(line)) + "원" : err.equals("net") ? "연결 안 됨 · " + at : at + " 기준");
        v.setViewVisibility(R.id.w_foot, list || wait ? View.GONE : View.VISIBLE); v.setViewVisibility(R.id.w_list, wait && !list ? View.GONE : View.VISIBLE);
        if (wait && !list) { v.setViewVisibility(R.id.w_msg, View.VISIBLE); v.setTextViewText(R.id.w_msg, "새로고침을 눌러 주세요"); v.setOnClickPendingIntent(R.id.w_msg, act(c, id, "sync")); }
        v.setViewVisibility(R.id.w_one, bs ? View.GONE : View.VISIBLE); v.setViewVisibility(R.id.w_net, bs ? View.VISIBLE : View.GONE); long big = cf ? f.end : f.left;
        v.setTextViewText(R.id.w_what, cf ? mon(f.next) + " 말 예상 잔액" : "Ⅲ. 남는 돈"); v.setTextViewText(R.id.w_left, Fin.comma(big)); ink(c, v, R.id.w_left, big < 0 ? R.color.w_minus : R.color.w_result);
        v.setTextViewText(R.id.w_net0, f.assets ? Fin.comma(f.net) : "자산 입력 전"); v.setTextViewText(R.id.w_net1, f.assets ? Fin.comma(f.netEnd) : ""); ink(c, v, R.id.w_net0, f.net < 0 ? R.color.w_minus : R.color.w_result); ink(c, v, R.id.w_net1, f.netEnd < 0 ? R.color.w_minus : R.color.w_result);
        v.setRemoteAdapter(R.id.w_list, new Intent(c, WidgetList.class).setData(Uri.parse("ledger://list/" + id + "/" + tab + "/" + Uri.encode(line))).putExtra("id", id).putExtra("line", line).putExtra("tab", tab));
        v.setPendingIntentTemplate(R.id.w_list, act(c, id, "line"));
        m.updateAppWidget(id, v); m.notifyAppWidgetViewDataChanged(id, R.id.w_list);
    }
    /** 색을 값이 아니라 이름으로 넘겨서, 밝은·어두운 화면이 바뀌면 홈 화면이 알아서 맞는 색을 고르게 한다(안드로이드 12부터). */
    static void ink(Context c, RemoteViews v, int id, int color) { if (Build.VERSION.SDK_INT >= 31) v.setColor(id, "setTextColor", color); else v.setTextColor(id, c.getColor(color)); }
    static int dp(Context c, float v) { return Math.round(v * c.getResources().getDisplayMetrics().density); }

    // ---------- 신호 받기
    @Override public void onUpdate(Context c, AppWidgetManager m, int[] ids) { draw(c); PendingResult r = goAsync(); refresh(c, () -> { if (r != null) r.finish(); }); }
    @Override public void onAppWidgetOptionsChanged(Context c, AppWidgetManager m, int id, Bundle o) { draw(c, m, id); }
    @Override public void onDeleted(Context c, int[] ids) { SharedPreferences.Editor e = p(c).edit(); for (int id : ids) e.remove("open" + id).remove("tab" + id); e.apply(); }
    @Override public void onReceive(Context c, Intent i) {
        if (!ACT.equals(i.getAction())) { super.onReceive(c, i); return; }
        String what = i.getStringExtra("do"); int id = i.getIntExtra("id", 0);
        if ("sync".equals(what)) { busy = true; draw(c); PendingResult r = goAsync(); EX.execute(() -> { try { fetch(c.getApplicationContext()); } finally { busy = false; draw(c.getApplicationContext()); r.finish(); } }); return; }
        if (what != null && what.startsWith("tab-")) { p(c).edit().putString("tab" + id, what.substring(4)).remove("open" + id).apply(); draw(c, AppWidgetManager.getInstance(c), id); return; }
        String line = "line".equals(what) ? i.getStringExtra("line") : ""; if (line == null) return;
        p(c).edit().putString("open" + id, line).apply(); draw(c, AppWidgetManager.getInstance(c), id);
    }
}
