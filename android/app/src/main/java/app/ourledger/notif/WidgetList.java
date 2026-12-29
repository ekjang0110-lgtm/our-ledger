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

/** 위젯 안의 목록: 손익 여섯 줄, 또는 고른 줄의 내역. */
public class WidgetList extends RemoteViewsService {
    @Override public RemoteViewsFactory onGetViewFactory(Intent i) { return new Rows(getApplicationContext(), i.getIntExtra("id", 0), i.getStringExtra("line")); }

    private static final class Rows implements RemoteViewsFactory {
        private static final String[] NO = {"Ⅰ. ", "Ⅱ. ", "1. ", "2. ", "3. ", "4. "}; private static final int MAX = 200;
        private final Context c; private final int id; private final String line; private Fin f; private List<Fin.Item> items = new ArrayList<>();
        Rows(Context c, int id, String line) { this.c = c; this.id = id; this.line = line == null ? "" : line; }
        @Override public void onCreate() {}
        @Override public void onDataSetChanged() { f = Widget.fin(c); items = f == null || line.isEmpty() ? new ArrayList<>() : f.items.get(line); }
        @Override public void onDestroy() {}
        @Override public int getCount() { return f == null ? 0 : line.isEmpty() ? Fin.LINES.length : Math.max(1, Math.min(MAX, items.size())); }
        private static CharSequence bold(String s, boolean b) { SpannableString t = new SpannableString(s); if (b) t.setSpan(new StyleSpan(Typeface.BOLD), 0, s.length(), 0); return t; }
        @Override public RemoteViews getViewAt(int n) {
            if (f == null) return null;
            if (line.isEmpty()) {
                String k = Fin.LINES[n]; boolean top = n < 2; RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_line); String won = Fin.comma(f.sum.get(k));
                v.setTextViewText(R.id.l_name, bold(NO[n] + Widget.title(k), top)); v.setTextViewText(R.id.l_won, bold(won, top)); int ink = c.getColor(top ? R.color.w_ink : R.color.w_soft); v.setTextColor(R.id.l_name, ink); v.setTextColor(R.id.l_won, ink);
                // 큰 칸에서는 여섯 줄이 높이를 고르게 나눠 갖는다
                int pad = Widget.dp(c, Math.max(8, Math.min(18, ((Widget.height(c, id) - 116) / 6f - 21) / 2))); v.setViewPadding(R.id.l_row, Widget.dp(c, 20), pad, Widget.dp(c, 16), pad);
                v.setContentDescription(R.id.l_row, Widget.title(k) + " " + won + "원, 내역 보기"); v.setOnClickFillInIntent(R.id.l_row, new Intent().putExtra("line", k)); return v;
            }
            RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_item);
            if (items.isEmpty()) { v.setTextViewText(R.id.i_name, "내역 없음"); v.setTextViewText(R.id.i_when, ""); v.setTextViewText(R.id.i_won, ""); return v; }
            if (n >= items.size()) return null; Fin.Item t = items.get(n);
            v.setTextViewText(R.id.i_when, t.when); v.setTextViewText(R.id.i_name, t.name); v.setTextViewText(R.id.i_won, Fin.comma(t.won)); v.setTextColor(R.id.i_won, c.getColor(t.won < 0 ? R.color.w_minus : R.color.w_ink)); return v;
        }
        @Override public RemoteViews getLoadingView() { return null; }
        @Override public int getViewTypeCount() { return 2; }
        @Override public long getItemId(int n) { return n; }
        @Override public boolean hasStableIds() { return false; }
    }
}
