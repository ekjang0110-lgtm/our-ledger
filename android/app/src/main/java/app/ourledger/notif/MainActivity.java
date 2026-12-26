package app.ourledger.notif;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Bundle;
import android.os.PowerManager;
import android.provider.Settings;
import android.text.InputType;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

public class MainActivity extends Activity {
    private TextView status, log;
    private EditText key, apps;

    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }

    private TextView label(LinearLayout root, String s, boolean bold) {
        TextView t = new TextView(this); t.setText(s); t.setTextSize(bold ? 16 : 13); if (bold) t.setTypeface(Typeface.DEFAULT_BOLD);
        t.setPadding(0, dp(bold ? 18 : 6), 0, dp(4)); root.addView(t); return t;
    }
    private Button button(LinearLayout root, String s, View.OnClickListener l) {
        Button b = new Button(this); b.setText(s); b.setAllCaps(false); b.setOnClickListener(l);
        root.addView(b, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)); return b;
    }

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        setTitle("장부 알림");
        ScrollView sv = new ScrollView(this);
        LinearLayout root = new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL); root.setPadding(dp(18), dp(12), dp(18), dp(28));
        sv.addView(root);

        label(root, "상태", true);
        status = label(root, "", false); status.setTextSize(14); status.setLineSpacing(dp(3), 1f);

        label(root, "1. 내 알림 키", true);
        label(root, "MacroDroid에 넣었던 x-notif-key 값을 그대로 붙여 넣으세요. 이 폰 안에만 저장됩니다.", false);
        key = new EditText(this); key.setSingleLine(true); key.setHint("nk_로 시작하는 값");
        key.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        root.addView(key);
        label(root, "보낼 앱 이름 (쉼표로 구분). 삼성카드 문자는 따로 적지 않아도 보냅니다.", false);
        apps = new EditText(this); apps.setSingleLine(true); apps.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        root.addView(apps);
        button(root, "저장", v -> {
            Store.save(this, key.getText().toString(), apps.getText().toString().trim().isEmpty() ? Store.DEFAULT_APPS : apps.getText().toString());
            Toast.makeText(this, "저장했습니다", Toast.LENGTH_SHORT).show(); refresh();
        });

        label(root, "2. 권한", true);
        button(root, "알림 접근 권한 켜기", v -> open(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)));
        button(root, "배터리 사용 제한 풀기", v -> {
            Intent i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName()));
            if (!open(i)) open(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
        });
        button(root, "이 앱 설정 열기 (제한된 설정 허용)", v -> open(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()))));

        label(root, "3. 확인", true);
        button(root, "연결 시험 보내기", v -> {
            final String k = Store.key(this);
            if (k.isEmpty()) { Toast.makeText(this, "먼저 키를 저장하세요", Toast.LENGTH_SHORT).show(); return; }
            Toast.makeText(this, "보내는 중…", Toast.LENGTH_SHORT).show();
            new Thread(() -> {
                final String r = Sender.post(getApplicationContext(), k, "장부 알림 앱 연결시험 ||| 장부 알림 ||| 연결시험 ||| 장부 알림 앱 연결시험");
                final String msg = r.equals("ok") ? "연결 시험 성공" : r.equals("auth") ? "연결 시험 실패: 키가 맞지 않음" : r.equals("limit") ? "연결은 됐지만 하루 한도 초과" : "연결 시험 실패: " + r.substring(5);
                Store.log(this, msg);
                runOnUiThread(() -> { Toast.makeText(this, msg, Toast.LENGTH_LONG).show(); refresh(); });
            }).start();
        });
        button(root, "대기 중인 알림 다시 보내기", v -> Sender.flushAsync(this, () -> runOnUiThread(this::refresh)));

        label(root, "최근 기록 (이 폰에만 남음)", true);
        log = label(root, "", false); log.setTextIsSelectable(true); log.setLineSpacing(dp(2), 1f);
        setContentView(sv);
    }

    private boolean open(Intent i) {
        try { startActivity(i); return true; } catch (Exception e) { Toast.makeText(this, "설정 화면을 열 수 없습니다", Toast.LENGTH_SHORT).show(); return false; }
    }

    private boolean listenerOn() {
        String s = Settings.Secure.getString(getContentResolver(), "enabled_notification_listeners");
        return s != null && s.contains(getPackageName() + "/");
    }

    private void refresh() {
        boolean on = listenerOn(), hasKey = !Store.key(this).isEmpty();
        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        boolean batt = pm != null && pm.isIgnoringBatteryOptimizations(getPackageName());
        int waiting = Store.queue(this).length();
        status.setText((hasKey ? "✔ 키 저장됨" : "✖ 키 없음 (1번에서 저장)") + "\n"
                + (on ? "✔ 알림 접근 권한 켜짐" : "✖ 알림 접근 권한 꺼짐 (2번에서 켜기)") + "\n"
                + (batt ? "✔ 배터리 사용 제한 풀림" : "△ 배터리 사용 제한 있음 (알림을 놓칠 수 있음)") + "\n"
                + "대기 중 " + waiting + "건");
        if (!key.hasFocus() && key.getText().length() == 0) key.setText(Store.key(this));
        if (!apps.hasFocus() && apps.getText().length() == 0) apps.setText(Store.apps(this));
        String l = Store.logText(this);
        log.setText(l.isEmpty() ? "아직 기록이 없습니다." : l);
    }

    @Override protected void onResume() { super.onResume(); refresh(); }
}
