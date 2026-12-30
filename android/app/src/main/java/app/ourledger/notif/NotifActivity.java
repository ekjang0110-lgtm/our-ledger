package app.ourledger.notif;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Bundle;
import android.os.PowerManager;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import org.json.JSONArray;
import org.json.JSONObject;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

/** 가계부 앱의 '카드 알림' 화면: 평소(문제가 있으면 노란 안내), 카드 고르기, 설치·설정. */
public class NotifActivity extends Activity {
    static final int MAIN = 0, CARDS = 1, SETUP = 2;
    private static final int WRAP = ViewGroup.LayoutParams.WRAP_CONTENT;
    int screen = MAIN;
    private int step = 0;            // 설치 화면에서 직접 펼친 단계(0 = 자동)
    private boolean testing = false;
    private Ui u;
    private final SharedPreferences.OnSharedPreferenceChangeListener watch = (p, k) -> runOnUiThread(() -> { if (screen == MAIN) show(MAIN); });

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b); u = new Ui(this);
        screen = b != null ? b.getInt("screen") : ready() ? MAIN : SETUP;
        if (b != null) step = b.getInt("step");
    }
    @Override protected void onSaveInstanceState(Bundle b) { super.onSaveInstanceState(b); b.putInt("screen", screen); b.putInt("step", step); }
    @Override protected void onResume() { super.onResume(); Store.p(this).registerOnSharedPreferenceChangeListener(watch); show(screen); }
    @Override protected void onPause() { Store.p(this).unregisterOnSharedPreferenceChangeListener(watch); super.onPause(); }
    @Override public void onBackPressed() { if (screen == CARDS || (screen == SETUP && ready())) go(MAIN); else super.onBackPressed(); }

    boolean listenerOn() { String s = Settings.Secure.getString(getContentResolver(), "enabled_notification_listeners"); return s != null && s.contains(getPackageName() + "/"); }
    private boolean batteryFree() { PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE); return pm != null && pm.isIgnoringBatteryOptimizations(getPackageName()); }
    private boolean ready() { return !Store.key(this).isEmpty() && (listenerOn() || !Store.conn(this).isEmpty()); }
    private void toast(String s) { Toast.makeText(this, s, Toast.LENGTH_LONG).show(); }
    private boolean open(Intent i) { try { startActivity(i); return true; } catch (Exception e) { return false; } }
    private void openListener() { if (!open(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))) toast("설정 화면을 열 수 없습니다"); }
    private void openAppInfo() { if (!open(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName())))) toast("설정 화면을 열 수 없습니다"); }
    private void openBattery() { if (!open(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName()))) && !open(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))) toast("설정 화면을 열 수 없습니다"); }

    private void go(int s) { screen = s; step = 0; show(s); }

    /** 키를 지우고 가계부 화면으로 돌아간다. 로그인돼 있으면 웹 화면이 새 키를 받아 온다. */
    private void relink() { Store.dropKey(this); finish(); }

    void show(int s) {
        screen = s; View old = ((ViewGroup) findViewById(android.R.id.content)).getChildAt(0); int y = old instanceof ScrollView && Integer.valueOf(s).equals(old.getTag()) ? old.getScrollY() : 0;
        ScrollView sv = new ScrollView(this); sv.setTag(s); sv.setFillViewport(true); sv.setBackgroundColor(Ui.BG); LinearLayout root = u.col(); root.setPadding(u.dp(20), u.dp(24), u.dp(20), u.dp(20));
        // 접히는 폰·태블릿에서 너무 넓어지지 않게
        int over = getResources().getDisplayMetrics().widthPixels - u.dp(560); if (over > 0) root.setPadding(u.dp(20) + over / 2, u.dp(24), u.dp(20) + over / 2, u.dp(20));
        sv.addView(root);
        if (s == CARDS) cards(root); else if (s == SETUP) setup(root); else main(root);
        setContentView(sv); if (y > 0) sv.post(() -> sv.scrollTo(0, y));
    }

    // ---------- 평소 화면
    private void main(LinearLayout root) {
        boolean hasKey = !Store.key(this).isEmpty(), on = listenerOn(), auth = Store.conn(this).equals("auth"); int waiting = Store.queue(this).length();
        u.add(root, u.heading("카드 알림", 22), 0);
        boolean bad = !hasKey || !on || auth;
        if (!hasKey) hero(root, "가계부와 연결이 안 됐어요", "가계부에 로그인하면 자동으로 연결돼요", "연결하기", this::relink);
        else if (!on) hero(root, "권한이 꺼져 있어요", "지금은 결제 알림을 못 읽어요", "권한 다시 켜기", this::openListener);
        else if (auth) hero(root, "연결이 풀렸어요", "가계부로 보내지 못하고 있어요", "다시 연결하기", this::relink);
        else good(root, waiting);

        if (!bad) u.add(root, u.line("가계부로 가기", this::finish), 12);
        if (bad) {
            LinearLayout b = u.add(root, u.box(Ui.WHITE, 16, 18, 16, 6), 16); u.add(b, u.heading("상태 확인", 16), 0); u.line(b, 12);
            check(b, "알림 접근 권한", on ? "켜짐" : "꺼짐", on); u.line(b, 0);
            check(b, "배터리 사용 제한", batteryFree() ? "풀림" : "있음", batteryFree()); u.line(b, 0);
            String cn = Store.conn(this); check(b, "가계부 연결", !hasKey || auth ? "풀림" : cn.equals("ok") ? "정상" : cn.isEmpty() ? "확인 전" : "안 됨", hasKey && cn.equals("ok"));
        } else if (!batteryFree()) {
            LinearLayout b = u.add(root, u.box(Ui.WARN, 16, 18, 16, 16), 16); u.add(b, u.text("배터리 사용 제한이 있어요", 16, Ui.WARN_INK, true), 0);
            u.add(b, u.text("폰이 앱을 쉬게 하면 결제 알림을 놓칠 수 있어요.", 13.5f, Ui.WARN_INK, false), 5); u.add(b, u.solid("제한 풀기", Ui.WARN_BTN, this::openBattery), 12);
        }
        if (waiting > 0) {
            LinearLayout b = u.add(root, u.box(Ui.WHITE, 16, 18, 16, 16), 16); u.add(b, u.heading("못 보낸 알림 " + waiting + "건", 16), 0);
            u.add(b, u.text(auth ? "다시 연결하면 보낼 수 있어요. 3일 동안 이 폰에 보관해요." : "인터넷이 되면 자동으로 다시 보내요. 3일 동안 이 폰에 보관해요.", 13.5f, Ui.MUT, false), 5);
            u.add(b, u.line("지금 다시 보내기", () -> { toast("보내는 중…"); Sender.flushAsync(this, () -> runOnUiThread(() -> { int n = Store.queue(this).length(); toast(n == 0 ? "모두 보냈습니다" : "아직 " + n + "건을 못 보냈습니다"); if (screen == MAIN && !isFinishing()) show(MAIN); })); }), 12);
        }
        readCards(root); history(root);
        if (bad && hasKey && !on) u.add(root, u.text("권한이 꺼진 동안의 결제는 들어오지 않아요. 카드사 파일을 가계부에 올리면 빠진 내역이 채워져요.", 13.5f, Ui.MUT, false), 14);
        AppWidgetManager wm = getSystemService(AppWidgetManager.class);
        if (hasKey && wm != null && wm.isRequestPinAppWidgetSupported()) {
            LinearLayout b = u.add(root, u.box(Ui.WHITE, 16, 18, 16, 16), 16); u.add(b, u.heading("홈 화면 위젯", 16), 0); u.add(b, u.text("이번 달 수입·쓴 돈·남는 돈을 홈 화면에서 봐요. 잠금을 푼 폰을 보는 사람은 금액을 볼 수 있어요.", 13.5f, Ui.MUT, false), 5);
            u.add(b, u.line("크게 추가 (손익·재무상태·예상)", () -> wm.requestPinAppWidget(new ComponentName(this, Widget.class), null, null)), 12);
            u.add(b, u.line("작게 추가 (남는 돈·예상 잔액)", () -> wm.requestPinAppWidget(new ComponentName(this, Widget.Small.class), null, null)), 10);
        }
        u.add(root, u.link("연결·권한 설정", () -> go(SETUP)), 8);
    }
    private LinearLayout heroHead(LinearLayout b, boolean ok, String t, String sub) {
        LinearLayout r = u.add(b, u.row(), 0); u.fix(r, ok ? u.mark(true, 0xFF9FD3C1, Ui.BRAND) : u.mark(false, Ui.WARN_BTN, Ui.WARN), 44, 44, 0);
        LinearLayout c = u.grow(r, u.col(), 14); u.add(c, u.text(t, 21, ok ? Ui.WHITE : Ui.WARN_INK, true), 0); u.add(c, u.text(sub, 14, ok ? 0xFFD5E6DF : Ui.WARN_INK, false), 4); return b;
    }
    private void hero(LinearLayout root, String t, String sub, String btn, Runnable go) { LinearLayout b = u.add(root, u.box(Ui.WARN, 20, 20, 22, 20), 16); heroHead(b, false, t, sub); u.add(b, u.solid(btn, Ui.WARN_BTN, go), 16); }
    private void good(LinearLayout root, int waiting) {
        LinearLayout b = u.add(root, u.box(Ui.BRAND, 20, 20, 22, 20), 16); heroHead(b, true, "정상 작동 중", "카드·모임통장 알림을 읽고 있어요");
        int today = 0; String day = day(System.currentTimeMillis()); JSONArray h = Store.hist(this);
        for (int i = 0; i < h.length(); i++) { JSONObject o = h.optJSONObject(i); if (o != null && o.optBoolean("pay") && o.optString("state").equals("ok") && day(o.optLong("t")).equals(day)) today++; }
        LinearLayout r = u.add(b, u.row(), 16); stat(r, "오늘 보냄", today, 0); stat(r, "보내기 대기", waiting, 10);
    }
    private void stat(LinearLayout r, String l, int n, int left) { LinearLayout b = u.grow(r, u.box(0xFF28544C, 12, 14, 12, 12), left); u.add(b, u.text(l, 13, 0xFFD5E6DF, false), 0); u.add(b, u.text(n + "건", 20, Ui.WHITE, true), 4); }
    private void check(LinearLayout b, String name, String state, boolean ok) { LinearLayout r = u.add(b, u.row(), 0); r.setPadding(0, u.dp(12), 0, u.dp(12)); u.grow(r, u.text(name, 15, Ui.INK, false), 0); u.fix(r, u.pill(state, ok), WRAP, WRAP, 8); }

    private void readCards(LinearLayout root) {
        LinearLayout b = u.add(root, u.box(Ui.WHITE, 16, 18, 4, 16), 16); LinearLayout r = u.add(b, u.row(), 0); u.grow(r, u.heading("읽는 카드·통장", 16), 0);
        TextView ch = u.fix(r, u.link("바꾸기", () -> go(CARDS)), WRAP, WRAP, 0); ch.setPadding(u.dp(16), 0, 0, 0); ch.setContentDescription("읽는 카드 바꾸기");
        LinearLayout g = null; int n = 0; Set<String> on = Store.cards(this);
        for (Cards.Card c : Cards.ALL) { if (!on.contains(c.id)) continue;
            if (n % 3 == 0) g = u.add(b, u.row(), n == 0 ? 0 : 12);
            LinearLayout k = u.grow(g, u.col(), n % 3 == 0 ? 0 : 10); LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, u.dp(58)); k.addView(u.card(c.color, 9, true), lp);
            TextView t = u.add(k, u.text(c.ready ? c.name : c.name + " (확인 중)", 14, Ui.INK, false), 7); t.setGravity(Gravity.CENTER); n++; }
        while (n % 3 != 0) { u.grow(g, new View(this), 10).getLayoutParams().height = 0; n++; }
        if (n == 0) u.add(b, u.text("켜 둔 것이 없어요. 바꾸기를 눌러 쓰는 카드·통장을 켜 주세요.", 14, Ui.MUT, false), 0);
    }
    private static String day(long t) { return new SimpleDateFormat("yyyy-MM-dd", Locale.KOREA).format(new Date(t)); }
    private void history(LinearLayout root) {
        LinearLayout b = u.add(root, u.box(Ui.WHITE, 16, 18, 16, 6), 16); u.add(b, u.heading("최근 기록", 16), 0); JSONArray h = Store.hist(this);
        if (h.length() == 0) { u.add(b, u.text("아직 기록이 없어요. 카드로 결제하면 여기에 보여요.", 14, Ui.MUT, false), 10); b.setPadding(b.getPaddingLeft(), b.getPaddingTop(), b.getPaddingRight(), u.dp(16)); return; }
        Set<Long> wait = new HashSet<>(); JSONArray q = Store.queue(this); for (int i = 0; i < q.length(); i++) { JSONObject o = q.optJSONObject(i); if (o != null) wait.add(o.optLong("h")); }
        String today = day(System.currentTimeMillis()); u.add(b, new View(this), 4).getLayoutParams().height = 0;
        for (int i = 0; i < h.length() && i < 20; i++) { JSONObject o = h.optJSONObject(i); if (o == null) continue; Cards.Card c = Cards.byId(o.optString("card")); if (c == null) continue;
            long t = o.optLong("t"); boolean pay = o.optBoolean("pay"), cancel = o.optBoolean("cancel"); String st = o.optString("state");
            String when = new SimpleDateFormat(day(t).equals(today) ? "HH:mm" : "M월 d일 HH:mm", Locale.KOREA).format(new Date(t));
            String s = st.equals("ok") ? cancel ? "취소 보냄" : "보냄" : st.equals("limit") ? "하루 한도 초과" : wait.contains(t) ? "대기" : "못 보냄"; boolean fine = st.equals("ok");
            u.line(b, i == 0 ? 8 : 0); LinearLayout r = u.add(b, u.row(), 0); r.setPadding(0, u.dp(11), 0, u.dp(11)); u.fix(r, u.card(c.color, 4, false), 26, 18, 0);
            LinearLayout m = u.grow(r, u.col(), 12); String shop = pay ? o.optString("shop").isEmpty() ? c.full : o.optString("shop") : c.ready ? c.id.equals("toss") ? "읽지 못한 통장 알림" : "결제 외 알림" : "알림 형식 모으는 중";
            u.add(m, u.text(shop, 14.5f, pay ? Ui.INK : Ui.MUT, pay), 0); u.add(m, u.text(c.name + " · " + when, 12.5f, Ui.MUT, false), 3);
            LinearLayout e = u.fix(r, u.col(), WRAP, WRAP, 10); e.setGravity(Gravity.END); if (pay) u.fix(e, u.text((cancel ? "-" : "") + o.optString("amount"), 14.5f, Ui.INK, true), WRAP, WRAP, 0);
            u.fix(e, u.text(s, 12.5f, fine ? cancel || !pay ? Ui.MUT : Ui.BRAND2 : 0xFF7A4B00, false), WRAP, WRAP, 0); }
    }

    // ---------- 읽을 카드 고르기
    private void cards(LinearLayout root) {
        u.add(root, u.heading("읽을 카드·통장 고르기", 22), 0); u.add(root, u.text("내가 쓰는 것만 켜 두세요.", 14, Ui.MUT, false), 6);
        LinearLayout a = u.add(root, u.box(Ui.WHITE, 16, 18, 16, 4), 16); u.add(a, u.heading("자동으로 들어가요", 16), 0); boolean first = true;
        for (Cards.Card c : Cards.ALL) if (c.ready) { toggle(a, c, first); first = false; }
        boolean more = false; for (Cards.Card c : Cards.ALL) more |= !c.ready;
        if (more) {
            LinearLayout p = u.add(root, u.box(Ui.WHITE, 16, 18, 16, 14), 16); u.add(p, u.heading("확인 중이에요", 16), 0); first = true;
            for (Cards.Card c : Cards.ALL) if (!c.ready) { toggle(p, c, first); first = false; }
            TextView n = u.add(p, u.text("켜 두면 알림 형식을 모아요. 자동 입력이 열릴 때까지는 카드사 파일로 올려 주세요.", 13.5f, 0xFF6B4200, false), 2); n.setBackground(u.round(Ui.WARN, 10)); n.setPadding(u.dp(13), u.dp(11), u.dp(13), u.dp(11));
        }
        u.add(root, u.text("토스는 모임통장 알림만 보내요. 개인 통장과 광고 알림은 저장하거나 보내지 않아요. 끈 카드의 알림도 마찬가지예요.", 13.5f, Ui.MUT, false), 16);
        root.addView(new View(this), new LinearLayout.LayoutParams(1, u.dp(16), 1f));
        u.add(root, u.solid("완료", Ui.BRAND, () -> go(MAIN)), 0);
    }
    private void toggle(LinearLayout b, Cards.Card c, boolean first) {
        boolean on = Store.isOn(this, c.id); u.line(b, first ? 10 : 0); LinearLayout r = u.row(); r.setPadding(0, u.dp(13), 0, u.dp(13)); u.fix(r, u.card(c.color, 7, true), 52, 34, 0);
        LinearLayout m = u.grow(r, u.col(), 14); u.add(m, u.text(c.full, 15.5f, Ui.INK, true), 0); u.add(m, u.text(c.from, 12.5f, Ui.MUT, false), 3); u.fix(r, u.knob(on), 50, 30, 12);
        r.setContentDescription(c.full + ", " + c.from + (on ? ", 켜짐" : ", 꺼짐")); r.setOnClickListener(v -> { Store.setOn(this, c.id, !on); show(CARDS); }); u.add(b, r, 0);
    }

    // ---------- 처음 설치·설정
    private void setup(LinearLayout root) {
        boolean k = !Store.key(this).isEmpty() && !Store.conn(this).equals("auth"), l = listenerOn(), t = Store.conn(this).equals("ok"); int cur = step > 0 ? step : !k ? 1 : !l ? 2 : 3; boolean all = k && l && t;
        u.add(root, u.heading(all ? "설정이 끝났어요" : "세 가지만 하면 끝나요", 22), 0); u.add(root, u.text(all ? "바꿀 것이 있으면 눌러서 고치세요." : "처음 한 번만 하면 돼요.", 14, Ui.MUT, false), 6);
        LinearLayout bar = u.add(root, u.row(), 18); boolean[] done = {k, l, t}; for (int i = 0; i < 3; i++) { View v = new View(this); v.setBackground(u.round(done[i] || i + 1 == cur ? Ui.BRAND2 : 0xFFCFD7D2, 3)); u.grow(bar, v, i == 0 ? 0 : 6).getLayoutParams().height = u.dp(6); }
        LinearLayout s1 = stepBox(root, 1, cur, k, "가계부 연결", k ? "로그인한 계정으로 연결됐어요." : "로그인하면 자동으로 연결돼요.");
        if (cur == 1) {
            u.add(s1, u.text("가계부에 로그인하면 자동으로 연결돼요. 따로 넣을 것은 없어요.", 14.5f, 0xFF3C4744, false), 14);
            u.add(s1, u.solid("가계부로 가서 연결하기", Ui.BRAND, this::relink), 14);
        }
        LinearLayout s2 = stepBox(root, 2, cur, l, "권한 켜기", l ? "알림을 읽을 수 있어요." : "결제 알림을 읽는 권한이에요.");
        if (cur == 2) {
            u.add(s2, u.text("결제 알림을 읽으려면 권한이 필요해요. 버튼을 누르고 목록에서 \"가계부\"를 켜 주세요.", 14.5f, 0xFF3C4744, false), 14);
            u.add(s2, l ? u.line("알림 접근 권한 보기", this::openListener) : u.solid("알림 접근 권한 켜기", Ui.BRAND, this::openListener), 14);
            if (!batteryFree()) u.add(s2, u.line("배터리 사용 제한 풀기", this::openBattery), 10);
            LinearLayout h = u.add(s2, u.box(Ui.BG, 12, 14, 13, 2), 14); u.add(h, u.text("권한이 막혀서 안 켜지나요?", 14, Ui.INK, true), 0); u.add(h, u.text("앱 설정 오른쪽 위 점 세 개에서 \"제한된 설정 허용\"을 누른 뒤 다시 켜세요.", 13.5f, Ui.MUT, false), 5);
            TextView x = u.fix(h, u.link("앱 설정 열기", this::openAppInfo), WRAP, WRAP, 0); x.setPadding(0, 0, u.dp(14), 0);
        }
        LinearLayout s3 = stepBox(root, 3, cur, t, "연결 시험", t ? "가계부에 잘 닿아요." : "가계부에 잘 닿는지 확인해요.");
        if (cur == 3) {
            if (!batteryFree()) { u.add(s3, u.text("배터리 사용 제한을 풀어야 알림을 놓치지 않아요.", 14.5f, 0xFF3C4744, false), 14); u.add(s3, u.line("배터리 사용 제한 풀기", this::openBattery), 10); }
            TextView go = u.add(s3, u.solid(testing ? "보내는 중…" : "연결 시험 보내기", Ui.BRAND, this::test), 14); go.setEnabled(!testing);
        }
        root.addView(new View(this), new LinearLayout.LayoutParams(1, u.dp(16), 1f));
        if (all) u.add(root, u.solid("가계부로 가기", Ui.BRAND, this::finish), 0); else u.add(root, u.link("나중에 하기", this::finish), 0);
    }
    private LinearLayout stepBox(LinearLayout root, int n, int cur, boolean done, String title, String sub) {
        LinearLayout b = u.add(root, u.box(Ui.WHITE, 16, 18, 16, 16), 16); if (n == cur) b.setBackground(u.outline(Ui.WHITE, 16, Ui.BRAND2, 2)); LinearLayout r = u.add(b, u.row(), 0);
        if (done) u.fix(r, u.mark(true, Ui.OK_BG, Ui.BRAND), 30, 30, 0); else { TextView t = u.text("" + n, 15, n == cur ? Ui.WHITE : 0xFF3C4744, true); t.setGravity(Gravity.CENTER); t.setBackground(u.round(n == cur ? Ui.BRAND : 0xFFE3E7E4, 15)); u.fix(r, t, 30, 30, 0); }
        LinearLayout c = u.grow(r, u.col(), 14); u.add(c, u.text(title, n == cur ? 18 : 16, Ui.INK, true), 0); if (n != cur) { u.add(c, u.text(sub, 13, Ui.MUT, false), 4); TextView x = u.fix(r, u.link(done ? n == 3 ? "다시" : "보기" : "열기", () -> { step = n; show(SETUP); }), WRAP, WRAP, 0); x.setPadding(u.dp(12), 0, 0, 0); x.setContentDescription(title + (done ? " 다시 보기" : " 열기")); }
        return b;
    }
    private void test() {
        final String k = Store.key(this); if (k.isEmpty()) { toast("먼저 가계부와 연결해 주세요"); return; } if (testing) return; testing = true; show(SETUP);
        new Thread(() -> {
            final String r = Sender.post(getApplicationContext(), k, "가계부 앱 연결시험 ||| 가계부 ||| 연결시험 ||| 가계부 앱 연결시험"); final boolean ok = r.equals("ok") || r.equals("limit");
            Store.setConn(this, ok ? "ok" : r.equals("auth") ? "auth" : "fail"); if (ok) Sender.flushAsync(this, null);
            runOnUiThread(() -> { testing = false; toast(r.equals("ok") ? "연결 시험 성공" : r.equals("limit") ? "연결은 됐지만 오늘 한도를 넘었습니다" : r.equals("auth") ? "연결이 풀렸습니다. 다시 연결해 주세요." : "연결하지 못했습니다. 인터넷을 확인해 주세요."); step = 0; if (!isFinishing() && screen == SETUP) show(SETUP); });
        }).start();
    }
}
