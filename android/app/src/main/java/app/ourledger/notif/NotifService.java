package app.ourledger.notif;

import android.app.Notification;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import android.util.Log;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.TimeZone;

/**
 * 켜 둔 카드·모임통장의 알림만 골라 가계부로 보낸다.
 * 보내는 조건: 앱 화면에서 켜 둔 카드의 알림일 때(Cards.match).
 * 그 밖의 알림은 읽기만 하고 버린다(저장·전송하지 않음).
 */
public class NotifService extends NotificationListenerService {
    private static final long DEDUP_MS = 10 * 60 * 1000L;
    private final Map<String, Long> seen = new LinkedHashMap<String, Long>() {
        @Override protected boolean removeEldestEntry(Map.Entry<String, Long> e) { return size() > 80; }
    };

    private static String cs(CharSequence s) { return s == null ? "" : s.toString(); }

    @Override public void onNotificationPosted(StatusBarNotification sbn) {
        try {
            if (sbn == null || getPackageName().equals(sbn.getPackageName())) return;
            if (Store.key(this).isEmpty()) return;
            Notification n = sbn.getNotification();
            if (n == null || (n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;
            Bundle e = n.extras; if (e == null) return;
            String title = cs(e.getCharSequence(Notification.EXTRA_TITLE)).trim();
            String text = cs(e.getCharSequence(Notification.EXTRA_TEXT)).trim();
            String big = cs(e.getCharSequence(Notification.EXTRA_BIG_TEXT)).trim();
            if (big.isEmpty()) big = text;
            if (text.isEmpty()) text = big;
            if (big.isEmpty()) return;

            String app = sbn.getPackageName();
            try { PackageManager pm = getPackageManager(); app = cs(pm.getApplicationLabel(pm.getApplicationInfo(sbn.getPackageName(), 0))).trim(); } catch (Exception ignored) {}

            String card = Cards.match(app, title, big, text, getString(R.string.toss_app));
            if (card == null || !Store.isOn(this, card)) return;

            // MacroDroid 때와 같은 형식: {큰 본문} ||| {앱 이름} ||| {제목} ||| {본문}
            String body = big + " ||| " + app + " ||| " + title + " ||| " + text;
            // 토스 알림에는 거래 시각이 없다. 늦게 보내거나 두 폰에서 보내도 같은 거래로 알아보도록 알림이 뜬 시각을 붙인다.
            String once = card.equals("toss") ? sbn.getKey() + body : body;
            if (card.equals("toss")) { SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.US); f.setTimeZone(TimeZone.getTimeZone("Asia/Seoul")); body += " ||| " + f.format(new Date(sbn.getPostTime())); }
            long now = System.currentTimeMillis();
            synchronized (seen) {
                Long t = seen.get(once);
                if (t != null && now - t < DEDUP_MS) return;
                seen.put(once, now);
            }
            Cards.Pay p = Cards.parse(card, title, big, text);
            Sender.submit(this, body, Store.addHist(this, card, p));
        } catch (Exception ex) {
            Log.w("LedgerNotif", "알림 처리 오류", ex);
        }
    }

    /** 폰 잠금을 풀 때 위젯을 새로 읽는다(이 신호는 켜져 있는 서비스만 받을 수 있다). */
    private BroadcastReceiver unlock;
    @Override public void onListenerConnected() {
        Sender.flushAsync(this, null);
        if (unlock == null) { unlock = new BroadcastReceiver() { @Override public void onReceive(Context c, Intent i) { Widget.refreshIfOld(c); } }; registerReceiver(unlock, new IntentFilter(Intent.ACTION_USER_PRESENT)); }
    }
    @Override public void onDestroy() { if (unlock != null) { unregisterReceiver(unlock); unlock = null; } super.onDestroy(); }
}
