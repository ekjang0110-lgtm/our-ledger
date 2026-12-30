package app.ourledger.notif;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** 읽는 카드 목록과 알림 해석. 안드로이드 기능을 쓰지 않는 순수 함수라 따로 시험할 수 있다. 형식은 서버 ledger_notif_apply와 맞춘다. */
final class Cards {
    static final class Card {
        final String id, name, full, from; final int color; final boolean ready;
        Card(String id, String name, String full, String from, int color, boolean ready) { this.id = id; this.name = name; this.full = full; this.from = from; this.color = color; this.ready = ready; }
    }
    /** ready=false: 서버가 아직 못 읽는 카드(알림 형식만 모은다). */
    static final Card[] ALL = {
            new Card("lotte", "롯데", "롯데카드", "롯데카드 앱 알림", 0xFFB8443A, true),
            new Card("kb", "KB국민", "KB국민카드", "KB Pay 앱 알림, 결제 문자", 0xFFE2B23C, true),
            new Card("samsung", "삼성", "삼성카드", "결제 문자 알림", 0xFF2F4FA3, true),
            new Card("toss", "모임통장", "토스 모임통장", "토스 앱 입출금 알림", 0xFF2F7DE1, true),
            new Card("hyundai", "현대", "현대카드", "현대카드 앱 알림, 결제 문자", 0xFF2B2D2C, true)};
    static final String DEFAULT_ON = "lotte,kb,samsung,toss,hyundai";

    static final class Pay { String shop = "", amount = ""; boolean cancel; }

    private static final Pattern SAMSUNG = Pattern.compile("삼성\\d{4}(?:해외)?(승인|취소)");
    private static final Pattern LOTTE = Pattern.compile("^([0-9,]+)원\\s*(승인|취소)");
    private static final Pattern KB = Pattern.compile("KB국민카드\\S*?(승인|취소)\\s+\\S+\\s+([0-9,]+)원\\s+(?:일시불|\\d+개월)\\s+\\d{1,2}/\\d{1,2}\\s+\\d{1,2}:\\d{2}\\s+(.+?)(?:\\s+누적.*)?$");
    private static final Pattern KB_SMS = Pattern.compile("KB국민카드\\d{4}\\s*([^0-9]*)([0-9,]+)\\s*원\\s*\\(?(?:일시불|\\d+개월)\\)?\\s*(.+?)\\s*고객명");
    private static final Pattern KB_SMS_HEAD = Pattern.compile("KB국민카드\\d{4}");
    private static final Pattern HYUNDAI_HEAD = Pattern.compile("(?:^|\\n|\\])\\s*현대(?:카드)?\\s[^\\n]{0,20}(?:승인|취소)");
    private static final Pattern HYUNDAI = Pattern.compile("^(.*?)(?:([0-9,]+)\\s*원\\s*(?:일시불|\\d+개월)?|\\b([A-Z]{3})\\s*([0-9][0-9.,]*))\\s*\\d{1,2}/\\d{1,2}\\s+\\d{1,2}:\\d{2}\\s+(.+)$");
    private static final Pattern TOSS = Pattern.compile("([0-9][0-9,]*)원\\s*(입금|출금|자동이체|송금|이체)\\s*\\|\\s*(.+?)\\s*(?:→|->)\\s*(.+)$");
    private static final Pattern MEMO = Pattern.compile("\\s\\(([^()]+)\\)?$");
    private static final Pattern WON = Pattern.compile("([0-9,]+)원");
    private static final Pattern AFTER_TIME = Pattern.compile("\\d{1,2}/\\d{1,2}\\s+\\d{1,2}:\\d{2}\\s*(.*)$");

    private Cards() {}

    static Card byId(String id) { for (Card c : ALL) if (c.id.equals(id)) return c; return null; }

