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

/** 이번 달 손익(monthSummary().result), 다음 달 말까지의 현금 예상(cashPlan), 재무상태표. js/calc.js와 같은 규칙이라, 그쪽을 고치면 여기도 고친다. */
final class Fin {
    static final class Item { final String name, when; final long won; Item(String name, String when, long won) { this.name = name; this.when = when; this.won = won; } }
    /** 화면에 나오는 줄의 순서. */
    static final String[] LINES = {"income", "spent", "fixed", "card", "inst", "bank"};
    private static final Set<String> MOVE = new HashSet<>(java.util.Arrays.asList("급여", "부수입", "이체", "정산입금", "카드대금", "저축", "대출상환", "고정"));

    private static final class Row { String card, use, bill, cat, person, name, day, label, apr; int k; boolean auto, part; long first, later, applied, billAmt, prepaid; }
    /** 현금 예상 한 줄. won은 들어오면 +, 나가면 −. */
    static final class Step { String month, when, name, person = "", kind, key = ""; int day; long won, bal; }
    /** 재무상태표 한 줄: 지금, 다음 달 말. head = 자산·부채 제목 줄. */
    static final class Pair { final String key, name; final long now, end; final boolean head; Pair(String key, String name, long now, long end, boolean head) { this.key = key; this.name = name; this.now = now; this.end = end; this.head = head; } }

