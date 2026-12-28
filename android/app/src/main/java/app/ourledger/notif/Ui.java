package app.ourledger.notif;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.content.res.ColorStateList;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.LinearLayout;
import android.widget.TextView;

/** 화면 조각(외부 라이브러리 없음). 색은 가계부 앱과 같다. */
final class Ui {
    static final int BG = 0xFFF3F4F1, INK = 0xFF18211F, MUT = 0xFF5F6B67, BRAND = 0xFF17403A, BRAND2 = 0xFF2A6A5C, LINE = 0xFFE2E6E1, WHITE = 0xFFFFFFFF, WARN = 0xFFFFF1CC, WARN_INK = 0xFF4D3000, WARN_BTN = 0xFF7A4B00, OK_BG = 0xFFD9EBE3;
    final Context c; final float d;
    Ui(Context c) { this.c = c; d = c.getResources().getDisplayMetrics().density; }
    int dp(float v) { return Math.round(v * d); }

    GradientDrawable round(int color, float r) { GradientDrawable g = new GradientDrawable(); g.setColor(color); g.setCornerRadius(r * d); return g; }
    GradientDrawable outline(int color, float r, int line, float w) { GradientDrawable g = round(color, r); g.setStroke(dp(w), line); return g; }
    Drawable press(Drawable bg, float r) { return new RippleDrawable(ColorStateList.valueOf(0x22000000), bg, round(WHITE, r)); }

    TextView text(String s, float size, int color, boolean bold) {
        TextView t = new TextView(c); t.setText(s); t.setTextSize(size); t.setTextColor(color); t.setIncludeFontPadding(false); t.setLineSpacing(0, 1.25f);
        t.setTextLocale(java.util.Locale.KOREA);
        if (android.os.Build.VERSION.SDK_INT >= 33) t.setLineBreakWordStyle(android.graphics.text.LineBreakConfig.LINE_BREAK_WORD_STYLE_PHRASE);
        if (bold) t.setTypeface(Typeface.DEFAULT_BOLD); return t;
    }
    TextView heading(String s, float size) { TextView t = text(s, size, INK, true); if (android.os.Build.VERSION.SDK_INT >= 28) t.setAccessibilityHeading(true); return t; }
    LinearLayout col() { LinearLayout l = new LinearLayout(c); l.setOrientation(LinearLayout.VERTICAL); return l; }
    LinearLayout row() { LinearLayout l = new LinearLayout(c); l.setGravity(Gravity.CENTER_VERTICAL); return l; }
    LinearLayout box(int color, float r, int px, int top, int bottom) { LinearLayout l = col(); l.setBackground(round(color, r)); l.setPadding(dp(px), dp(top), dp(px), dp(bottom)); return l; }

    /** 위 간격(top)을 두고 가로를 꽉 채워 붙인다. */
    <T extends View> T add(LinearLayout p, T v, int top) { LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT); lp.topMargin = dp(top); p.addView(v, lp); return v; }
    /** 가로줄 안에서 남는 폭을 차지한다. */
    <T extends View> T grow(LinearLayout p, T v, int left) { LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f); lp.leftMargin = dp(left); p.addView(v, lp); return v; }
    <T extends View> T fix(LinearLayout p, T v, int w, int h, int left) { LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(w < 0 ? w : dp(w), h < 0 ? h : dp(h)); lp.leftMargin = dp(left); p.addView(v, lp); return v; }
    void line(LinearLayout p, int top) { View v = new View(c); v.setBackgroundColor(LINE); LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Math.max(1, dp(1))); lp.topMargin = dp(top); p.addView(v, lp); }

    TextView button(String s, Drawable bg, int color, float size, Runnable go) {
        TextView t = new TextView(c) { @Override public CharSequence getAccessibilityClassName() { return "android.widget.Button"; } };
        t.setText(s); t.setTextSize(size); t.setTextColor(color); t.setTypeface(Typeface.DEFAULT_BOLD); t.setGravity(Gravity.CENTER); t.setMinHeight(dp(50)); t.setPadding(dp(14), dp(10), dp(14), dp(10));
        t.setBackground(press(bg, 12)); t.setOnClickListener(v -> go.run()); return t;
    }
    TextView solid(String s, int bg, Runnable go) { return button(s, round(bg, 12), WHITE, 16, go); }
    TextView line(String s, Runnable go) { return button(s, outline(WHITE, 12, 0xFFA9B7B0, 1), BRAND, 15, go); }
    TextView link(String s, Runnable go) { TextView t = button(s, round(0, 12), BRAND, 14, go); t.setMinHeight(dp(48)); return t; }

    /** 카드 모양: 색 바탕 + 칩. */
    View card(int color, float r, boolean chip) {
        View v = new View(c) {
            final Paint q = new Paint(Paint.ANTI_ALIAS_FLAG);
            @Override protected void onDraw(Canvas g) { q.setColor(color); g.drawRoundRect(0, 0, getWidth(), getHeight(), r * d, r * d, q); if (chip) { float u = Math.min(getHeight() * .22f, 13 * d), x = u, y = u; q.setColor(0xFFEAD9A4); g.drawRoundRect(x, y, x + u * 1.35f, y + u, 2.5f * d, 2.5f * d, q); } }
        };
        v.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO); return v;
    }
    /** 동그라미 안의 ✓ 또는 !. */
    View mark(boolean ok, int bg, int fg) {
        View v = new View(c) {
            final Paint q = new Paint(Paint.ANTI_ALIAS_FLAG);
            @Override protected void onDraw(Canvas g) {
                float s = getWidth(); q.setStyle(Paint.Style.FILL); q.setColor(bg); g.drawCircle(s / 2, s / 2, s / 2, q);
                q.setColor(fg); q.setStyle(Paint.Style.STROKE); q.setStrokeWidth(s * .095f); q.setStrokeCap(Paint.Cap.ROUND); q.setStrokeJoin(Paint.Join.ROUND);
                if (ok) { Path p = new Path(); p.moveTo(s * .30f, s * .52f); p.lineTo(s * .44f, s * .65f); p.lineTo(s * .71f, s * .35f); g.drawPath(p, q); }
                else { g.drawLine(s / 2, s * .27f, s / 2, s * .55f, q); q.setStyle(Paint.Style.FILL); g.drawCircle(s / 2, s * .73f, s * .062f, q); }
            }
        };
        v.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO); return v;
    }
    View knob(boolean on) {
        View v = new View(c) {
            final Paint q = new Paint(Paint.ANTI_ALIAS_FLAG);
            @Override protected void onDraw(Canvas g) { float h = getHeight(), w = getWidth(), m = h * .1f; q.setColor(on ? BRAND2 : 0xFF87938E); g.drawRoundRect(0, 0, w, h, h / 2, h / 2, q); q.setColor(WHITE); g.drawCircle(on ? w - h / 2 : h / 2, h / 2, h / 2 - m, q); }
        };
        v.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO); return v;
    }
    TextView pill(String s, boolean ok) { TextView t = text(s, 13.5f, ok ? BRAND : 0xFF6B4200, true); t.setBackground(round(ok ? OK_BG : WARN, 8)); t.setPadding(dp(10), dp(6), dp(10), dp(6)); return t; }
}
