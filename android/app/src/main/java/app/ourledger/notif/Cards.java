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
            new Card("kb", "KB국민", "KB국민카드", "KB Pay 앱 알림", 0xFFE2B23C, true),
            new Card("samsung", "삼성", "삼성카드", "결제 문자 알림", 0xFF2F4FA3, true),
            new Card("hyundai", "현대", "현대카드", "현대카드 앱 알림", 0xFF2B2D2C, false)};
    static final String DEFAULT_ON = "lotte,kb,samsung";

    static final class Pay { String shop = "", amount = ""; boolean cancel; }

    private static final Pattern SAMSUNG = Pattern.compile("삼성\\d{4}(?:해외)?(승인|취소)");
    private static final Pattern LOTTE = Pattern.compile("^([0-9,]+)원\\s*(승인|취소)");
    private static final Pattern KB = Pattern.compile("KB국민카드\\S*?(승인|취소)\\s+\\S+\\s+([0-9,]+)원\\s+(?:일시불|\\d+개월)\\s+\\d{1,2}/\\d{1,2}\\s+\\d{1,2}:\\d{2}\\s+(.+?)(?:\\s+누적.*)?$");
    private static final Pattern WON = Pattern.compile("([0-9,]+)원");
    private static final Pattern AFTER_TIME = Pattern.compile("\\d{1,2}/\\d{1,2}\\s+\\d{1,2}:\\d{2}\\s*(.*)$");

    private Cards() {}

    static Card byId(String id) { for (Card c : ALL) if (c.id.equals(id)) return c; return null; }

    /** 이 알림이 어느 카드 것인지. 카드 앱은 앱 이름으로, 삼성카드는 문자 내용으로 가린다. 해당 없으면 null. */
    static String match(String app, String big, String text) {
        String a = app.replaceAll("\\s", "");
        if (a.equals("롯데카드")) return "lotte";
        if (a.equalsIgnoreCase("KBPay")) return "kb";
        if (a.equals("현대카드")) return "hyundai";
        return SAMSUNG.matcher(big).find() || SAMSUNG.matcher(text).find() ? "samsung" : null;
    }

    /** 결제·취소 알림이면 가게와 금액, 아니면(광고·안내, 아직 못 읽는 형식) null. */
    static Pay parse(String card, String title, String big, String text) {
        String flat = big.replaceAll("\\s+", " ").trim(); Pay p = new Pay(); Matcher m;
        if (card.equals("lotte")) {
            m = LOTTE.matcher(flat); if (!m.find()) return null;
            p.amount = m.group(1); p.cancel = m.group(2).equals("취소"); p.shop = title;
        } else if (card.equals("kb")) {
            m = KB.matcher(flat); if (!m.find()) return null;
            p.cancel = m.group(1).equals("취소"); p.amount = m.group(2); p.shop = m.group(3).trim();
        } else if (card.equals("samsung")) {
            if (!SAMSUNG.matcher(flat).find()) flat = text.replaceAll("\\s+", " ").trim();
            m = SAMSUNG.matcher(flat); if (!m.find()) return null;
            p.cancel = m.group(1).equals("취소");
            m = WON.matcher(flat); p.amount = m.find() ? m.group(1) : "해외 결제";
            m = AFTER_TIME.matcher(flat); if (m.find()) p.shop = m.group(1).replaceAll("\\s*누적.*$", "").trim();
        } else return null;
        return p;
    }
}