    final String month; final Map<String, List<Item>> items = new HashMap<>(); final Map<String, Long> sum = new HashMap<>(); final long left;
    final String next, today; final List<Step> steps = new ArrayList<>(); final List<Pair> sheet = new ArrayList<>(); final Map<String, String> names = new HashMap<>();
    /** 서버가 새 자료(3.3용)를 주는지, 자산이 입력돼 있는지. */
    final boolean more, assets; long cash, end, low, net, netEnd; String lowWhen = "";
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
        this.w = w; month = s(w, "m"); fc = list(w, "fc"); start = or(s(w, "start"), month); next = addMonth(month, 1); today = s(w, "today"); more = w.has("bal") && today.length() == 10; assets = !list(w, "assets").isEmpty();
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
            r.first = first; r.label = s(t, 13); r.prepaid = Math.max(0, Math.min(n(t, 14), amt - onnuri)); r.apr = s(t, 15); r.billAmt = amt - onnuri;
            r.applied = resale ? 0 : (r.auto ? first : parts > 0 ? sFirst : amt) + n(t, 7) - n(t, 8) - (shared ? 0 : onnuri); rows.add(r);
            for (int j = 1; j < parts; j++) { Row x = new Row(); x.day = r.day; x.card = r.card; x.person = r.person; x.use = addMonth(r.use, j); x.bill = r.bill; x.cat = r.cat; x.name = r.name; x.applied = sLater; x.part = true; x.label = r.label; x.apr = ""; rows.add(x); }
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
        if (more) { forecast(); balance(); }
    }

    // ---------- 다음 달 말까지의 현금 예상 (calc.js cashFlow·cashPlan)
    private static final String MAIN = "모임통장";
    private static int days(String m) { return java.time.YearMonth.parse(m).lengthOfMonth(); }
    private boolean active(JSONObject i, String m) { return (s(i, "from").isEmpty() || s(i, "from").compareTo(m) <= 0) && live(i, m); }
    private List<JSONObject> incomes(String m) { List<JSONObject> l = new ArrayList<>(); for (JSONObject i : list(w, "inc")) if (active(i, m) && s(i, "account").equals(MAIN) && n(i, "amount") != 0) l.add(i); return l; }
    private boolean hasEarly(String m) { for (JSONObject i : list(w, "inc")) if (active(i, m) && i.optBoolean("early") && s(i, "account").equals(MAIN)) return true; return false; }
    private List<JSONArray> arrays(String k) { List<JSONArray> l = new ArrayList<>(); JSONArray a = w.optJSONArray(k); for (int i = 0; a != null && i < a.length(); i++) if (a.optJSONArray(i) != null) l.add(a.optJSONArray(i)); return l; }
    private static boolean lateSalary(JSONArray b) { return s(b, 3).equals("급여") && n(b, 1) > 0 && Integer.parseInt(s(b, 0).substring(8, 10)) >= 25; }

    /** 카드 청구액 {최종(명세서가 있으면 그 금액), 계산값}. */
    private long[] bill(String m, String card) {
        long t = 0;
        for (Row r : rows) {
            if (r.part || !r.card.equals(card)) continue; int d = diff(r.bill, m);
            if (d == 0) t += (r.k <= 1 ? r.billAmt : 0) - r.prepaid + (r.auto ? r.first : 0);
            else if (r.auto && d >= 1 && d <= r.k - 1 && !paidOff(r, m)) t += r.later;
        }
        for (JSONObject i : list(w, "inst")) if (s(i, "card").equals(card)) t += n(i.optJSONObject("charges"), m);
        for (JSONArray b : arrays("bills")) if (s(b, 0).equals(m) && s(b, 1).equals(card)) return new long[]{n(b, 2), t};
        return new long[]{t, t};
    }
    private boolean paidOff(Row r, String m) { for (JSONObject x : list(w, "paid")) if (s(x, "card").equals(r.card) && s(x, "approval_no").equals(r.apr) && s(x, "used_date").equals(r.day) && m.compareTo(s(x, "last_bill")) > 0) return true; return false; }

    /** 이번 달에 카드로 더 쓸 것으로 보는 돈: 남은 예산 + 아직 결제 전인 카드 고정지출. */
    private long remain() {
        Set<String> people = new HashSet<>(), cats = new HashSet<>(); long t = 0; for (JSONObject f : fc) if (f.optBoolean("allowance") && live(f, month)) people.add(s(f, "person"));
        JSONObject b = w.optJSONObject("budgets"); keys(b == null ? null : b.optJSONObject("defaults"), cats); JSONObject o = b == null ? null : b.optJSONObject("overrides");
        if (o != null) for (java.util.Iterator<String> i = o.keys(); i.hasNext(); ) keys(o.optJSONObject(i.next()), cats);
        for (String p : people) cats.remove(p + "식대");
        for (String c : cats) { long used = 0; for (Row r : rows) if (r.use.equals(month) && r.cat.equals(c)) used += r.applied; for (JSONObject x : list(w, "bank")) if (s(x, "c").equals(c)) used += n(x, "n"); t += Math.max(0, budget(month, c) - used); }
        for (String p : people) { boolean via = false; for (JSONObject f : fc) if (f.optBoolean("allowance") && s(f, "person").equals(p) && live(f, month)) via |= f.optBoolean("via_card"); t += Math.max(0, budget(month, p + "식대") + (via ? allowance(p, month)[2] : 0) - cardCat(month, "용돈", p)); }
        for (JSONObject f : list(w, "fxc")) { long used = 0; for (Row r : rows) if (r.use.equals(month) && r.label.equals(s(f, "name"))) used += r.applied; if (used == 0) t += n(f, "budget"); }
        return t;
    }
    private static void keys(JSONObject o, Set<String> to) { if (o != null) for (java.util.Iterator<String> i = o.keys(); i.hasNext(); ) to.add(i.next()); }

    private Step step(String m, int day, String name, String person, String kind, long won) { Step x = new Step(); x.month = m; x.day = Math.min(Math.max(1, day), days(m)); x.when = Integer.parseInt(m.substring(5)) + "/" + x.day; x.name = name; x.person = person; x.kind = kind; x.won = won; return x; }
    private static int or(long v, int d) { return v == 0 ? d : (int) v; }
    private List<Step> plan(String m) {
        List<Step> l = new ArrayList<>(); JSONObject flow = w.optJSONObject("flow"); int fixedDay = or(n(flow, "fixed_day"), 2), cardDay = or(n(flow, "card_day"), 10); String prev = addMonth(m, -1);
        boolean carried = false; if (hasEarly(m)) for (JSONArray b : arrays("main")) carried |= s(b, 0).startsWith(prev) && lateSalary(b);
        Set<String> keeps = new HashSet<>();
        for (JSONObject i : incomes(m)) {
            long in = n(i, "deposit") != 0 ? n(i, "deposit") : n(i, "amount");
            if (!i.optBoolean("early")) l.add(step(m, (int) n(i, "day"), s(i, "name"), s(i, "person"), "income", in));
            else if (!carried) { Step x = step(m, 1, s(i, "name"), s(i, "person"), "income", in); x.when = "월말"; l.add(x); }
        }
        for (JSONObject i : list(w, "inc")) if (active(i, m) && n(i, "deposit") != 0 && n(i, "deposit") < n(i, "amount")) keeps.add(s(i, "person") + " 개인통장");
        long lump = 0; List<Item> parts = new ArrayList<>(); List<Step> own = new ArrayList<>(), allow = new ArrayList<>();
        for (JSONObject f : fc) {
            if (!live(f, m)) continue; boolean al = f.optBoolean("allowance"); String acc = s(f, "account"); long won = al ? allowance(s(f, "person"), m)[0] : n(f, "amount"); if (won == 0) continue;
            if (al) { if (!acc.equals("현금")) allow.add(step(m, or(n(f, "day"), cardDay), s(f, "name"), s(f, "person"), "allow", -won)); }
            else if (acc.equals(MAIN)) own.add(step(m, (int) n(f, "day"), s(f, "name"), s(f, "person"), "fixed", -won));
            else if (!acc.equals("현금") && !keeps.contains(acc)) { lump += won; parts.add(new Item(s(f, "name"), "", won)); }
        }
        if (!parts.isEmpty()) { Step x = step(m, fixedDay, "고정지출 묶음", "", "fixed", -lump); x.key = "p:" + m + ":fixed"; detail(x.key, x.name, parts); l.add(x); }
        l.addAll(own); l.addAll(allow);
        Map<String, List<Item>> by = new java.util.LinkedHashMap<>();
        for (JSONObject c : list(w, "cards")) { long f = bill(m, s(c, "name"))[0]; if (f == 0) continue; String p = s(c, "person"); if (!by.containsKey(p)) by.put(p, new ArrayList<>()); by.get(p).add(new Item(s(c, "name"), or(n(c, "pay_day"), 1) + "일", f)); }
        for (Map.Entry<String, List<Item>> e : by.entrySet()) { long t = 0; for (Item i : e.getValue()) t += i.won; Step x = step(m, cardDay, e.getKey() + " 카드값", e.getKey(), "card", -t); x.key = "p:" + m + ":" + e.getKey(); detail(x.key, x.name, e.getValue()); l.add(x); }
        if (prev.compareTo(month) >= 0) { long r = remain(); if (r > 0) l.add(step(m, cardDay, Integer.parseInt(prev.substring(5)) + "월에 아직 결제 안 된 카드 예상분", "공동", "rest", -r)); }
        Collections.sort(l, (x, y) -> x.day != y.day ? x.day - y.day : Long.compare(Math.max(0, y.won), Math.max(0, x.won))); return l;
    }
    private void detail(String key, String name, List<Item> l) { long t = 0; List<Item> o = new ArrayList<>(); for (Item i : l) { t += i.won; if (i.won != 0) o.add(i); } Collections.sort(o, (x, y) -> Long.compare(y.won, x.won)); items.put(key, o); sum.put(key, t); names.put(key, name); }

    private void forecast() {
        cash = n(w.optJSONObject("bal"), MAIN); boolean early = hasEarly(month); String last = "", synced = s(w.optJSONObject("sync"), "synced"); List<JSONArray> acts = new ArrayList<>();
        for (JSONArray b : arrays("main")) if (s(b, 0).startsWith(month) && !(early && lateSalary(b))) { acts.add(b); if (s(b, 0).compareTo(last) > 0) last = s(b, 0); }
        String covered = synced.startsWith(month) && synced.compareTo(last) > 0 ? synced : last; int day = covered.isEmpty() ? 0 : Integer.parseInt(covered.substring(8, 10));
        List<JSONArray> end1 = new ArrayList<>(); boolean pending = false; for (JSONArray b : acts) if (s(b, 0).equals(covered)) { end1.add(b); pending |= s(b, 5).equals("notif"); }
        boolean partial = pending && !(!synced.isEmpty() && synced.compareTo(covered) >= 0);
        for (Step x : plan(month)) if (x.day > day || partial && x.day == day && !happened(x, end1)) steps.add(x);
        steps.addAll(plan(next)); long b = cash; low = cash;
        for (Step x : steps) { b += x.won; x.bal = b; if (b < low) { low = b; lowWhen = x.when; } } end = b;
    }
    private static boolean happened(Step x, List<JSONArray> day) {
        for (JSONArray b : day) { long in = n(b, 1), out = n(b, 2); String c = s(b, 3), t = s(b, 4);
            if (x.won > 0 ? in > 0 && (in == x.won || c.equals("급여") && t.contains(x.person)) : out > 0 && (out == -x.won || x.kind.equals("card") && c.equals("카드대금") && t.contains(x.person))) return true; }
        return false;
    }

    // ---------- 재무상태표: 지금 / 다음 달 말. 다음 달에 새로 쓸 카드값은 넣지 않는다
    private static final String[] KINDS = {"전세대출", "신용·담보대출", "보증금 중 돌려줄 돈", "가족 차입"};
    /** js/app.js viewLoans의 kindOf와 같은 규칙. */
    static String loanKind(String name) { return name.contains("보증금") ? KINDS[2] : name.matches(".*(버팀목|전세).*") ? KINDS[0] : name.matches(".*(어머님|아버님|가족|부모|본가).*") ? KINDS[3] : KINDS[1]; }
    static long loanBalance(JSONObject l, String m) { long b = n(l, "balance"); String base = s(l, "base_month"); JSONObject p = l.optJSONObject("plan"); if (p != null) for (java.util.Iterator<String> i = p.keys(); i.hasNext(); ) { String k = i.next(); if (k.compareTo(base) > 0 && k.compareTo(m) <= 0) b -= n(p, k); } return Math.max(0, b); }
    private void balance() {
        List<Pair> a = new ArrayList<>(), d = new ArrayList<>(); a.add(new Pair("", MAIN, cash, end, false));
        JSONObject bal = w.optJSONObject("bal"); List<Item> l = new ArrayList<>(); long t = 0; for (java.util.Iterator<String> i = bal.keys(); i.hasNext(); ) { String k = i.next(); if (!k.equals(MAIN)) { t += n(bal, k); l.add(new Item(k, "", n(bal, k))); } }
        if (t != 0) add(a, "b:cash", "다른 통장·현금", l);
        l = new ArrayList<>(); for (JSONArray x : arrays("wait")) l.add(new Item(or(s(x, 1), "정산"), md(s(x, 0)), n(x, 2))); if (!l.isEmpty()) add(a, "b:wait", "정산 받을 돈", l);
        java.util.LinkedHashMap<String, List<Item>> kinds = new java.util.LinkedHashMap<>(); for (String k : new String[]{"적금·예금", "전세보증금"}) kinds.put(k, new ArrayList<>());
        for (JSONObject x : list(w, "assets")) { String k = kinds.containsKey(s(x, "kind")) ? s(x, "kind") : "기타 자산"; if (!kinds.containsKey(k)) kinds.put(k, new ArrayList<>()); kinds.get(k).add(new Item(s(x, "name"), "", n(x, "amount"))); }
        for (Map.Entry<String, List<Item>> e : kinds.entrySet()) if (!e.getValue().isEmpty()) add(a, "b:" + e.getKey(), e.getKey(), e.getValue());

        l = new ArrayList<>(); boolean due = false; for (Step x : steps) if (x.kind.equals("card")) { due |= x.month.equals(month); for (Item i : items.get(x.key)) l.add(new Item(i.name, Integer.parseInt(x.month.substring(5)) + "월", i.won)); }
        if (!l.isEmpty()) { String k = due ? "앞으로 낼 카드값" : Integer.parseInt(next.substring(5)) + "월에 낼 카드값"; detail("b:card", k, l); d.add(new Pair("b:card", k, sum.get("b:card"), 0, false)); }
        l = new ArrayList<>(); for (JSONObject c : list(w, "cards")) { t = 0; for (int j = 1; j <= 60; j++) t += bill(addMonth(next, j), s(c, "name"))[1]; if (t != 0) l.add(new Item(s(c, "name"), "", t)); } if (!l.isEmpty()) add(d, "b:inst", "남은 할부", l);
        int dd = Integer.parseInt(today.substring(8, 10));
        for (String k : KINDS) { l = new ArrayList<>(); long e = 0; for (JSONObject x : list(w, "loans")) if (loanKind(s(x, "name")).equals(k)) { l.add(new Item(s(x, "name"), dayOf(x).equals("0일") ? "" : dayOf(x), loanBalance(x, dd >= n(x, "day") ? month : addMonth(month, -1)))); e += loanBalance(x, next); }
            if (!l.isEmpty()) { detail("b:" + k, k, l); d.add(new Pair("b:" + k, k, sum.get("b:" + k), e, false)); } }
        long an = 0, ae = 0, dn = 0, de = 0; for (Pair p : a) { an += p.now; ae += p.end; } for (Pair p : d) { dn += p.now; de += p.end; }
        sheet.add(new Pair("", "Ⅰ. 자산", an, ae, true)); sheet.addAll(a); sheet.add(new Pair("", "Ⅱ. 부채", dn, de, true)); sheet.addAll(d); net = an - dn; netEnd = ae - de;
    }
    private void add(List<Pair> to, String key, String name, List<Item> l) { detail(key, name, l); to.add(new Pair(key, name, sum.get(key), sum.get(key), false)); }
    private List<Item> put(String k) { List<Item> l = new ArrayList<>(); items.put(k, l); return l; }

    private long cardCat(String m, String cat, String person) { long t = 0; for (Row r : rows) if (r.use.equals(m) && r.cat.equals(cat) && r.person.equals(person)) t += r.applied; return t; }
    private long budget(String m, String cat) { JSONObject b = w.optJSONObject("budgets"); if (b == null) return 0; JSONObject o = b.optJSONObject("overrides"); o = o == null ? null : o.optJSONObject(m); return o != null && o.has(cat) ? n(o, cat) : n(b.optJSONObject("defaults"), cat); }
    /** 용돈: {이체액, 다음 달로 넘어가는 가불, 카드로 쓰는 용돈까지 친 지급액}. */
    private long[] allowance(String p, String m) {
        long base = 0, used = 0, meal = 0, adv = 0, carry = 0; boolean off = true, via = false;
        for (JSONObject f : fc) if (f.optBoolean("allowance") && s(f, "person").equals(p) && live(f, m)) { off = false; base += n(f, "amount"); via |= f.optBoolean("via_card"); }
        if (diff(start, m) >= 0) { String pm = addMonth(m, -1); meal = budget(pm, p + "식대"); if (w.optBoolean("adc", true)) used = cardCat(pm, "용돈", p); adv = cardCat(pm, "용돈가불", p); carry = diff(start, pm) >= 0 ? allowance(p, pm)[1] : 0; }
        long after = Math.max(0, base - (off ? 0 : Math.max(0, used - meal))), due = off ? 0 : adv + carry;
        long pay = Math.max(0, after - due); return new long[]{via ? 0 : pay, Math.max(0, due - after), pay};
    }

    static String comma(long v) { return String.format(java.util.Locale.KOREA, "%,d", v); }
    /** 좁은 칸용: 203만, 9,800원. */
    static String man(long v) { return Math.abs(v) >= 10000 ? comma(Math.round(v / 10000.0)) + "만" : comma(v) + "원"; }
}
