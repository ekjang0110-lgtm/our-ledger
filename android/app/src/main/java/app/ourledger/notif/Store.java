package app.ourledger.notif;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.Set;

/** 설정·대기열·기록을 앱 전용 저장소(SharedPreferences)에 둔다. 폰 밖으로 나가지 않는다. */
final class Store {
    private static final int MAX_QUEUE = 200, MAX_HIST = 60;
    private static final long MAX_AGE_MS = 3L * 24 * 3600 * 1000;

    private Store() {}

    static SharedPreferences p(Context c) { return c.getApplicationContext().getSharedPreferences("ledger", Context.MODE_PRIVATE); }

    static String key(Context c) { return p(c).getString("key", ""); }
    static String owner(Context c) { return p(c).getString("owner", ""); }
    /** 로그인한 사람(owner)의 키를 저장한다. 사람이 바뀌면 앞사람의 대기·기록을 지워 남의 이름으로 들어가지 않게 한다. */
    static synchronized void setKey(Context c, String key, String owner) {
        SharedPreferences.Editor e = p(c).edit().putString("key", key.trim()).putString("owner", owner).putString("conn", "");
        boolean other = !owner.equals(owner(c)); if (other) e.remove("queue").remove("hist");
        e.apply(); if (other) Widget.clear(c); Widget.refresh(c, null);
    }
    static void dropKey(Context c) { p(c).edit().remove("key").putString("conn", "").apply(); Widget.clear(c); }

    /** 마지막 전송 결과: ""(아직 없음), "ok", "auth"(키가 틀림), "fail"(인터넷 등). */
    static String conn(Context c) { return p(c).getString("conn", ""); }
    static void setConn(Context c, String v) { p(c).edit().putString("conn", v).apply(); }

    static Set<String> cards(Context c) {
        Set<String> s = new LinkedHashSet<>(Arrays.asList(p(c).getString("cards", Cards.DEFAULT_ON).split(","))); s.remove("");
        if (!p(c).getBoolean("toss_set", false)) s.add("toss"); // 3.0에서 올라온 폰은 모임통장을 켠 채로 시작
        if (!p(c).getBoolean("hyundai_set", false)) s.add("hyundai"); // 3.4부터 현대카드도 자동 입력
        return s;
    }
    static boolean isOn(Context c, String id) { return cards(c).contains(id); }
    static void setOn(Context c, String id, boolean on) {
        Set<String> s = cards(c); if (on) s.add(id); else s.remove(id);
        p(c).edit().putString("cards", String.join(",", s)).putBoolean("toss_set", true).putBoolean("hyundai_set", true).apply();
    }

    private static JSONArray arr(Context c, String k) { try { return new JSONArray(p(c).getString(k, "[]")); } catch (Exception e) { return new JSONArray(); } }

    static synchronized JSONArray queue(Context c) { return arr(c, "queue"); }
    static synchronized void setQueue(Context c, JSONArray q) { p(c).edit().putString("queue", q.toString()).apply(); }

    /** 대기열에 넣는다. 오래된 것(3일 초과)과 200건 초과분은 버린다. */
    static synchronized void enqueue(Context c, String body, long hist) {
        try {
            JSONArray q = queue(c), n = new JSONArray(); long now = System.currentTimeMillis();
            for (int i = Math.max(0, q.length() - (MAX_QUEUE - 1)); i < q.length(); i++) { JSONObject o = q.getJSONObject(i); if (now - o.optLong("t") < MAX_AGE_MS) n.put(o); }
            n.put(new JSONObject().put("t", now).put("b", body).put("h", hist));
            setQueue(c, n);
        } catch (Exception ignored) {}
    }

    /** 최근 기록(최신이 앞). 결제가 아닌 알림은 pay=false로 남긴다. 돌려주는 값은 기록 번호. */
    static synchronized long addHist(Context c, String card, Cards.Pay pay) {
        long now = System.currentTimeMillis();
        try {
            JSONArray a = arr(c, "hist"), n = new JSONArray();
            if (a.length() > 0) now = Math.max(now, a.getJSONObject(0).optLong("t") + 1);
            JSONObject o = new JSONObject().put("t", now).put("card", card).put("pay", pay != null).put("state", "wait");
            if (pay != null) o.put("shop", pay.shop).put("amount", pay.amount).put("cancel", pay.cancel);
            n.put(o);
            for (int i = 0; i < a.length() && i < MAX_HIST - 1; i++) n.put(a.get(i));
            p(c).edit().putString("hist", n.toString()).apply();
        } catch (Exception ignored) {}
        return now;
    }
    static synchronized void setHist(Context c, long id, String state) {
        try {
            JSONArray a = arr(c, "hist");
            for (int i = 0; i < a.length(); i++) if (a.getJSONObject(i).optLong("t") == id) { a.getJSONObject(i).put("state", state); p(c).edit().putString("hist", a.toString()).apply(); return; }
        } catch (Exception ignored) {}
    }
    static synchronized JSONArray hist(Context c) { return arr(c, "hist"); }
}
