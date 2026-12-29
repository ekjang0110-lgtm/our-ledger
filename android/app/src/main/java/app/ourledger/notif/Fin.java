package app.ourledger.notif;

import org.json.JSONArray;
import org.json.JSONObject;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** 이번 달 수입·쓴 돈·남는 돈. js/calc.js(buildCtx·allowance·cardBill·monthSummary)의 result와 같은 규칙이라, 그쪽을 고치면 여기도 고친다. */
final class Fin {
    static final class Item { final String name, when; final long won; Item(String name, String when, long won) { this.name = name; this.when = when; this.won = won; } }
    /** 화면에 나오는 줄의 순서. */
    static final String[] LINES = {"income", "spent", "fixed", "card", "inst", "bank"};
    private static final Set<String> MOVE = new HashSet<>(java.util.Arrays.asList("급여", "부수입", "이체", "정산입금", "카드대금", "저축", "대출상환", "고정"));

    private static final class Row { String card, use, bill, cat, person, name, day; int k; boolean auto; long later, applied; }

    final String month; final Map<String, List<Item>> items = new HashMap<>(); final Map<String, Long> sum = new HashMap<>(); final long left;
    private final JSONObject w; private final List<Row> rows = new ArrayList<>(); private final List<JSONObject> fc; private final String start;

    private static String s(JSONObject o, String k) { return o == null || o.isNull(k) ? "" : o.optString(k, ""); }
    private static String s(JSONArray a, int i) { return a.isNull(i) ? "" : a.optString(i, ""); }
    private static long n(JSONObject o, String k) { return o == null || o.isNull(k) ? 0 : Math.round(o.optDouble(k, 0)); }
    private static long n(JSONArray a, int i) { return a.isNull(i) ? 0 : Math.round(a.optDouble(i, 0)); }
    private static List<JSONObject> list(JSONObject o, String k) { List<JSONObject> l = new ArrayList<>(); JSONArray a = o.optJSONArray(k); for (int i = 0; a != null && i < a.length(); i++) if (a.optJSONObject(i) != null) l.add(a.optJSONObject(i)); return l; }
    private static int idx(String m) { return Integer.parseInt(m.substring(0, 4)) * 12 + Integer.parseInt(m.substring(5, 7)) - 1; }
    static String addMonth(String m, int n) { int i = idx(m) + n; return i / 12 + "-" + (i % 12 < 9 ? "0" : "") + (i % 12 + 1); }
    private static int diff(String a, String b) { return idx(b) - idx(a); }
    private static boolean live(JSONObject f, String m) { String u = s(f, "until"); return u.isEmpty() || m.compareTo(u) <= 0; }
    private static String md(String d) { return d.length() >= 10 ? d.substring(5, 7) + "/" + d.substring(8, 10) : ""; }
    private static String dayOf(JSONObject o) { String d = s(o, "day"); return d.isEmpty() ? "" : d + "일"; }
    private static String or(String a, String b) { return a.isEmpty() ? b : a; }

