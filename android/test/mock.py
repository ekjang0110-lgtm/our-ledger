# 시험용 가짜 서버: 화면 파일과 알림 수신함 흉내. 실제 서버에는 아무것도 보내지 않는다. 자료는 모두 지어낸 값.
import http.server, json, os, datetime
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')); LOG = os.environ.get('LOG', '/tmp/mock.log')
d = datetime.date.today().isoformat()
SEED = {'docs': {'master': {'schema': 4, 'accounts': [{'name': '모임통장', 'tracked': True, 'opening': 1000000}], 'cards': [{'name': '은경 롯데', 'person': '은경', 'issuer': '롯데', 'pay_day': 14}], 'incomes': [{'name': '월급', 'amount': 1000000, 'person': '은경', 'account': '모임통장', 'day': 10}], 'fixed_cash': [], 'fixed_card': [], 'rules': [], 'budgets': {'defaults': {}, 'overrides': {}}, 'card_categories': ['식비', '기타'], 'bank_categories': ['급여', '저축'], 'flow': {'fixed_day': 2, 'card_day': 10}}, 'goals': {'tracker_start': '2026-11', 'target': 10000000, 'target_date': '2028-05-18', 'scenario': {'months': 21, 'monthly_variable': 100000}}, 'installments': [], 'loans': [], 'tax': {'people': {}}, 'meta': {}},
        'card_tx': [{'card': '은경 롯데', 'person': '은경', 'approval_no': '1', 'used_date': d, 'used_time': '12:00', 'merchant': '예시 가게', 'raw_amount': 12000, 'amount': 12000, 'inst_months': 0, 'status': '', 'category': '식비', 'fixed': False, 'label': '', 'memo': '', 'settle': 0, 'onnuri': 0}], 'bank_tx': []}
N = 0  # 받은 결제 알림 수. 위젯이 알림 직후 새로 읽는지 보려고 카드 줄을 하나씩 늘린다.
def W():
    m = d[:7]; r = lambda day, name, won, cat='식비': [m + '-' + day, '은경 롯데', '은경', None, 0, won, cat, 0, 0, 0, False, 0, name]
    return {'m': m, 'cards': [{'name': '은경 롯데', 'person': '은경'}], 'aif': '2026-10-01', 'start': '2026-11', 'budgets': {}, 'inc': [{'name': '예시 월급', 'day': 10, 'amount': 3000000, 'person': '은경', 'account': '모임통장'}],
            'fc': [{'name': '예시 월세', 'day': 24, 'amount': 500000, 'account': '모임통장'}, {'name': '예시 보험', 'day': 1, 'amount': 70000, 'account': '은행'}], 'inst': [{'card': '은경 롯데', 'item': '예시 가전', 'months': 99, 'first_month': '2026-06', 'charges': {next_month(m): 33000, next_month(next_month(m)): 33000}}],
            'rows': [r('0%d' % (i % 9 + 1), '예시 가게 %d' % i, 3000 + i * 1700) for i in range(1, 15)] + [r('02', '이름이 아주 길어서 두 줄로 넘어가는 예시 가게 본점', 88000), r('03', '예시 환불', -4000)] + [r('01', '새 결제 %d' % i, 12300) for i in range(N)],
            'today': d, 'flow': {'fixed_day': 2, 'card_day': 10}, 'sync': {'synced': d}, 'paid': [], 'bills': [], 'bal': {'모임통장': 1234567 - 12300 * N}, 'main': [], 'wait': [[d, '예시 정산', 20000]], 'fxc': [{'name': '예시 구독', 'budget': 9900}],
            'assets': [{'name': '예시 적금', 'kind': '적금·예금', 'amount': 5000000}, {'name': '예시 보증금', 'kind': '전세보증금', 'amount': 200000000}],
            'loans': [{'name': n, 'balance': b, 'day': 5, 'base_month': '2026-01', 'plan': {next_month(m): 100000} if '신용' in n else {}} for n, b in [('예시 버팀목', 150000000), ('예시 신용대출', 9000000), ('예시 어머님(보증금)', 20000000), ('예시 본가 차입', 3000000)]],
            'bank': [{'c': '기타', 'n': 41000, 'd': m + '-05', 't': '예시 이체'}, {'c': '저축', 'n': 900000, 'd': m + '-05', 't': '적금'}]}
def next_month(m): y, n = int(m[:4]), int(m[5:]); return '%d-%02d' % (y + n // 12, n % 12 + 1)
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(s, *a, **k): super().__init__(*a, directory=ROOT, **k)
    def translate_path(s, p): return super().translate_path(p.replace('/our-ledger/', '/', 1))
    def do_GET(s):
        if s.path.startswith('/our-ledger/seed.json'):
            b = json.dumps(SEED).encode(); s.send_response(200); s.send_header('Content-Type', 'application/json'); s.send_header('Content-Length', str(len(b))); s.end_headers(); s.wfile.write(b); return
        super().do_GET()
    def do_POST(s):
        b = s.rfile.read(int(s.headers.get('Content-Length', 0))).decode(); open(LOG, 'a').write(json.dumps({'key': (s.headers.get('x-notif-key') or '')[:7], 'body': b}, ensure_ascii=False) + '\n')
        global N
        if 'notif_in' in s.path and '삼성' in b: N += 1
        o = json.dumps(W(), ensure_ascii=False).encode() if 'ledger_widget' in s.path else b'{"ok":true}'; s.send_response(200); s.send_header('Content-Type', 'application/json'); s.send_header('Content-Length', str(len(o))); s.end_headers(); s.wfile.write(o)
    def log_message(s, *a): pass
http.server.ThreadingHTTPServer(('0.0.0.0', 8790), H).serve_forever()
