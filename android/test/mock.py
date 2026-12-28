# 시험용 가짜 서버: 화면 파일과 알림 수신함 흉내. 실제 서버에는 아무것도 보내지 않는다. 자료는 모두 지어낸 값.
import http.server, json, os, datetime
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')); LOG = os.environ.get('LOG', '/tmp/mock.log')
d = datetime.date.today().isoformat()
SEED = {'docs': {'master': {'schema': 4, 'accounts': [{'name': '모임통장', 'tracked': True, 'opening': 1000000}], 'cards': [{'name': '은경 롯데', 'person': '은경', 'issuer': '롯데', 'pay_day': 14}], 'incomes': [{'name': '월급', 'amount': 1000000, 'person': '은경', 'account': '모임통장', 'day': 10}], 'fixed_cash': [], 'fixed_card': [], 'rules': [], 'budgets': {'defaults': {}, 'overrides': {}}, 'card_categories': ['식비', '기타'], 'bank_categories': ['급여', '저축'], 'flow': {'fixed_day': 2, 'card_day': 10}}, 'goals': {'tracker_start': '2026-11', 'target': 10000000, 'target_date': '2028-05-18', 'scenario': {'months': 21, 'monthly_variable': 100000}}, 'installments': [], 'loans': [], 'tax': {'people': {}}, 'meta': {}},
        'card_tx': [{'card': '은경 롯데', 'person': '은경', 'approval_no': '1', 'used_date': d, 'used_time': '12:00', 'merchant': '예시 가게', 'raw_amount': 12000, 'amount': 12000, 'inst_months': 0, 'status': '', 'category': '식비', 'fixed': False, 'label': '', 'memo': '', 'settle': 0, 'onnuri': 0}], 'bank_tx': []}
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(s, *a, **k): super().__init__(*a, directory=ROOT, **k)
    def translate_path(s, p): return super().translate_path(p.replace('/our-ledger/', '/', 1))
    def do_GET(s):
        if s.path.startswith('/our-ledger/seed.json'):
            b = json.dumps(SEED).encode(); s.send_response(200); s.send_header('Content-Type', 'application/json'); s.send_header('Content-Length', str(len(b))); s.end_headers(); s.wfile.write(b); return
        super().do_GET()
    def do_POST(s):
        b = s.rfile.read(int(s.headers.get('Content-Length', 0))).decode(); open(LOG, 'a').write(json.dumps({'key': (s.headers.get('x-notif-key') or '')[:7], 'body': b}, ensure_ascii=False) + '\n')
        o = b'{"ok":true}'; s.send_response(200); s.send_header('Content-Type', 'application/json'); s.send_header('Content-Length', str(len(o))); s.end_headers(); s.wfile.write(o)
    def log_message(s, *a): pass
http.server.ThreadingHTTPServer(('0.0.0.0', 8790), H).serve_forever()