    /** 이 알림이 어느 카드·통장 것인지. 카드 앱은 앱 이름으로, 문자는 내용으로 가린다. 토스는 모임통장 알림만(개인 통장·광고·내일 예고는 버림). 해당 없으면 null. */
    static String match(String app, String title, String big, String text, String tossApp) {
        String a = app.replaceAll("\\s", "");
        if (a.equals("롯데카드")) return "lotte";
        if (a.equalsIgnoreCase("KBPay")) return "kb";
        if (a.equals("현대카드")) return "hyundai";
        if (a.equals(tossApp) && (title + big + text).contains("모임")) return title.startsWith("내일은") || big.startsWith("내일은") ? null : "toss";
        if (KB_SMS_HEAD.matcher(big).find() || KB_SMS_HEAD.matcher(text).find()) return "kb";
        if (HYUNDAI_HEAD.matcher(big).find() || HYUNDAI_HEAD.matcher(text).find()) return "hyundai";
        return SAMSUNG.matcher(big).find() || SAMSUNG.matcher(text).find() ? "samsung" : null;
    }

    /** 결제·취소 문구인지. 거절된 결제는 넣지 않는다. */
    private static boolean paid(String s) { return (s.contains("승인") || s.contains("취소")) && !s.contains("거절") && !s.contains("불가") && !s.contains("실패"); }

    /** 결제·취소 알림이면 가게와 금액, 아니면(광고·안내, 아직 못 읽는 형식) null. */
    static Pay parse(String card, String title, String big, String text) {
        String flat = big.replaceAll("\\s+", " ").trim(); Pay p = new Pay(); Matcher m;
        if (card.equals("lotte")) {
            m = LOTTE.matcher(flat); if (!m.find()) return null;
            p.amount = m.group(1); p.cancel = m.group(2).equals("취소"); p.shop = title;
        } else if (card.equals("kb")) {
            m = KB.matcher(flat);
            if (!m.find()) {
                if (!KB_SMS_HEAD.matcher(flat).find()) flat = text.replaceAll("\\s+", " ").trim();
                m = KB_SMS.matcher(flat); if (!m.find() || !paid(m.group(1))) return null;
                p.cancel = m.group(1).contains("취소"); p.amount = m.group(2); p.shop = m.group(3).trim(); return p;
            }
            p.cancel = m.group(1).equals("취소"); p.amount = m.group(2); p.shop = m.group(3).trim();
        } else if (card.equals("samsung")) {
            if (!SAMSUNG.matcher(flat).find()) flat = text.replaceAll("\\s+", " ").trim();
            m = SAMSUNG.matcher(flat); if (!m.find()) return null;
            p.cancel = m.group(1).equals("취소");
            m = WON.matcher(flat); p.amount = m.find() ? m.group(1) : "해외 결제";
            m = AFTER_TIME.matcher(flat); if (m.find()) p.shop = m.group(1).replaceAll("\\s*누적.*$", "").trim();
        } else if (card.equals("hyundai")) {
            if (!flat.contains("승인") && !flat.contains("취소")) flat = title + " " + flat;
            m = HYUNDAI.matcher(flat.replaceAll("\\s*누적\\s*[0-9,]+\\s*원.*$", "")); if (!m.find() || !paid(m.group(1))) return null;
            p.cancel = m.group(1).contains("취소"); p.amount = m.group(2) != null ? m.group(2) : m.group(3) + " " + m.group(4); p.shop = m.group(5).trim();
        } else if (card.equals("toss")) {
            m = TOSS.matcher(title.replaceAll("\\s+", " ").trim() + " | " + flat); if (!m.find()) return null;
            boolean in = m.group(2).equals("입금"); if (!m.group(in ? 4 : 3).contains("모임")) return null;
            p.amount = (in ? "+" : "-") + m.group(1); p.shop = m.group(in ? 3 : 4).trim();
            if (m.group(2).equals("자동이체")) { m = MEMO.matcher(p.shop); if (m.find()) p.shop = m.group(1).trim(); }
        } else return null;
        return p;
    }
}
