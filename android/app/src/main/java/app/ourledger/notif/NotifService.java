package app.ourledger.notif;

import android.app.Notification;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * 카드 결제 알림만 골라 장부로 보낸다.
 * 보내는 조건: 앱 이름이 설정한 목록(기본 롯데카드, KB Pay)에 있거나, 내용에 삼성카드 문자 형식(삼성1234승인/취소)이 있을 때.
 * 그 밖의 알림은 읽기만 하고 버린다(저장·전송하지 않음).
 */
public class NotifService extends NotificationListenerService {
    private static final Pattern SAMSUNG = Pattern.compile("삼성\\d{4}(해외)?(승인|취소)");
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

            boolean samsung = SAMSUNG.matcher(big).find() || SAMSUNG.matcher(text).find();
            boolean listed = false;
            for (String a : Store.apps(this).split(",")) { if (!a.trim().isEmpty() && a.trim().equalsIgnoreCase(app)) { listed = true; break; } }
            if (!samsung && !listed) return;

            // MacroDroid 때와 같은 형식: {큰 본문} ||| {앱 이름} ||| {제목} ||| {본문}
            String body = big + " ||| " + app + " ||| " + title + " ||| " + text;
            long now = System.currentTimeMillis();
            synchronized (seen) {
                Long t = seen.get(body);
                if (t != null && now - t < DEDUP_MS) return;
                seen.put(body, now);
            }
            String first = big.replace('\n', ' ').replace('\r', ' ');
            Sender.submit(this, body, app + " " + (first.length() > 28 ? first.substring(0, 28) + "…" : first));
        } catch (Exception ex) {
            Store.log(this, "알림 처리 오류: " + ex.getClass().getSimpleName());
        }
    }

    @Override public void onListenerConnected() { Store.log(this, "알림 읽기 시작"); Sender.flushAsync(this, null); }
    @Override public void onListenerDisconnected() { Store.log(this, "알림 읽기 끊김"); }
}
