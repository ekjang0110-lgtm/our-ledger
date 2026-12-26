package app.ourledger.notif;

import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** 장부 수신함(notif_in)으로 보낸다. 실패하면 대기열에 남겨 두고 나중에 다시 보낸다. */
final class Sender {
    private static final ExecutorService EX = Executors.newSingleThreadExecutor();
    private static final int JOB_ID = 7101;

    private Sender() {}

    /** 결과: "ok", "auth"(키가 틀림), "limit"(하루 한도), "fail:사유"(통신 실패 등). */
    static String post(Context c, String key, String body) {
        HttpURLConnection h = null;
        try {
            h = (HttpURLConnection) new URL(c.getString(R.string.endpoint)).openConnection();
            h.setConnectTimeout(15000); h.setReadTimeout(20000); h.setRequestMethod("POST"); h.setDoOutput(true);
            h.setRequestProperty("apikey", c.getString(R.string.public_key));
            h.setRequestProperty("x-notif-key", key);
            h.setRequestProperty("Content-Type", "text/plain; charset=utf-8");
            byte[] b = body.getBytes(StandardCharsets.UTF_8);
            h.setFixedLengthStreamingMode(b.length);
            try (OutputStream o = h.getOutputStream()) { o.write(b); }
            int code = h.getResponseCode();
            String res = read(code >= 400 ? h.getErrorStream() : h.getInputStream());
            if (code >= 200 && code < 300) return res.contains("daily_limit") ? "limit" : "ok";
            if (code == 401 || code == 403 || res.contains("unauthorized")) return "auth";
            return "fail:HTTP " + code;
        } catch (Exception e) {
            return "fail:" + e.getClass().getSimpleName();
        } finally { if (h != null) h.disconnect(); }
    }

    private static String read(InputStream in) {
        if (in == null) return "";
        try (InputStream i = in) { ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] buf = new byte[2048]; int n; while ((n = i.read(buf)) > 0 && o.size() < 8192) o.write(buf, 0, n); return o.toString("UTF-8"); }
        catch (Exception e) { return ""; }
    }

    static void submit(Context c, final String body, final String label) {
        final Context app = c.getApplicationContext();
        EX.execute(() -> { Store.enqueue(app, body); flush(app, label); });
    }

    static void flushAsync(Context c, final Runnable done) {
        final Context app = c.getApplicationContext();
        EX.execute(() -> { flush(app, null); if (done != null) done.run(); });
    }

    /** 대기열을 앞에서부터 보낸다. 통신 실패나 키 오류가 나면 거기서 멈추고 남은 것은 그대로 둔다. */
    private static void flush(Context c, String label) {
        String key = Store.key(c);
        if (key.isEmpty()) return;
        JSONArray q = Store.queue(c); int sent = 0; String stop = null;
        try {
            for (int i = 0; i < q.length(); i++) {
                JSONObject o = q.getJSONObject(i);
                String r = post(c, key, o.getString("b"));
                if (r.equals("ok") || r.equals("limit")) { sent++; if (r.equals("limit")) Store.log(c, "하루 한도 초과로 장부에 안 들어감"); }
                else { stop = r; break; }
            }
        } catch (Exception e) { stop = "fail:" + e.getClass().getSimpleName(); }
        // 보내는 사이 새로 들어온 건을 잃지 않도록, 지금 대기열에서 보낸 개수만큼만 앞에서 뺀다.
        synchronized (Store.class) {
            JSONArray cur = Store.queue(c), rest = new JSONArray();
            for (int i = sent; i < cur.length(); i++) rest.put(cur.opt(i));
            Store.setQueue(c, rest);
            if (sent > 0) Store.log(c, "보냄 " + sent + "건" + (label != null ? " · " + label : ""));
            if (stop != null) {
                Store.log(c, (stop.equals("auth") ? "키가 맞지 않아 못 보냄" : "전송 실패(" + stop.substring(Math.min(5, stop.length())) + ")") + " · 대기 " + rest.length() + "건");
                if (!stop.equals("auth")) schedule(c);
            }
        }
    }

    static void schedule(Context c) {
        try {
            JobScheduler js = (JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            JobInfo job = new JobInfo.Builder(JOB_ID, new ComponentName(c, FlushJob.class))
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setMinimumLatency(60000L)
                    .setBackoffCriteria(120000L, JobInfo.BACKOFF_POLICY_EXPONENTIAL).build();
            js.schedule(job);
        } catch (Exception ignored) {}
    }
}
