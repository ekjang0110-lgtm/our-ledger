package app.ourledger.notif;

import android.content.Context;
import android.content.Intent;
import android.graphics.Typeface;
import android.text.SpannableString;
import android.text.style.StyleSpan;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;
import java.util.ArrayList;
import java.util.List;

/** 위젯 안의 목록: 고른 탭의 줄들(손익 여섯 줄, 재무상태표, 다음 달 말 예상), 또는 고른 줄의 내역. */
public class WidgetList extends RemoteViewsService {
    @Override public RemoteViewsFactory onGetViewFactory(Intent i) { return new Rows(getApplicationContext(), i.getIntExtra("id", 0), i.getStringExtra("line"), i.getStringExtra("tab")); }

    private static final class Rows implements RemoteViewsFactory {
        private static final String[] NO = {"Ⅰ. ", "Ⅱ. ", "1. ", "2. ", "3. ", "4. "}; private static final int MAX = 200;
        private final Context c; private final int id; private final String line, tab; private Fin f; private List<Fin.Item> items = new ArrayList<>();
        Rows(Context c, int id, String line, String tab) { this.tab = tab == null ? "pl" : tab; this.c = c; this.id = id; this.line = line == null ? "" : line; }
        @Override public void onCreate() {}
        @Override public void onDataSetChanged() { f = Widget.fin(c); items = f == null || line.isEmpty() || !f.items.containsKey(line) ? new ArrayList<>() : f.items.get(line); }
        @Override public void onDestroy() {}
        @Override public int getCount() { return f == null ? 0 : line.isEmpty() ? tab.equals("bs") ? f.sheet.size() + 1 : tab.equals("cf") ? f.steps.size() + 1 + (f.low < f.end ? 1 : 0) : Fin.LINES.length : Math.max(1, Math.min(MAX, items.size())); }
        private static CharSequence bold(String s, boolean b) { SpannableString t = new SpannableString(s); if (b) t.setSpan(new StyleSpan(Typeface.BOLD), 0, s.length(), 0); return t; }
        @Override public RemoteViews getViewAt(int n) {
            if (f == null) return null;
            if (line.isEmpty() && tab.equals("bs")) {
                if (n > f.sheet.size()) return null; RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_pair); Fin.Pair t = n == 0 ? null : f.sheet.get(n - 1); boolean top = t == null || t.head;
                String a = t == null ? "지금" : Fin.comma(t.now), b = t == null ? Widget.mon(f.next) + " 말 예상" : Fin.comma(t.end), name = t == null ? "" : top ? t.name : "  " + t.name;
                v.setTextViewText(R.id.p_name, bold(name, top)); v.setTextViewText(R.id.p_now, bold(a, top)); v.setTextViewText(R.id.p_end, bold(b, top));
                int ink = t == null ? R.color.w_result : top ? R.color.w_ink : R.color.w_soft; Widget.ink(c, v, R.id.p_name, ink); Widget.ink(c, v, R.id.p_now, t != null && t.now < 0 ? R.color.w_minus : ink); Widget.ink(c, v, R.id.p_end, t != null && t.end < 0 ? R.color.w_minus : ink);
                int pad = Widget.dp(c, Math.max(1.5f, Math.min(11, ((Widget.height(c, id) - 156) / (f.sheet.size() + 1f) - 19) / 2))); v.setViewPadding(R.id.p_row, Widget.dp(c, 20), pad, Widget.dp(c, 20), pad);
                if (t != null) v.setContentDescription(R.id.p_row, t.name + ", 지금 " + a + "원, " + Widget.mon(f.next) + " 말 " + b + "원" + (t.key.isEmpty() ? "" : ", 내역 보기")); if (t != null && !t.key.isEmpty()) v.setOnClickFillInIntent(R.id.p_row, new Intent().putExtra("line", t.key)); return v;
            }
            if (line.isEmpty() && tab.equals("cf")) {
                RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_item); int z = f.steps.size(); if (n > z + 1) return null;
                if (n == 0 || n == z + 1) { long b = n == 0 ? f.cash : f.low; v.setTextViewText(R.id.i_when, n == 0 ? "지금" : f.lowWhen.isEmpty() ? "지금" : f.lowWhen); v.setTextViewText(R.id.i_name, bold(n == 0 ? "모임통장 잔액" : "가장 적을 때 잔액", true)); v.setTextViewText(R.id.i_won, Fin.comma(b)); Widget.ink(c, v, R.id.i_won, b < 0 ? R.color.w_minus : R.color.w_ink); return v; }
                Fin.Step t = f.steps.get(n - 1); v.setTextViewText(R.id.i_when, t.when); v.setTextViewText(R.id.i_name, t.name); v.setTextViewText(R.id.i_won, (t.won > 0 ? "+" : "−") + Fin.comma(Math.abs(t.won))); Widget.ink(c, v, R.id.i_won, R.color.w_ink);
                if (!t.key.isEmpty()) v.setOnClickFillInIntent(R.id.i_row, new Intent().putExtra("line", t.key)); return v;
            }
            if (line.isEmpty()) {
                String k = Fin.LINES[n]; boolean top = n < 2; RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_line); String won = Fin.comma(f.sum.get(k));
                v.setTextViewText(R.id.l_name, bold(NO[n] + Widget.title(k), top)); v.setTextViewText(R.id.l_won, bold(won, top)); int ink = top ? R.color.w_ink : R.color.w_soft; Widget.ink(c, v, R.id.l_name, ink); Widget.ink(c, v, R.id.l_won, ink);
                // 큰 칸에서는 여섯 줄이 높이를 고르게 나눠 갖는다
                int pad = Widget.dp(c, Math.max(8, Math.min(18, ((Widget.height(c, id) - 160) / 6f - 21) / 2))); v.setViewPadding(R.id.l_row, Widget.dp(c, 20), pad, Widget.dp(c, 16), pad);
                v.setContentDescription(R.id.l_row, Widget.title(k) + " " + won + "원, 내역 보기"); v.setOnClickFillInIntent(R.id.l_row, new Intent().putExtra("line", k)); return v;
            }
            RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_item);
            if (items.isEmpty()) { v.setTextViewText(R.id.i_name, "내역 없음"); v.setTextViewText(R.id.i_when, ""); v.setTextViewText(R.id.i_won, ""); return v; }
            if (n >= items.size()) return null; Fin.Item t = items.get(n);
            v.setTextViewText(R.id.i_when, t.when); v.setTextViewText(R.id.i_name, t.name); v.setTextViewText(R.id.i_won, Fin.comma(t.won)); Widget.ink(c, v, R.id.i_won, t.won < 0 ? R.color.w_minus : R.color.w_ink); return v;
        }
        @Override public RemoteViews getLoadingView() { return null; }
        @Override public int getViewTypeCount() { return 3; }
        @Override public long getItemId(int n) { return n; }
        @Override public boolean hasStableIds() { return false; }
    }
}
