package app.ourledger.notif;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONObject;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/** 설정·대기열·기록을 앱 전용 저장소(SharedPreferences)에 둔다. 폰 밖으로 나가지 않는다. */
final class Store {
    static final String DEFAULT_APPS = "롯데카드, KB Pay";
    private static final int MAX_QUEUE = 200, MAX_LOG = 60;
    private static final long MAX_AGE_MS = 3L * 24 * 3600 * 1000;

    private Store() {}

    static SharedPreferences p(Context c) { return c.getApplicationContext().getSharedPreferences("ledger", Context.MODE_PRIVATE); }

    static String key(Context c) { return p(c).getString("key", ""); }
    static String apps(Context c) { return p(c).getString("apps", DEFAULT_APPS); }
    static void save(Context c, String key, String apps) { p(c).edit().putString("key", key.trim()).putString("apps", apps.trim()).apply(); }

    static synchronized JSONArray queue(Context c) {
        try { return new JSONArray(p(c).getString("queue", "[]")); } catch (Exception e) { return new JSONArray(); }
    }
    static synchronized void setQueue(Context c, JSONArray q) { p(c).edit().putString("queue", q.toString()).apply(); }

    /** 대기열에 넣는다. 오래된 것(3일 초과)과 200건 초과분은 버린다. */
    static synchronized void enqueue(Context c, String body) {
        try {
            JSONArray q = queue(c), n = new JSONArray(); long now = System.currentTimeMillis();
            for (int i = Math.max(0, q.length() - (MAX_QUEUE - 1)); i < q.length(); i++) { JSONObject o = q.getJSONObject(i); if (now - o.optLong("t") < MAX_AGE_MS) n.put(o); }
            n.put(new JSONObject().put("t", now).put("b", body));
            setQueue(c, n);
        } catch (Exception ignored) {}
    }

    static synchronized void log(Context c, String line) {
        try {
            JSONArray a = new JSONArray(p(c).getString("log", "[]")), n = new JSONArray();
            String t = new SimpleDateFormat("MM-dd HH:mm", Locale.KOREA).format(new Date());
            n.put(t + "  " + line);
            for (int i = 0; i < a.length() && i < MAX_LOG - 1; i++) n.put(a.getString(i));
            p(c).edit().putString("log", n.toString()).apply();
        } catch (Exception ignored) {}
    }
    static synchronized String logText(Context c) {
        try { JSONArray a = new JSONArray(p(c).getString("log", "[]")); StringBuilder sb = new StringBuilder(); for (int i = 0; i < a.length(); i++) sb.append(a.getString(i)).append('\n'); return sb.toString(); }
        catch (Exception e) { return ""; }
    }
}
