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
adb shell am force-stop $P; adb shell am start -n $P/app.ourledger.notif.WebActivity; sleep 10; shot 9_restart
adb logcat -d | grep -iE "AndroidRuntime|FATAL|LedgerNotif|chromium.*(Uncaught|ERROR)" | tail -40 > $O/logcat.txt; rm -f $O/u.xml; cat $O/server.log $O/logcat.txt; kill $MOCK; exit 0