    Fin(JSONObject w) {
        this.w = w; month = s(w, "m"); fc = list(w, "fc"); start = or(s(w, "start"), month); String next = addMonth(month, 1);
        Map<String, JSONObject> cards = new HashMap<>(); for (JSONObject c : list(w, "cards")) cards.put(s(c, "name"), c);
        String from = or(s(w, "aif"), "0000-00-00"); JSONArray a = w.optJSONArray("rows");
        for (int i = 0; a != null && i < a.length(); i++) {
            JSONArray t = a.optJSONArray(i); if (t == null || s(t, 0).length() < 10) continue;
            Row r = new Row(); r.day = s(t, 0); r.card = s(t, 1); JSONObject c = cards.get(r.card); r.person = or(s(t, 2), s(c, "person")); r.use = r.day.substring(0, 7); r.cat = s(t, 6); r.name = or(s(t, 12), "이름 없음");
            long ps = n(c, "period_start"), amt = n(t, 5); String due = s(t, 3);
            r.bill = due.isEmpty() ? addMonth(r.use, 1 + (ps > 1 && Integer.parseInt(r.day.substring(8, 10)) >= ps ? 1 : 0)) : due.substring(0, 7);
            r.k = (int) n(t, 4); r.auto = r.k > 1 && r.day.compareTo(from) >= 0 && amt > 0; r.later = r.auto ? amt / r.k : 0; long first = r.auto ? amt - r.later * (r.k - 1) : 0;
            boolean resale = r.cat.equals("리셀"), shared = !t.isNull(10) && t.optBoolean(10); long onnuri = Math.max(0, Math.min(n(t, 9), amt)), sp = n(t, 11);
            long parts = !resale && !r.auto && sp > 1 && amt > 0 ? sp : 0, sLater = parts > 0 ? amt / parts : 0, sFirst = parts > 0 ? amt - sLater * (parts - 1) : 0;
            r.applied = resale ? 0 : (r.auto ? first : parts > 0 ? sFirst : amt) + n(t, 7) - n(t, 8) - (shared ? 0 : onnuri); rows.add(r);
            for (int j = 1; j < parts; j++) { Row x = new Row(); x.day = r.day; x.card = r.card; x.person = r.person; x.use = addMonth(r.use, j); x.bill = r.bill; x.cat = r.cat; x.name = r.name; x.applied = sLater; rows.add(x); }
        }
        List<Item> in = put("income"), fixed = put("fixed"), card = put("card"), inst = put("inst"), bank = put("bank");
        for (JSONObject i : list(w, "inc")) if ((s(i, "from").isEmpty() || s(i, "from").compareTo(month) <= 0) && live(i, month)) in.add(new Item(or(s(i, "name"), "수입"), dayOf(i), n(i, "amount")));
        for (JSONObject b : list(w, "bank")) { String c = s(b, "c"); if (c.equals("부수입")) in.add(new Item(or(s(b, "t"), c), md(s(b, "d")), -n(b, "n"))); else if (!c.isEmpty() && !MOVE.contains(c)) bank.add(new Item(or(s(b, "t"), c), md(s(b, "d")), n(b, "n"))); }
        for (JSONObject f : fc) if (live(f, month)) fixed.add(new Item(or(s(f, "name"), "고정"), dayOf(f), f.optBoolean("allowance") ? allowance(s(f, "person"), month)[0] : n(f, "amount")));
        for (Row r : rows) {
            if (r.use.equals(month)) card.add(new Item(r.name, md(r.day), r.applied));
            int d = diff(r.bill, next); if (r.auto && cards.containsKey(r.card) && d >= 1 && d <= r.k - 1) inst.add(new Item(r.name, (d + 1) + "/" + r.k, r.later));
        }
        for (JSONObject i : list(w, "inst")) { JSONObject ch = i.optJSONObject("charges"); if (cards.containsKey(s(i, "card")) && ch != null) { String f = s(i, "first_month"); inst.add(new Item(or(s(i, "item"), "할부"), f.length() < 7 ? "" : (diff(f, next) + 1) + "/" + n(i, "months"), n(ch, next))); } }
        List<Item> spent = put("spent"); for (String k : new String[]{"fixed", "card", "inst", "bank"}) spent.addAll(items.get(k));
        for (String k : LINES) { List<Item> l = items.get(k); long t = 0; for (int i = l.size() - 1; i >= 0; i--) { t += l.get(i).won; if (l.get(i).won == 0) l.remove(i); } sum.put(k, t); Collections.sort(l, (x, y) -> Long.compare(y.won, x.won)); }
        left = sum.get("income") - sum.get("spent");
    }
    private List<Item> put(String k) { List<Item> l = new ArrayList<>(); items.put(k, l); return l; }

    private long cardCat(String m, String cat, String person) { long t = 0; for (Row r : rows) if (r.use.equals(m) && r.cat.equals(cat) && r.person.equals(person)) t += r.applied; return t; }
    private long budget(String m, String cat) { JSONObject b = w.optJSONObject("budgets"); if (b == null) return 0; JSONObject o = b.optJSONObject("overrides"); o = o == null ? null : o.optJSONObject(m); return o != null && o.has(cat) ? n(o, cat) : n(b.optJSONObject("defaults"), cat); }
    /** 용돈: {이체액, 다음 달로 넘어가는 가불}. */
    private long[] allowance(String p, String m) {
        long base = 0, used = 0, meal = 0, adv = 0, carry = 0; boolean off = true, via = false;
        for (JSONObject f : fc) if (f.optBoolean("allowance") && s(f, "person").equals(p) && live(f, m)) { off = false; base += n(f, "amount"); via |= f.optBoolean("via_card"); }
        if (diff(start, m) >= 0) { String pm = addMonth(m, -1); meal = budget(pm, p + "식대"); if (w.optBoolean("adc", true)) used = cardCat(pm, "용돈", p); adv = cardCat(pm, "용돈가불", p); carry = diff(start, pm) >= 0 ? allowance(p, pm)[1] : 0; }
        long after = Math.max(0, base - (off ? 0 : Math.max(0, used - meal))), due = off ? 0 : adv + carry;
        return new long[]{via ? 0 : Math.max(0, after - due), Math.max(0, due - after)};
    }

    static String comma(long v) { return String.format(java.util.Locale.KOREA, "%,d", v); }
    /** 좁은 칸용: 203만, 9,800원. */
    static String man(long v) { return Math.abs(v) >= 10000 ? comma(Math.round(v / 10000.0)) + "만" : comma(v) + "원"; }
}
