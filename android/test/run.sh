#!/bin/bash
# 가상 폰에서 설치 → 로그인 연결 → 권한 → 결제 알림 → 전송까지 확인하고 화면을 찍는다.
O=out; mkdir -p $O; P=app.ourledger; export LOG=$PWD/$O/server.log; : > "$LOG"
python3 android/test/mock.py >/dev/null 2>&1 </dev/null & MOCK=$!
sleep 2
shot() { adb exec-out screencap -p > $O/$1.png; }
tap() { timeout 40 adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; adb pull -q /sdcard/u.xml $O/u.xml >/dev/null; python3 - "$1" <<'PY'
import re,sys,subprocess
x=open('out/u.xml',encoding='utf8').read()
for m in re.finditer(r'<node[^>]*>',x):
    n=m.group(0)
    if re.search(r'(text|content-desc)="[^"]*'+re.escape(sys.argv[1]),n):
        a=list(map(int,re.findall(r'\d+',re.search(r'bounds="([^"]*)"',n).group(1)))); subprocess.run(['adb','shell','input','tap',str((a[0]+a[2])//2),str((a[1]+a[3])//2)]); print('tap',sys.argv[1]); break
else: print('NOT FOUND',sys.argv[1])
PY
sleep 2; }
adb install -r android/app/build/outputs/apk/release/app-release.apk
adb wait-for-device; for i in $(seq 1 40); do adb shell 'echo -e "GET /our-ledger/index.html HTTP/1.0\r\n\r\n" | nc -w 2 10.0.2.2 8790' | grep -q '200 OK' && break; sleep 2; done; echo "net wait $i"; sleep 5
adb logcat -c; adb shell am start -W -n $P/app.ourledger.notif.WebActivity; sleep 25; shot 1_setup
adb shell cmd notification allow_listener $P/app.ourledger.notif.NotifService; adb shell dumpsys deviceidle whitelist +$P; sleep 2
adb shell input keyevent HOME; sleep 1; adb shell monkey -p $P -c android.intent.category.LAUNCHER 1; sleep 3; shot 2_step3
tap "연결 시험 보내기"; sleep 3; shot 3_done; adb shell input keyevent BACK; sleep 1; shot 4_empty
adb shell "cmd notification post -t 카드 a1 '[Web발신] 삼성1234승인 테*트 12,300원 일시불 12/28 18:11 예시상점 누적100,000원'"; sleep 4
adb shell "cmd notification post -t 카드 a2 '[Web발신] 삼성1234취소 테*트 5,000원 일시불 12/28 18:20 예시카페'"; sleep 3
adb shell "cmd notification post -t KB국민카드 k1 '[Web발신] KB국민카드1234 승인 32,000 원(일시불) 예시배달 고객명 홍*동님 승인시각 12/30 19:36 누적 100,000원'"; sleep 3
adb shell "cmd notification post -t 현대카드 h1 '[Web발신] 현대 ZERO 해외승인 홍*동 USD 1.20 12/17 13:44 PAYPAL*EXAMPLE'"; sleep 3
adb shell "cmd notification post -t 광고 a3 '카드와 무관한 알림'"; sleep 2
adb shell "cmd notification post -t '123,000원 입금' b1 '홍길동 → 내 급여통장 모임통장'"; sleep 2
adb shell "cmd notification post -t '입출금' b2 '1,000원 출금 | 내 급여통장 모임통장 → 김예시'"; sleep 2
adb shell "cmd notification post -t '60,000원 자동이체' b3 '내 토스뱅크 모임통장 → 황예시(예시관리 (예시빌 관리비)'"; sleep 2
adb shell "cmd notification post -t '내일은 급여통장 모임통장에서 60,000원 나가는 날' b4 '잔액을 확인해보세요'"; adb shell "cmd notification post -t '9,000원 입금' b5 '개인 → 내 토스뱅크 통장'"; sleep 3; shot 5_main
tap "읽는 카드 바꾸기"; tap "현대카드"; shot 6_cards; adb shell input keyevent BACK; sleep 1; shot 6b_main
adb shell svc wifi disable; adb shell svc data disable; sleep 4
adb shell "cmd notification post -t 카드 a4 '[Web발신] 삼성1234승인 테*트 7,700원 일시불 12/28 18:30 끊김상점'"; sleep 22; shot 6c_offline
adb shell svc wifi enable; adb shell svc data enable; sleep 12; tap "지금 다시 보내기"; sleep 3; shot 6d_sent
adb shell cmd notification disallow_listener $P/app.ourledger.notif.NotifService; sleep 1; adb shell input keyevent BACK; sleep 4; shot 7_home_warn
adb shell input tap 540 460; sleep 2; shot 8_problem; adb shell input keyevent BACK; sleep 2
# 홈 화면 위젯: 추가 → 손익 → 카드 내역 → 뒤로 → 새 결제 알림 뒤 자동 갱신 → 어두운 화면 → 작은 위젯
adb shell cmd notification allow_listener $P/app.ourledger.notif.NotifService; sleep 1
alerts() { adb shell am start -n $P/app.ourledger.notif.WebActivity; sleep 8; tap "더보기"; tap "카드 알림"; sleep 2; shot w0_more; adb shell input swipe 500 1900 500 300 200; adb shell input swipe 500 1900 500 300 200; sleep 1; }
alerts; shot w0_menu; tap "크게 추가"; sleep 2; shot w1_pin; tap "Add to home"; sleep 2; adb shell input keyevent HOME; sleep 6; shot w2_home
tap "카드 "; sleep 2; shot w3_card; tap "돌아가기"; sleep 1; tap "쓴 돈"; sleep 2; shot w4_spent; tap "돌아가기"; sleep 1
tap "재무상태표"; sleep 3; shot w4a_sheet; tap "보증금 중"; sleep 2; shot w4b_detail; tap "돌아가기"; sleep 1; tap "신용"; sleep 2; shot w4c_loan; tap "돌아가기"; sleep 1
tap "$(date +%-m -d "$(date +%Y-%m-01) +1 month")월 말 예상"; sleep 3; shot w4d_cash; tap "고정지출 묶음"; sleep 2; shot w4e_fixed; tap "돌아가기"; sleep 1
echo '--- before new payment' >> "$LOG"; adb shell "cmd notification post -t 카드 a9 '[Web발신] 삼성1234승인 테*트 12,300원 일시불 12/29 11:00 새결제'"; sleep 7; shot w5_after
adb shell cmd uimode night yes; sleep 5; adb shell input swipe 900 1200 100 1200 150; sleep 2; shot w6_dark; tap "재무상태표"; sleep 2; shot w6b_dark_sheet; tap "손익계산서"; sleep 2; adb shell cmd uimode night no; sleep 2
tap "새로고침"; sleep 3; shot w7_sync
alerts; tap "작게 추가"; sleep 2; tap "Add to home"; sleep 2; adb shell input keyevent HOME; sleep 5; shot w8_small; adb shell input swipe 900 1200 100 1200 150; sleep 2; shot w9_small
adb shell am force-stop $P; adb shell am start -n $P/app.ourledger.notif.WebActivity; sleep 10; shot 9_restart
adb logcat -d | grep -iE "AndroidRuntime|FATAL|LedgerNotif|chromium.*(Uncaught|ERROR)" | tail -40 > $O/logcat.txt; rm -f $O/u.xml; cat $O/server.log $O/logcat.txt; kill $MOCK; exit 0
