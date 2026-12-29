import * as C from './calc.js?v=39';
import { supabaseStore, demoStore } from './store.js?v=36';
import { gridFromBuffer, parseGrid, pickCard, cardKey, parseTossGrid } from './parse.js?v=30';
import { decryptOffice, isEncryptedOffice } from './decrypt.js?v=30';
import { bioAvailable, bioEnabled, bioEnable, bioDisable, bioUnlock, bioAsked, markAsked } from './biolock.js?v=32';
import { esc, won, signed, pct, toNum, fmtDigits, monthLabel, personClass, who, parseDate, dateInput, toast, openModal, closeModal, moneyInput, options, bar, listEditor, readList, addRow } from './ui.js?v=31';

const app = document.querySelector('#app');
const APP = window.LedgerApp || null; // 안드로이드 가계부 앱 안에서 열렸을 때만 있다
const APK = 'https://github.com/ekjang0110-lgtm/our-ledger/releases/download/app-latest/gagyebu.apk';
const S = { store: null, session: null, member: null, data: null, ctx: null, month: C.todayStr().slice(0, 7), route: 'home', sub: '', cardFilter: { card: '', kind: '' }, bankFilter: '모임통장', bankGrp: '', sel: new Set(), bulkCat: '', bankSort: 'desc', billOpen: '', cfOpen: (() => { try { return localStorage.getItem('ol_cfopen') === '1'; } catch { return false; } })(), flash: '', stage: {}, busy: false, authMode: 'in' };
const LISTS = {};
const NAV = [['home', '홈', '⌂'], ['cards', '카드', '▤'], ['bank', '통장', '⇄'], ['fixed', '고정지출', '▣'], ['loans', '대출', '₩'], ['more', '더보기', '⋯']];
const MORE = [['guide', '사용 안내', '처음 쓰는 사람을 위한 쉬운 설명'], ['budget', '예산', '변동지출 기본 예산과 월별 조정'], ['inst', '할부', '할부 청구 일정'], ['goals', '목표', '5천만 목표·시나리오·가족행사'], ['tax', '연말정산', '카드공제 예상'], ['calendar', '달력', '날짜별로 들어온 돈·쓴 돈'], ['trend', '월별 추이', '월별 실적 한눈에'], ['closes', '월 마감 기록', '마감한 달의 숫자 보관'], ['master', '기초 데이터', '통장·카드·수입·고정지출·자동분류'], ['data', '데이터 관리', '가져오기·내보내기·엑셀 대조'], ['audit', '변경 이력', '누가 무엇을 바꿨는지'], ['alerts', '카드 알림', '결제 알림 자동 입력'], ['account', '계정', '초대 코드·로그아웃']];

const master = () => S.data.docs.master || {};
const doc = k => S.data.docs[k];
function rebuild() { const d = S.data.docs; S.ctx = C.buildCtx({ master: d.master || {}, goals: d.goals || {}, installments: d.installments || [], loans: d.loans || [], tax: d.tax || {}, card_tx: S.data.card_tx, bank_tx: S.data.bank_tx, card_bills: S.data.card_bills }); }
async function run(fn, okMsg) { if (S.busy) return; S.busy = true; document.body.classList.add('busy'); try { const r = await fn(); if (r !== false) { if (okMsg) toast(okMsg); liveNotify(okMsg); } } catch (e) { console.error(e); toast(e.message || '오류가 발생했습니다.', true); } finally { S.busy = false; document.body.classList.remove('busy'); } }
const DOCNAME = { master: '기초 설정', goals: '목표', loans: '대출', installments: '할부', tax: '연말정산', meta: '이관 기록' };
const SECNAME = { fixed_card: '고정지출(카드)', fixed_cash: '고정지출(현금)', rules: '자동분류 규칙', budgets: '예산', cards: '카드', accounts: '통장', incomes: '수입', card_categories: '카드 분류', bank_categories: '통장 분류', onnuri_charges: '온누리 충전', bank_sync: '은행 잔액 확인', flow: '자금 흐름 날짜', '*': '전체' };
const whoName = uid => { const m = S.member && S.member.members.find(x => x.user_id === uid); return m ? `${m.display_name}님` : '다른 곳(자동 작업 등)'; };
// 설정 저장: 그 사이 다른 쪽이 저장했으면 항목별로 합치고, 같은 항목을 둘 다 바꿨을 때만 물어본다
async function saveDoc(key, value, msg = '저장했습니다.') {
  await run(async () => {
    try { await S.store.saveDoc(key, value); }
    catch (e) {
      if (!e.conflict) throw e;
      const { merged, conflicts } = C.mergeDoc(S.data.docs[key], value, e.conflict.value);
      if (conflicts.length) { S.conflict = { key, mine: value, merged, theirs: e.conflict.value, by: whoName(e.conflict.updated_by), conflicts, msg }; conflictModal(); return false; }
      await S.store.saveDoc(key, merged); value = merged; msg = `${msg} (${whoName(e.conflict.updated_by)}이 바꾼 내용과 합쳤어요)`;
    }
    S.data.docs[key] = value; rebuild(); render(); toast(msg); liveNotify(msg); return false;
  });
}
function conflictModal() { const c = S.conflict; openModal(`<h2>⚠ ${esc(c.by)}이 방금 같은 설정을 바꿨어요</h2><p class="muted">${esc(DOCNAME[c.key] || c.key)} 중 <b>${c.conflicts.map(k => esc(SECNAME[k] || k)).join(', ')}</b>을(를) 두 곳에서 다르게 고쳤습니다. 어느 쪽을 남길지 골라 주세요. 다른 항목은 양쪽 내용을 모두 살립니다.</p>
  <div class="actions"><button class="btn ghost" data-act="conflictLoad">최신 내용 불러오기</button><button class="btn" data-act="conflictForce">내 것으로 저장</button></div><p class="muted small">"최신 내용 불러오기"를 누르면 방금 고친 ${c.conflicts.map(k => esc(SECNAME[k] || k)).join(', ')}은(는) 저장되지 않습니다.</p>`); }

// ---------- 같이 쓰는 사람 표시(누가 어느 화면을 보고·수정하는지) + 상대가 저장하면 최신 내용 불러오기
const viewName = () => S.route === 'more' && S.sub ? `더보기 > ${(MORE.find(m => m[0] === S.sub) || [])[1] || ''}` : (NAV.find(n => n[0] === S.route) || [])[1];
const isEditing = () => { const a = document.activeElement; return !!document.querySelector('.modal') || S.sel.size > 0 || Object.values(S.stage).some(x => x && !x.auto && (x.category || x.fixed || x.memo)) || !!(a && a.closest && a.closest('.content') && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.id !== 'monthpick'); };
let liveT = 0;
// 상태(화면·수정 중)가 바뀔 때만, 3초에 한 번 이내로 보낸다(너무 자주 보내면 서버가 막는다)
let liveSent = '', liveAt = 0;
function livePing() { if (!S.live) return; clearTimeout(liveT); liveT = setTimeout(() => { const editing = isEditing(); const st = { name: S.member.me?.display_name || '', view: viewName(), editing }; const key = JSON.stringify(st);
  if (key !== liveSent) { const wait = 3000 - (Date.now() - liveAt); if (wait > 0) { liveT = setTimeout(livePing, wait + 50); } else { liveSent = key; liveAt = Date.now(); S.live.track(st); } S.me = st; liveBar(); }
  if (S.stale && !editing && !S.busy) liveReload(); }, 600); }
function liveNotify(msg) { if (S.live && S.member) S.live.notify({ by: S.member.me?.display_name || '', msg: msg || '' }); }
function liveStart() {
  if (S.live || !S.store.live || !S.member) return;
  S.live = S.store.live(S.session.user.id, {
    onPeers(list) { S.peers = list.filter(p => p.key !== S.session.user.id && p.name); liveBar(); },
    onStatus(st) { S.liveStatus = st; liveBar(); },
    onChanged(p) { S.stale = { by: p.by || '상대방' }; if (!isEditing() && !S.busy) liveReload(); else liveBar(); },
  });
  ['focusin', 'focusout', 'click', 'hashchange'].forEach(ev => (ev === 'hashchange' ? window : document).addEventListener(ev, livePing, true));
  livePing();
}
async function liveReload() { const by = S.stale && S.stale.by; S.stale = null; try { S.data = await S.store.loadAll(); rebuild(); keepScroll(); if (by) toast(`${by}님이 바꾼 내용을 불러왔어요.`); } catch (e) { console.warn(e); } liveBar(); }
function liveBar() {
  let el = document.querySelector('#livebar'); if (!el) { el = document.createElement('div'); el.id = 'livebar'; el.setAttribute('aria-live', 'polite'); (document.querySelector('#liveslot') || document.body).append(el); }
  if (!S.member || !S.data) { el.hidden = true; return; }
  const here = viewName(), me = S.me || { view: here, editing: false }, st = S.liveStatus || 'wait';
  const others = S.member.members.filter(m => m.user_id !== S.session.user.id);
  const peerOf = m => (S.peers || []).find(p => p.key === m.user_id);
  const mine = `<span class="lv me ${st}"><i></i>${st === 'on' ? `나(${esc(S.member.me?.display_name || '')}) · <b>${esc(here)}</b> ${me.editing ? '수정 중' : '보는 중'}` : st === 'wait' ? '실시간 연결 중…' : '실시간 연결 끊김 — 새로고침해 주세요'}</span>`;
  const pres = S.peers || [], lv = (name, p) => `<span class="lv ${p.editing ? 'edit' : ''} ${p.editing && p.view === here ? 'same' : ''}"><i></i>${esc(name)}님 · <b>${esc(p.view || '')}</b> ${p.editing ? '수정 중' : '보는 중'}</span>`;
  const peers = st === 'on' ? pres.map(p => lv((others.find(m => m.user_id === p.key) || {}).display_name || p.name, p)).join('') + others.filter(m => !pres.some(p => p.key === m.user_id || p.name === m.display_name)).map(m => `<span class="lv away"><i></i>${esc(m.display_name)}님 접속 안 함</span>`).join('') : '';
  const stale = S.stale ? `<span class="lv stale">${esc(S.stale.by)}님이 방금 내용을 바꿨어요 <button data-act="liveReload">새로 불러오기</button></span>` : '';
  el.innerHTML = `<div class="lvrow">${mine}${peers}</div>${stale}`; el.hidden = false;
}

// ---------- 시작
async function boot() {
  const q = new URLSearchParams(location.search);
  if (q.has('demo')) window.__S = S;
  if (q.has('demo')) { const seed = await (await fetch(q.get('demo') || './seed.json')).json(); S.store = demoStore(seed); }
  else S.store = supabaseStore();
  S.store.onAuth((ev) => { if (ev === 'SIGNED_OUT') { S.session = null; S.member = null; S.data = null; render(); } });
  window.addEventListener('hashchange', () => { parseHash(); render(); window.scrollTo(0, 0); });
  parseHash(); await enter();
  if ('serviceWorker' in navigator && !q.has('demo')) navigator.serviceWorker.register('./sw.js').catch(() => { });
}
function parseHash() { let [r, sub] = location.hash.replace(/^#\/?/, '').split('/'); if (r === 'bills') { r = 'cards'; sub = 'bills'; } if (r === 'more' && sub === 'loans') { r = 'loans'; sub = ''; } if (APP && r === 'more' && sub === 'alerts') { APP.openAlerts(); sub = ''; history.replaceState(null, '', '#/more'); } S.route = NAV.some(n => n[0] === r) ? r : 'home'; S.sub = sub || ''; }
// 안드로이드 앱: 로그인한 사람의 알림 키가 앱에 없거나 다른 사람 것이면 새로 받아 넣는다
const appInfo = () => { try { return APP ? JSON.parse(APP.info()) : null; } catch { return null; } };
let linking = false;
async function appLink() {
  const i = appInfo(), uid = S.session?.user?.id; if (!i || !uid || !S.member || linking || (i.key && i.owner === uid)) return; linking = true;
  try { APP.setKey(await S.store.notifKey(), uid); if (i.shown) toast('카드 알림을 연결했습니다.'); render(); } catch (e) { console.warn(e); toast('카드 알림을 연결하지 못했습니다. 앱을 다시 열어 주세요.', true); } finally { linking = false; }
}
let appSeen = '';
window.__appResume = async () => { if (!S.member || !S.data) return; await appLink(); const i = appInfo(), k = i ? `${i.key}|${i.listener}|${i.conn}` : ''; if (k !== appSeen && !isEditing()) { appSeen = k; render(); } };
// 연결·권한이 풀렸으면 홈 위에 알린다
function appBanner() { const i = appInfo(); if (!i || !i.shown || S.route !== 'home') return ''; const bad = !i.key || i.conn === 'auth' ? '카드 알림 연결이 풀렸어요' : !i.listener ? '카드 알림 권한이 꺼져 있어요' : ''; return bad ? `<button class="appwarn" data-act="alertsOpen"><b>${bad}</b><span>결제가 자동으로 안 들어와요. 눌러서 고치기 ›</span></button>` : ''; }
function viewAlerts() { return sec('카드 알림', `<p>안드로이드용 가계부 앱을 설치하면 카드 결제와 토스 모임통장 입출금 알림이 자동으로 들어옵니다. 이 화면은 웹 브라우저라 알림을 읽을 수 없습니다.</p><p class="gtip"><b>읽을 수 있는 카드</b> 롯데카드, KB국민카드, 삼성카드(문자), 토스 모임통장. 현대카드는 확인 중이라 파일로 올려 주세요.</p><div class="row gap"><a class="btn" href="${APK}">안드로이드 앱 받기</a></div><p class="muted small">설치한 뒤 같은 이메일로 로그인하면 자동으로 연결됩니다.</p>`); }
async function enter() {
  app.innerHTML = '<div class="boot">불러오는 중…</div>';
  try {
    S.session = await S.store.session(); if (!S.session) return render();
    if (S.store.mode !== 'demo' && bioEnabled() && !S.unlocked) { if (Date.now() - lastSeen() < LOCK_AFTER) S.unlocked = true; else { await lockScreen(); return; } }
    S.member = await S.store.membership(); if (!S.member) return render();
    S.data = await S.store.loadAll(); await migrate(); rebuild();
    const months = C.monthsWithData(S.ctx); if (!months.length && !S.data.docs.master) { location.hash = '#/more/data'; }
    render(); liveStart(); await appLink(); setTimeout(offerBio, 800);
  } catch (e) { console.error(e); app.innerHTML = `<div class="boot">연결하지 못했습니다.<br><small>${esc(e.message)}</small><br><button class="btn" onclick="location.reload()">다시 시도</button></div>`; }
}

// ---------- 용돈(개인 몫) 남은 금액: 예산(기본+식대) − 이번 달 용돈 카드 사용 − 이번 달 가불 − 지난달 초과·가불로 이번 달 이체에서 뺀 금액
const allowLeft = a => a.budget - a.used - a.advance - a.deducted;
const sum = (xs, f) => xs.reduce((t, x) => t + (Number(f(x)) || 0), 0);
// 용돈 쓴 내역 집계: 내용(라벨)이 같은 것끼리, 금액 큰 순
const aggBy = rows => { const g = new Map(); rows.forEach(r => { const k = (r.label || r.merchant || '기타').replace(/\s*\(.*\)$/, ''); const o = g.get(k) || { k, n: 0, v: 0 }; o.n++; o.v += r.applied; g.set(k, o); }); return [...g.values()].sort((a, b) => b.v - a.v); };
// 이달 진행: 날짜 경과 대비 공동 변동예산 소진율(예산이 날짜보다 빨리 줄면 경고색)
function progressBox(s, m) {
  const dim = new Date(Number(m.slice(0, 4)), Number(m.slice(5)), 0).getDate(), passed = dim - s.daysLeft, dRate = dim ? passed / dim : 1;
  const bRate = s.sharedBudget ? s.sharedActual / s.sharedBudget : 0, fast = bRate > dRate + 0.05;
  const perDay = s.daysLeft > 0 ? Math.max(0, s.result.remain.variable) / s.daysLeft : 0;
  const bar = (r, cls) => `<span class="pg-bar"><i class="${cls}" style="width:${Math.min(100, Math.round(r * 100))}%"></i>${r > 1 ? '<em class="over"></em>' : ''}</span>`;
  return `<div class="progbox"><div class="as-h"><span class="nolink">이달 진행</span><small>${s.daysLeft > 0 ? `남은 ${s.daysLeft}일` : '마감'}</small></div>
    <div class="pg"><span class="pg-l">날짜</span>${bar(dRate, 'd')}<b>${passed} / ${dim}일</b></div>
    ${!s.sharedBudget ? `<p class="pg-note">예산 없이 실비로 보는 달이에요 · 공동 변동지출 ${won(s.sharedActual)}</p></div>` : `<div class="pg"><span class="pg-l">공동 예산</span>${bar(bRate, fast ? 'b warn' : 'b')}<b class="${bRate > 1 ? 'neg' : ''}">${Math.round(bRate * 100)}%</b></div>
    <p class="pg-note">${s.daysLeft > 0 ? (fast ? `날짜보다 예산이 빨리 줄고 있어요 · 남은 공동 변동예산 하루 ${won(perDay)}` : `날짜 속도 안쪽이에요 · 남은 공동 변동예산 하루 ${won(perDay)}`) : `공동 변동예산 ${won(s.sharedActual)} / ${won(s.sharedBudget)}`}</p></div>`}`;
}
function allowStrip(s) {
  const ps = (s.persons || []).filter(p => s.allowance[p] && s.allowance[p].budget); if (!ps.length) return '';
  return `<div class="allowstrip tap" data-act="breakdown" data-k="allow" role="button" tabindex="0"><div class="as-h"><span>용돈 (개인 몫) ›</span><small>이번 달 예산 기준 · 식대 포함</small></div>${ps.map(p => { const a = s.allowance[p], v = allowLeft(a); return `<div class="as-p">${who(p)}<span class="as-n">${esc(p)}<small>예산 ${won(a.budget)} · 사용 ${won(a.used + a.advance)}</small></span><b class="${v < 0 ? 'neg' : ''}">${v < 0 ? '▲ ' + won(-v) + ' 초과' : won(v) + ' 남음'}</b></div>`; }).join('')}</div>`;
}
// ---------- 홈 금액 상세(수입·쓴 돈·남은 예산)
function breakdownModal(kind) {
  const m = S.month, s = C.monthSummary(S.ctx, m), R = s.result, mo = Number(m.slice(5));
  const line = (name, amt, sub = '', cls = '') => `<div class="bd ${cls}"><span>${name}${sub ? `<small>${sub}</small>` : ''}</span><b>${won(amt)}</b></div>`;
  const group = (title, total, body, open = false) => `<details class="bdg" ${open ? 'open' : ''}><summary><span>${title}</span><b>${won(total)}</b></summary><div class="bdb">${body || '<p class="muted small">없음</p>'}</div></details>`;
  let html = '';
  if (kind === 'spent') {
    const rows = S.ctx.rows.filter(r => r.useMonth === m && r.applied);
    const cat = r => r.fixed ? '고정(카드)' : r.resale ? '리셀' : r.category || '미분류';
    const by = {}; rows.forEach(r => { const k = cat(r); (by[k] = by[k] || []).push(r); });
    const order = ['고정(카드)', '식비', '낚시', '용돈', '용돈가불', '기타', '미분류']; const keys = Object.keys(by).sort((a, b) => (order.indexOf(a) + 99) % 99 - (order.indexOf(b) + 99) % 99 || a.localeCompare(b));
    const cardBody = keys.map(k => { const list = by[k].sort((a, b) => b.applied - a.applied); const t = list.reduce((a, r) => a + r.applied, 0);
      return `<details class="bdg sub ${k === '미분류' ? 'warnbox' : ''}"><summary><span>${k === '미분류' ? '! ' : ''}${esc(k)} <small>${list.length}건</small></span><b>${won(t)}</b></summary><div class="bdb">${list.map(r => line(`${who(r.person)}${esc(r.label || r.merchant)}`, r.applied, `${r.used_date.slice(5).replace('-', '/')} · ${esc(r.card)}${r.K > 1 ? ` · ${r.K}개월 할부 첫 달` : ''}`)).join('')}
        ${k === '미분류' ? `<a class="btn ghost sm" href="#/cards" data-act="todo" data-kind="un" data-flash="un">카드 화면에서 분류하기</a>` : ''}</div></details>`; }).join('');
    const inst = C.billInstItems(S.ctx, C.addMonth(m, 1)).filter(i => !(i.auto && i.nth === 1));
    const bank = S.ctx.bank.filter(b => b.tx_date.slice(0, 7) === m && C.bankGroup(b.category) === '지출' && b.category !== '고정');
    html = `<h2>${mo}월 쓴 돈 ${won(R.spent.total)}원</h2><p class="muted small">카드는 쓴 달 기준입니다. 미분류도 쓴 돈에 들어갑니다.</p>
      ${group('고정 이체 (현금)', R.spent.fixedCash, s.fixedCash.map(f => line(`${who(f.person)}${esc(f.name)}`, f.transfer, `${f.day}일 · ${esc(f.account)}${f.done ? ' · ✔ 완료' : ''}`)).join(''))}
      ${group(`카드 사용 (${rows.length}건)`, R.spent.card, cardBody, true)}
      ${group('할부 월 납입 (이전 구매분)', R.spent.inst, inst.map(i => line(`${who(i.person)}${esc(i.name)}`, i.amount, `${esc(i.card)} · ${i.nth}/${i.K}회 · 총 ${won(i.total)}`)).join(''))}
      ${group('통장 지출', R.spent.bank, bank.map(b => line(esc(b.memo), C.num(b.withdrawal) - C.num(b.deposit), `${b.tx_date.slice(5).replace('-', '/')} · ${esc(b.category)}`)).join(''))}`;
  } else if (kind === 'remain') {
    html = `<h2>${mo}월 ${s.sharedBudget ? '남은 예산' : '결제 예정 고정지출'} ${won(R.remain.total)}원</h2><p class="muted small">이번 달에 아직 더 쓸 수 있는 예산입니다(공동 ${won(R.remain.variable + R.remain.fixedCard)}${R.remain.meal ? ` + 용돈 ${won(R.remain.meal)}` : ''}). 홈의 "남는 돈"에는 이 금액이 포함돼 있고, 다 쓰면 "예산 다 쓰면" 금액이 됩니다. 예산을 넘긴 항목은 0으로 봅니다.</p>
      ${group('변동지출', R.remain.variable, s.variable.map(v => line(esc(v.cat), Math.max(0, v.budget - v.actual), `예산 ${won(v.budget)} · 사용 ${won(v.actual)}${v.actual > v.budget ? ' · ▲ 초과' : ''}`)).join(''), true)}
      ${group('용돈 (카드로 쓰는 예산)', R.remain.meal, s.persons.filter(p => s.allowance[p].cardBudget).map(p => { const a = s.allowance[p]; return line(`${who(p)}${p} 용돈`, Math.max(0, a.cardBudget - a.used), `카드 예산 ${won(a.cardBudget)}${a.viaCard && a.meal ? ` (기본 ${won(a.cardBudget - a.meal)} + 식대 ${won(a.meal)})` : ''} · 사용 ${won(a.used)}`); }).join(''), true)}
      ${group('아직 결제 안 된 고정(카드)', R.remain.fixedCard, s.fixedCard.filter(f => f.status === '대기').map(f => line(`${who(f.person)}${esc(f.name)}`, f.budget, esc(f.card || ''))).join(''), true)}`;
  } else if (kind === 'allow') {
    const ps = s.persons.filter(p => s.allowance[p] && s.allowance[p].budget);
    const calcRow = (lab, amt, sub = '', cls = '') => `<div class="ac ${cls}"><span>${lab}${sub ? `<small>${sub}</small>` : ''}</span><b>${amt}</b></div>`;
    html = `<h2>${mo}월 용돈 <small class="muted">개인 몫</small></h2><p class="muted small">식대도 용돈 예산에 들어 있고, 공동 예산과는 따로 봅니다. 이번 달 예산만 계산하고, 초과분은 각자 비자금으로 채웁니다(다음 달로 넘기지 않음). 가불만 다음 달 용돈에서 갚습니다.</p>
      ${ps.map(p => { const a = s.allowance[p], v = allowLeft(a);
        const rows = S.ctx.rows.filter(r => r.useMonth === m && r.person === p && (r.category === '용돈' || r.category === '용돈가불') && r.applied).sort((x, y) => (x.used_date + (x.used_time || '')).localeCompare(y.used_date + (y.used_time || '')));
        return `<section class="acard"><header>${who(p)}<b>${esc(p)} 용돈</b><em class="${v < 0 ? 'neg' : 'pos'}">${v < 0 ? '▲ ' + won(-v) + ' 초과' : won(v) + ' 남음'}</em></header>
        <div class="acalc">${calcRow('예산', won(a.budget), `기본 ${won(a.base)}${a.meal ? ` + 식대 ${won(a.meal)}` : ''}${a.viaCard ? ' · 이체 없이 카드로 사용' : ''}`)}
          ${a.deducted ? calcRow('− 지난달 가불 상환', won(a.deducted), `가불은 다음 달 용돈에서 갚기로 한 돈 → 이번 달 이체 ${won(a.transfer)}`) : ''}
          ${calcRow('− 용돈 카드 사용', won(a.used), `${rows.filter(r => r.category === '용돈').length}건`)}
          ${a.advance ? calcRow('− 이번 달 가불', won(a.advance), '다음 달 이체에서 차감') : ''}
          ${calcRow(v < 0 ? '= 초과' : '= 남음', (v < 0 ? '▲ ' : '') + won(Math.abs(v)), '', 'tot ' + (v < 0 ? 'neg' : ''))}</div>
        <details class="alist" ${rows.length ? 'open' : ''}><summary><span>쓴 내역 ${rows.length}건</span><b>합계 ${won(sum(rows, r => r.applied))}</b></summary>${rows.length > 1 ? `<div class="agg">${aggBy(rows).map(g => `<span>${esc(g.k)} <small>${g.n}건</small> <b>${won(g.v)}</b></span>`).join('')}</div>` : ''}${rows.length ? rows.map(r => `<div class="al"><span class="d">${r.used_date.slice(5).replace('-', '/')}</span><span class="m">${esc(r.label || r.merchant)}<small>${esc(r.card)}${r.category === '용돈가불' ? ' · 가불' : ''}${r.memo ? ' · ' + esc(r.memo) : ''}</small></span><b>${won(r.applied)}</b></div>`).join('') : '<p class="muted small">이번 달 용돈 카드 사용이 없습니다.</p>'}</details></section>`; }).join('')}`;
  } else {
    const side = S.ctx.bank.filter(b => b.tx_date.slice(0, 7) === m && b.category === '부수입');
    html = `<h2>${mo}월 수입 ${won(s.income)}원</h2><p class="muted small">급여는 기초 데이터의 계획 금액, 부수입은 통장에 "부수입"으로 기록된 금액입니다. 영민 월급은 전월 말에 들어와도 이번 달 수입으로 봅니다.</p>
      ${group('급여', s.incomePlan, s.incomes.map(i => line(`${who(i.person)}${esc(i.name)}`, i.amount, i.early ? '전월 말 입금 → 이번 달 1일 수입' : `${i.day}일 · ${esc(i.account)}`)).join(''), true)}
      ${group('부수입', s.side, side.map(b => line(esc(b.memo), C.num(b.deposit) - C.num(b.withdrawal), `${b.tx_date.slice(5).replace('-', '/')} · ${esc(b.account)}`)).join(''), true)}`;
  }
  openModal(`${html}<div class="actions"><button class="btn" data-act="modalClose">닫기</button></div>`);
}
// ---------- 모바일: 넓은 표를 카드형 줄로 바꿀 수 있게 각 칸에 제목을 붙인다(화면 폭이 좁을 때만 CSS가 적용)
function mobilize(root) {
  root.querySelectorAll('table.tbl').forEach(t => {
    if (t.classList.contains('board') || t.classList.contains('sched') || t.dataset.rt) return;
    const heads = [...t.querySelectorAll('thead th')].map(th => th.textContent.trim()); if (heads.length < 4) return;
    const mh = Number(t.dataset.mhead || 1); t.dataset.rt = '1'; t.classList.add('rt');
    t.querySelectorAll('tbody tr').forEach(tr => { const tds = [...tr.children]; if (tds.length === 1) { tr.classList.add('full'); return; }
      tds.forEach((td, i) => { if (i < mh) td.classList.add('h'); else td.dataset.l = heads[i] || ''; if (!td.textContent.trim() && !td.querySelector('input,button,select')) td.classList.add('e'); }); });
  });
}
// ---------- 지문·얼굴 잠금
// 마지막으로 앱을 본 시각을 기기에 남겨, 새로고침하거나 잠깐 다른 앱을 다녀와도 5분 안이면 다시 묻지 않는다
const LOCK_AFTER = 5 * 60 * 1000;
const lastSeen = () => { try { return Number(localStorage.getItem('ol_seen') || 0); } catch { return 0; } };
const markSeen = () => { if (!S.unlocked) return; try { localStorage.setItem('ol_seen', String(Date.now())); } catch { } };
setInterval(() => { if (!document.hidden) markSeen(); }, 20000);
window.addEventListener('pagehide', markSeen);
document.addEventListener('visibilitychange', () => { if (document.hidden) markSeen(); else if (S.unlocked && bioEnabled() && Date.now() - lastSeen() > LOCK_AFTER) { S.unlocked = false; enter(); } else markSeen(); });
async function lockScreen(auto = true) {
  app.innerHTML = `<div class="auth"><div class="card lock"><div class="lockicon" aria-hidden="true">🔒</div><h1>가계부</h1><p class="muted">지문 또는 얼굴로 열어 주세요</p>
    <button class="btn wide" id="bioBtn">잠금 해제</button><p class="muted small" id="biomsg"></p><button class="link" id="pwBtn">비밀번호로 다시 로그인</button></div></div>`;
  const go = async () => { try { if (await bioUnlock()) { S.unlocked = true; markSeen(); await enter(); } } catch (e) { const m = document.querySelector('#biomsg'); if (m) m.textContent = '확인하지 못했습니다. 다시 눌러 주세요.'; } };
  document.querySelector('#bioBtn').onclick = go;
  document.querySelector('#pwBtn').onclick = () => run(async () => { bioDisable(); APP?.clearKey(); await S.store.signOut(); S.session = null; S.unlocked = false; render(); });
  if (auto) setTimeout(go, 150);
}
async function offerBio() {
  if (S.store.mode === 'demo' || bioEnabled() || bioAsked() || !(await bioAvailable())) return;
  openModal(`<h2>다음부터 지문으로 열까요?</h2><p class="muted small">이 기기의 지문·얼굴 인식으로 앱을 엽니다. 로그인은 유지되고, 생체 정보는 기기 밖으로 나가지 않습니다. 더보기 > 계정에서 언제든 끌 수 있습니다.</p>
    <div class="actions"><button class="btn ghost" id="bioNo">나중에</button><button class="btn" id="bioYes">지문으로 열기 켜기</button></div>`, sheet => {
    sheet.querySelector('#bioNo').onclick = () => { markAsked(); closeModal(); };
    sheet.querySelector('#bioYes').onclick = async () => { try { await bioEnable(S.session.user.email); S.unlocked = true; markSeen(); closeModal(); toast('다음부터 지문·얼굴로 열립니다.'); } catch { toast('설정하지 못했습니다. 더보기 > 계정에서 다시 시도해 주세요.', true); } };
  });
}

// ---------- 화면
function render() {
  if (!S.session) return viewAuth();
  if (!S.member) return viewJoin();
  if (!S.data) return;
  const body = ({ home: viewHome, cards: viewCardHub, bank: viewBank, fixed: viewFixed, loans: viewLoans, more: viewMore })[S.route]();
  const title = S.route === 'more' && S.sub ? (MORE.find(m => m[0] === S.sub) || [])[1] : NAV.find(n => n[0] === S.route)[1];
  const monthless = S.route === 'more' && !['budget', 'inst', 'trend', 'calendar'].includes(S.sub);
  app.innerHTML = `<div class="shell">
  <aside class="side"><div class="brand"><b>가계부</b><small>${esc(S.member.household.name)}</small></div>
    <nav>${(() => { const pn = pins(), inPin = S.route === 'more' && pn.includes(S.sub); return NAV.map(n => `<a href="#/${n[0]}" class="${S.route === n[0] && !(n[0] === 'more' && inPin) ? 'on' : ''}"><i>${n[2]}</i>${n[1]}</a>`).join('') + (pn.length ? `<div class="pinsep">내 메뉴</div>` + pn.map(k => { const m = MORE.find(x => x[0] === k); return `<a href="#/more/${k}" class="pin ${S.route === 'more' && S.sub === k ? 'on' : ''}" draggable="true" data-pin="${k}"><i>★</i><span>${m[1]}</span><button data-act="pinToggle" data-k="${k}" aria-label="${m[1]} 고정 해제" title="고정 해제">×</button></a>`; }).join('') : ''); })()}</nav>
    <div class="sidefoot">${esc(S.member.me?.display_name || '')} · <a href="#/more/account">계정</a></div></aside>
  <main><header class="top"><div class="ttl">${S.route === 'more' && S.sub ? '<a class="back" href="#/more">‹</a>' : ''}<h1>${esc(title)}</h1></div>
    ${monthless ? '' : `<div class="monthnav"><button data-act="month" data-d="-1" aria-label="이전 달">‹</button><label><input type="month" id="monthpick" value="${S.month}"><span>${monthLabel(S.month)}</span></label><button data-act="month" data-d="1" aria-label="다음 달">›</button></div>${S.route === 'home' ? (() => { const c = S.data.closes.find(x => x.month === S.month); return `<button class="closebtn ${c ? 'done' : ''}" data-act="closeMonth" title="${c ? `마감 저장: ${c.closed_at.slice(0, 10)} · 누르면 지금 숫자로 다시 저장` : '이 달 숫자를 지금 값으로 보관합니다'}">${c ? '✔ 마감됨' : '월 마감'}</button>`; })() : ''}`}</header>
    <div id="liveslot"></div>${appBanner()}<div class="content">${body}</div></main>
  <nav class="tabbar">${NAV.map(n => `<a href="#/${n[0]}" class="${S.route === n[0] ? 'on' : ''}"><i>${n[2]}</i>${n[1]}</a>`).join('')}</nav></div>`;
  const mp = document.querySelector('#monthpick'); if (mp) mp.onchange = () => { if (mp.value) { S.month = mp.value; render(); } };
  const bb = document.querySelector('#biobox'); if (bb) bioAvailable().then(ok => { bb.innerHTML = !ok ? '<span class="muted small">이 기기·브라우저는 지문·얼굴 잠금을 지원하지 않습니다.</span>' : bioEnabled() ? '<span class="tag ok">✔ 지문·얼굴 잠금 켜짐</span><button class="btn ghost sm" data-act="bioOff">끄기</button>' : '<span class="muted small">앱을 열 때 지문·얼굴로 확인합니다.</span><button class="btn sm" data-act="bioOn">지문·얼굴 잠금 켜기</button>'; });
  mobilize(app); if (S.live) liveBar();
  if (S.flash) { S.flash = ''; setTimeout(() => document.querySelector('.flash')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60); }
}

function viewAuth() {
  const up = S.authMode === 'up';
  app.innerHTML = `<div class="auth"><div class="card"><h1>가계부</h1><p class="muted">은경·영민 공동 가계부</p>
  <form id="authform"><label>이메일<input name="email" type="email" required autocomplete="username"></label><label>비밀번호 (6자 이상)<input name="password" type="password" minlength="6" required autocomplete="${up ? 'new-password' : 'current-password'}"></label><label class="chk"><input type="checkbox" id="authshow"> 비밀번호 보기</label>
  <button class="btn wide">${up ? '가입하기' : '로그인'}</button></form>
  <button class="link" data-act="authMode">${up ? '이미 계정이 있어요 → 로그인' : '처음이에요 → 가입하기'}</button><p class="muted small" id="authmsg"></p></div></div>`;
  document.querySelector('#authshow').onchange = e => { document.querySelector('#authform').password.type = e.target.checked ? 'text' : 'password'; };
  document.querySelector('#authform').onsubmit = e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); run(async () => {
    if (up) { const ok = await S.store.signUp(f.email, f.password); if (!ok) { document.querySelector('#authmsg').textContent = '가입 확인 메일을 보냈습니다. 메일의 링크를 누른 뒤 이 화면에서 로그인해 주세요. (링크를 눌렀을 때 빈 화면이 떠도 정상입니다)'; S.authMode = 'in'; return; } }
    else await S.store.signIn(f.email, f.password);
    S.unlocked = true; markSeen(); await enter(); setTimeout(offerBio, 400);
  }); };
}
function viewJoin() {
  app.innerHTML = `<div class="auth"><div class="card"><h1>가계부 연결</h1><p class="muted">처음 만드는 사람은 새 가계부를, 초대받은 사람은 초대 코드를 입력하세요.</p>
  <form id="joinform"><label>내 이름<select name="display"><option>은경</option><option>영민</option></select></label><label>초대 코드 (새로 만들면 비워 두세요)<input name="code" autocomplete="off" placeholder="예: A1B2C3D4E5F6"></label><button class="btn wide">시작하기</button></form>
  <button class="link" data-act="logout">다른 계정으로 로그인</button></div></div>`;
  document.querySelector('#joinform').onsubmit = e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); run(async () => { if (f.code.trim()) await S.store.join(f.code, f.display); else await S.store.create('은경·영민 가계부', f.display); await enter(); }); };
}

const kpi = (label, value, sub = '', cls = '') => `<div class="kpi ${cls}"><span>${label}</span><b>${value}</b><small>${sub}</small></div>`;
const sec = (title, body, extra = '') => `<section class="card"><div class="sechead"><h2>${title}</h2>${extra}</div>${body}</section>`;
const tag = (t, cls = '') => `<span class="tag ${cls}">${esc(t)}</span>`;

const fl = (key, cond = true) => S.flash === key && cond ? ' flash' : '';
// 다음 달 말까지의 현금 시나리오(열 때마다 오늘 기준으로 다시 계산)
function cashCard(p) {
  const um = Number(p.until.slice(5, 7)), md = r => r.early ? '월말' : `${Number(r.m.slice(5))}/${r.day}`, neg = p.low < 0; const nm = r => r.early ? r.label.replace(/ \(.*$/, '') + ' 입금' : /남은 예산 카드 사용 예상분/.test(r.label) ? `${Number(C.addMonth(r.m, -1).slice(5))}월에 아직 결제 안 된 카드 고정지출` : r.kind === 'card' ? `${r.person} 카드값` : /고정지출 일괄/.test(r.label) ? '고정지출 묶음' : r.label;
  const row = r => { const cut = n => r.kind === 'card' ? n.replace(/ \(.*$/, '').replace(/^(은경|영민)\s/, '') : n; const det = r.detail ? `<ul class="cp-det">${r.detail.slice().sort((a, b) => b.amount - a.amount).map(d => `<li><span>${esc(cut(d.name))}</span><b>${won(d.amount)}</b></li>`).join('')}</ul>` : ''; return `<div class="cf-row plan${p.at === r ? ' cp-low' : ''}"><span class="cf-d cp-d">${md(r)}</span><div class="bk-t"><b>${r.person && r.person !== '공동' ? who(r.person) : ''}${esc(nm(r))}</b>${p.at === r ? `<span>${tag('가장 적을 때', 'warn')}</span>` : ''}</div><div class="bk-a"><b class="${r.inn ? 'pos' : ''}">${r.inn ? '+' + won(r.inn) : '−' + won(r.out)}</b><small class="${r.bal < 0 ? 'neg' : ''}">${r.bal < 0 ? '▲ ' : ''}${won(Math.abs(r.bal))}</small></div>${det}</div>`; };
  return `<section class="card flush" id="cashplan"><div class="cp-top${neg ? ' bad' : ''}"><span>${um}월 말까지 더 쓸 수 있는 돈</span><b>${neg ? '▲ ' : ''}${won(Math.abs(p.low))}<small>원</small></b><p>${neg ? '이대로면 이만큼 모자라요.' : p.at && p.at !== p.rows[p.rows.length - 1] ? `${um}월 말까지 중 가장 빠듯한 날(${md(p.at)}) 잔액이에요. 이보다 더 쓰면 그날 모자라요.` : `지금부터 ${um}월 말까지 카드값과 고정지출을 다 내고 남는 돈이에요.`} 오늘(${p.today}) 기준</p></div>
    <div class="cf-now"><span>지금 모임통장 잔액${p.covered ? ` <small>${Number(p.covered.slice(5, 7))}월 ${Number(p.covered.slice(8))}일까지 반영</small>` : ''}</span><b class="${p.now < 0 ? 'neg' : ''}">${won(p.now)}</b></div>
    ${p.rows.map(row).join('')}
    <p class="muted small cp-note">카드값은 지금까지 쓴 만큼만 넣었어요. ${Number(p.today.slice(5, 7))}월 카드나 통장으로 더 쓰면 그만큼 줄어들고, ${um}월에 쓰는 카드는 그다음 달에 빠져서 여기에 안 들어가요.${p.waiting ? ` 아직 못 받은 정산 ${won(p.waiting)}원은 뺀 금액이에요.` : ''} <a href="#/bank">통장 보기 ›</a></p></section>`;
}
function viewHome() {
  const m = S.month, s = C.monthSummary(S.ctx, m), g = C.goalTracker(S.ctx), ms = master();
  if (!ms.cards) return `<section class="card empty">아직 데이터가 없습니다. <a href="#/more/data">데이터 관리</a>에서 이관 파일을 가져와 주세요.</section>`;
  const closed = S.data.closes.find(c => c.month === m); const ck = s.check; const mo = Number(m.slice(5)); const today = C.todayStr(); const isCur = today.slice(0, 7) === m, td = Number(today.slice(8));
  const todo = [[ck.unclassified, '분류 안 된 카드 결제', `${ck.unclassified}건`, '분류를 고르고 한 번에 반영해 주세요', '#/cards', 'un', 'un'], [ck.bankReview, '분류 안 된 통장 거래', `${ck.bankReview}건`, '어떤 돈인지 분류를 골라 주세요', '#/bank', 'bankun'], [ck.unsettled, '아직 못 받은 정산', `${ck.unsettled}건`, '받았으면 받음으로 표시해 주세요', '#/cards', 'settle', 'settle'],
    [ck.fixedWaiting, '결제 전인 카드 고정지출', `${ck.fixedWaiting}건`, '결제되면 자동으로 채워져요', '#/fixed', 'fixedwait'], [ck.billsMissing, '청구서 금액 안 넣은 카드', `${ck.billsMissing}장`, '카드사 청구 금액을 넣어 주세요', '#/bills', 'billmissing'], [ck.billsOver, '청구액이 장부보다 많은 카드', `${ck.billsOver}장`, '빠진 카드 내역이 있는지 봐 주세요', '#/bills', 'billover'],
    [ck.newInstallments, '이번 달 새 할부', `${ck.newInstallments}건`, '할부가 맞는지 확인해 주세요', '#/cards', 'inst', 'inst'], [ck.carryAdvance, '넘어온 가불', `${won(ck.carryAdvance)}원`, '다음 달 용돈에서 빠질 예정이에요', '', '']].filter(t => t[0]);
  const alRow = (label, f, cls = '') => `<tr class="${cls}"><td>${label}</td>${s.persons.map(p => `<td class="r">${f(s.allowance[p])}</td>`).join('')}</tr>`;
  const R = s.result; const parts = [['고정지출 이체', R.spent.fixedCash, 'a'], ['카드 결제', R.spent.card, 'b'], ['할부 납입', R.spent.inst, 'd'], ['통장에서 쓴 돈', R.spent.bank, 'f'], [s.sharedBudget ? '남은 예산' : '결제 전 고정지출', R.remain.total, 'c']].filter(p => p[1] > 0);
  const vRate = s.sharedBudget ? s.sharedActual / s.sharedBudget : null; const unsettled = C.unsettled(S.ctx);
  const cf = s.cashflow; let marked = false; const upc = cf.tracked ? cf.rows.filter(t => !t.actual) : []; const lastA = [...cf.rows].reverse().find(r => r.actual); const nowBal = lastA ? lastA.bal : cf.start;
  const rcAll = S.ctx.rows.filter(r => r.useMonth === m && !r.spreadPart).sort((a, b) => (b.used_date + b.used_time).localeCompare(a.used_date + a.used_time) || b.id - a.id); const recent = rcAll.slice(0, 5), recentAll = rcAll.length;
  // 지난 실제 내역은 접어 두고, 지금 잔액부터 앞으로의 흐름이 먼저 보이게 한다 (펼치면 바로 확인)
  const pastN = cf.rows.filter(r => r.actual).length, futN = cf.rows.length - pastN, fold = pastN > 0 && futN > 0;
  const lastAct = fold ? [...cf.rows].reverse().find(r => r.actual) : null;
  const pastIn = fold ? cf.rows.filter(r => r.actual).reduce((a, r) => a + r.inn, 0) : 0, pastOut = fold ? cf.rows.filter(r => r.actual).reduce((a, r) => a + r.out, 0) : 0;
  const cvLabel = cf.covered ? `${Number(cf.covered.slice(5, 7))}월 ${Number(cf.covered.slice(8))}일` : '';
  const tlRows = cf.rows.map(t => { let pre = ''; if (!marked && !t.actual && cf.rows.some(r => r.actual)) { marked = true; pre = `<div class="cf-now"><span>지금 잔액 <small>${cvLabel}까지 통장 내역</small></span><b class="${lastAct && lastAct.bal < 0 ? 'neg' : ''}">${lastAct ? won(lastAct.bal) : ''}</b></div><div class="cf-div">앞으로 나가고 들어올 돈</div>`; }
    const det = t.detail ? t.detail.map(d => `${esc(d.name)} ${won(d.amount)}`).join(' · ') : t.note ? esc(t.note) : ''; const inn = C.num(t.inn);
    return `${pre}<div class="cf-row${t.actual ? ' past' : ' plan'}${t.actual && fold ? ' cfpast' : ''}${t.next ? ' nextpay' : ''}"><span class="cf-d">${t.day}일</span>
      <div class="bk-t"><b>${who(t.person)}${esc(t.label)}</b><span>${t.actual ? (t.category ? tag(t.category, 'cat') : tag('! 미분류', 'warn')) : tag(t.estimated ? '예정 · 승인기준' : '예정', 'wait')}${det ? `<small>${det}</small>` : ''}</span></div>
      <div class="bk-a"><b class="${inn ? 'pos' : ''}">${inn ? '+' + won(inn) : t.out ? '−' + won(t.out) : ''}</b>${t.bal === null ? '' : `<small class="${t.bal < 0 ? 'neg' : ''}">${t.bal < 0 ? '▲ ' : ''}${won(t.bal)}</small>`}</div></div>`; }).join('');
  const vrow = (name, sub, actual, budget, perDay) => { if (!budget) return `<div class="vrow"><div class="vhead"><b>${name}</b><span><b>${won(actual)}</b> <small>실비</small></span></div>${sub ? `<div class="vfoot"><span>${sub}</span><span></span></div>` : ''}</div>`; const left = budget - actual; return `<div class="vrow"><div class="vhead"><b>${name}</b><span><b>${won(actual)}</b> <small>/ ${won(budget)}</small></span></div>${bar(actual, budget)}<div class="vfoot"><span>${left < 0 ? tag(`▲ 초과 ${won(-left)}`, 'over') : `남음 ${won(left)}`}${sub ? ` · ${sub}` : ''}</span><span>${perDay === null || perDay === undefined ? '' : `하루 ${won(perDay)}`}</span></div></div>`; };
  return `
  <section class="bk-hero hm-hero"><div class="bk-main"><span>${R.open ? `${mo}월, 지금까지 남은 돈` : `${mo}월에 남은 돈`}${closed ? ' <small>마감됨</small>' : ''}</span><b class="${R.leftNow < 0 ? 'neg' : ''}">${R.leftNow < 0 ? '▲ ' : ''}${won(R.leftNow)}<small>원</small></b>
      <div class="hm-eq"><div class="tap" data-act="breakdown" data-k="income" role="button" tabindex="0"><span>들어온 돈</span><b>${won(s.income)}</b></div><i>−</i><div class="tap" data-act="breakdown" data-k="spent" role="button" tabindex="0"><span>쓴 돈</span><b>${won(R.spent.total)}</b></div></div>
      ${R.open && R.remain.total ? `<div class="hm-after tap" data-act="breakdown" data-k="remain" role="button" tabindex="0"><span>${s.sharedBudget ? '남은 예산' : '결제 전 고정지출'} <b>${won(R.remain.total)}</b>${s.sharedBudget ? '까지 쓰면' : '까지 빼면'}</span><b class="${s.canSave < 0 ? 'neg' : ''}">${s.canSave < 0 ? '▲ ' : ''}${won(s.canSave)}</b></div>` : ''}</div>
    <div class="hm-side"><div class="hm-sh"><span class="bk-ct">어디에 썼나</span><span class="hm-sl"><a href="#/more/calendar">달력 ›</a><a href="#/more/trend">월별 추이 ›</a></span></div>${spendDonut(s, true, 7)}
      ${isCur ? `<div class="hm-day"><span>오늘 ${mo}월 ${td}일 · ${s.daysLeft}일 남음</span><i><em style="width:${Math.round(td / C.daysIn(m) * 100)}%"></em></i></div>` : ''}</div></section>
  ${s.sharedBudget || s.persons.length ? `<div class="hm-bud">${allowStrip(s)}${progressBox(s, m)}</div>` : ''}
  ${todo.length ? `<section class="card hm-todo"><div class="sechead"><h2>확인할 것 ${todo.length}가지</h2><span class="muted small">누르면 해당 화면으로 이동해요</span></div><div class="todos">${todo.map(t => { const inner = `<b class="tn">!</b><div><strong>${esc(t[1])} <em>${esc(t[2])}</em></strong><small>${esc(t[3])}</small></div>${t[4] ? '<i>›</i>' : ''}`; return t[4] ? `<a class="todoitem" href="${t[4]}" data-act="todo" data-flash="${t[5]}" ${t[6] !== undefined ? `data-kind="${t[6]}"` : ''}>${inner}</a>` : `<div class="todoitem">${inner}</div>`; }).join('')}</div></section>` : `<section class="card hm-todo ok"><div class="sechead"><h2>확인할 것</h2></div><div class="empty">✔ 지금은 확인할 게 없어요.</div></section>`}
  <div class="hm-tiles">${isCur && C.cashPlan(S.ctx) ? (p => `<button type="button" class="hm-tile" data-act="goCash"><span>${Number(p.until.slice(5, 7))}월 말까지 더 쓸 수 있는 돈</span><b class="${p.low < 0 ? 'neg' : ''}">${p.low < 0 ? '▲ ' : ''}${won(p.low)}</b><small>${p.low < 0 ? '이만큼 모자라요' : '카드값·고정지출을 다 낸 뒤'} ›</small></button>`)(C.cashPlan(S.ctx)) : `<a class="hm-tile" href="#/bank"><span>모임통장 월말 예상 잔액</span><b class="${cf.end < 0 || cf.low < 0 ? 'neg' : ''}">${cf.end === null ? '-' : won(cf.end)}</b><small>${cf.nextSalary ? `다음 달 월급을 빼면 ${won(cf.end - cf.nextSalary)}` : !cf.tracked ? '잔액을 계산하지 않는 달' : `가장 적을 때 ${won(cf.low)}`}</small></a>`}
    <a class="hm-tile" href="#/fixed"><span>고정지출 이체</span><b>${s.fixedCash.filter(f => f.done).length} / ${s.fixedCash.length}<small>건 완료</small></b><small>모두 ${won(s.fixedCashTotal)}</small></a>
    <a class="hm-tile" href="#/cards"><span>${mo}월 카드 결제</span><b>${won(s.cardTotal)}</b><small>${ck.unclassified ? `분류 안 된 ${ck.unclassified}건` : '모두 분류했어요'}</small></a>
    <a class="hm-tile" href="#/more/goals"><span>저축 목표</span><b>${pct(g.rate)}</b><small>${won(g.achieved)} / ${won((S.ctx.goals || {}).target)}</small></a></div>
  <div class="grid2"><div class="col">
  <section class="card flush"><div class="listhead hm-lh"><span><b>최근 결제</b> · ${mo}월 ${recentAll}건 중 ${recent.length}건</span><a class="link" href="#/cards">전체 보기 ›</a></div>
    ${recent.length ? recent.map(r => `<div class="cf-row hm-rc${r.canceled ? ' cancel' : ''}" data-act="cardEdit" data-id="${r.id}" role="button" tabindex="0"><span class="cf-d">${Number(r.used_date.slice(5, 7))}/${Number(r.used_date.slice(8))}</span><div class="bk-t"><b>${who(r.person)}${esc(r.label || r.merchant)}</b><span>${r.fixed ? tag('고정', 'fix') : r.category ? tag(r.category, 'cat') : tag('분류 안 됨', 'warn')}${/^임시/.test(r.status || '') ? tag('임시', 'tmp') : ''}<small>${esc(r.card)}</small></span></div><div class="bk-a"><b>${won(r.applied)}</b></div></div>`).join('') : `<div class="empty">${mo}월 카드 결제가 아직 없어요.</div>`}</section>
  </div><div class="col">
  ${isCur && C.cashPlan(S.ctx) ? cashCard(C.cashPlan(S.ctx)) : `<section class="card flush"><div class="listhead hm-lh"><span><b>앞으로 나갈 돈</b>${upc.length ? ` · ${upc.length}건` : ''}</span><a class="link" href="#/bank">통장 보기 ›</a></div>
    ${!cf.tracked ? '<div class="empty">잔액을 계산하지 않는 달이에요.</div>' : `<div class="cf-now"><span>지금 모임통장 잔액${cvLabel ? ` <small>${cvLabel}까지</small>` : ''}</span><b class="${nowBal < 0 ? 'neg' : ''}">${won(nowBal)}</b></div>
    ${upc.length ? upc.map(t => { const inn = C.num(t.inn); const det = t.detail ? t.detail.map(d => `${esc(d.name)} ${won(d.amount)}`).join(' · ') : t.note ? esc(t.note) : ''; return `<div class="cf-row plan"><span class="cf-d">${t.day}일</span><div class="bk-t"><b>${who(t.person)}${esc(t.label)}</b>${det ? `<span><small>${det}</small></span>` : ''}</div><div class="bk-a"><b class="${inn ? 'pos' : ''}">${inn ? '+' + won(inn) : '−' + won(t.out)}</b>${t.bal === null ? '' : `<small class="${t.bal < 0 ? 'neg' : ''}">${t.bal < 0 ? '▲ ' : ''}${won(t.bal)}</small>`}</div></div>`; }).join('') : `<div class="empty">${mo}월에 남은 예정이 없어요.</div>`}
    <div class="cf-now end"><span>월말 예상 잔액${cf.nextSalary ? ` <small>다음 달 월급을 빼면 ${won(cf.end - cf.nextSalary)}</small>` : ''}</span><b class="${cf.end < 0 ? 'neg' : ''}">${won(cf.end)}</b></div>`}</section>`}
  </div></div>
  <div class="hm-rest">
  ${!(s.sharedBudget || s.persons.length) ? '' : sec(s.persons.length ? '예산 · 용돈' : '예산', `<div class="vlist">${s.variable.filter(v => v.budget || v.actual || !/식대$/.test(v.cat)).map(v => vrow(esc(v.cat), '', v.actual, v.budget, v.perDay)).join('')}
    ${s.persons.map(p => { const a = s.allowance[p]; return vrow(`${who(p)}${p} 용돈`, [a.meal ? `기본 ${won(a.base)} + 식대 ${won(a.meal)}` : '', a.deducted ? `지난달 가불 ${won(a.deducted)} 차감` : '', a.viaCard ? '카드로 사용' : ''].filter(Boolean).join(' · '), a.used + a.advance + a.deducted, a.budget, null); }).join('')}</div>
    <table class="tbl mt"><tbody>
    ${s.persons.filter(p => s.allowance[p].advance).map(p => `<tr><td>${who(p)}${p} 가불 <small class="muted">다음 달 용돈에서 차감</small></td><td class="r">${won(s.allowance[p].advance)}</td></tr>`).join('')}
    <tr><td>할부 <small class="muted">이번 달 몫</small></td><td class="r">${won(s.instNext)}</td></tr>
    <tr><td>기타 <small class="muted">카드</small></td><td class="r">${won(s.etc)}</td></tr>
    ${s.misc ? `<tr><td>분류 안 됨 <small class="muted">카드</small></td><td class="r">${won(s.misc)}</td></tr>` : ''}
    ${s.bankMisc ? `<tr><td>기타 <small class="muted">통장·현금</small></td><td class="r">${won(s.bankMisc)}</td></tr>` : ''}${s.bankFamily ? `<tr><td>경조사·가족 <small class="muted">통장</small></td><td class="r">${won(s.bankFamily)}</td></tr>` : ''}
    <tr class="sum"><td>카드 결제 합계 <small class="muted">결제월 기준</small></td><td class="r">${won(s.cardTotal)}</td></tr></tbody></table>`, `<a class="link" href="#/more/budget">예산 편집</a>`)}
  ${!s.persons.length ? '' : sec('용돈 이체 계산', `<table class="tbl"><thead><tr><th></th>${s.persons.map(p => `<th class="r">${who(p)}${p}</th>`).join('')}</tr></thead><tbody>
    ${alRow('기본 용돈', a => won(a.base) + (a.viaCard ? '<br><small class="muted">카드 예산에 합산</small>' : ''))}${ms.allowance_deduct_card !== false ? alRow('− 전월 카드 용돈 중 식대 예산 초과분', a => won(Math.min(a.cardDeduct, a.base)) + `<br><small class="muted">전월 ${won(a.prevUsed)}${a.prevMeal ? ` − 식대 ${won(a.prevMeal)}` : ''}${a.prevOver ? ` · 초과 ${won(a.prevOver)}은 개인 부담` : ''}</small>`) : ''}${alRow('− 전월 가불', a => won(a.prevAdvance))}${alRow('− 이월된 가불', a => won(a.prevCarry))}
    ${alRow('<b>= 이번 달 이체액</b>', a => a.viaCard ? `<b>0</b><br><small class="muted">이체 없이 카드로 사용</small>` : `<b>${won(a.transfer)}</b>`, 'sum')}${alRow('다음 달로 이월되는 가불', a => won(a.carryOver))}</tbody></table>
    <p class="muted small">카드 분류는 "용돈" 하나로 통일하고, 예산은 기본 용돈 + 식대 예산을 합쳐서 봅니다. 예산을 넘겨 쓴 금액은 표시만 하고 넘기지 않습니다(개인 부담). "용돈가불"만 다음 달 이체액에서 빼고, 다 못 갚으면 이월합니다.</p>`)}
  ${unsettled.length ? sec(`정산 미수 ${unsettled.length}건 · ${won(unsettled.reduce((a, r) => a + r.settle, 0))}원`, `<p class="muted small">받은 돈은 모임통장(월급 통장)에 넣습니다. 받은 건을 체크하고 한 번에 "받음" 처리하세요.</p><table class="tbl settletbl"><tbody>${unsettled.map(r => `<tr><td class="c ckcell"><input type="checkbox" class="settleck" data-id="${r.id}" data-amt="${r.settle}" aria-label="선택"></td><td>${who(r.person)}${esc(r.label || r.merchant)}<br><small class="muted">${r.used_date} · ${esc(r.card)}${r.memo ? ' · ' + esc(r.memo) : ''}</small></td><td class="r">${won(r.settle)}</td><td class="c"><button class="btn ghost sm" data-act="settleDone" data-id="${r.id}">받음</button></td></tr>`).join('')}</tbody></table><div class="actions settleact"><span class="muted small" id="settleSum">선택 없음 — 누르면 ${unsettled.length}건 전체</span><button class="btn" data-act="settleBulk">묶어서 받음</button></div>`) : ''}
  ${s.events.length ? sec('이번 달 가족행사', s.events.map(e => `<div class="line"><span>${esc(e.event)} (${esc(e.target)})</span><b>${won(e.amount)}</b></div>`).join('')) : ''}
  </div>
`;
}
function viewFixed() {
  const m = S.month, mo = Number(m.slice(5)), s = C.monthSummary(S.ctx, m); const cash = s.fixedCash.map((f, i) => ({ ...f, i })).sort((a, b) => (a.day || 99) - (b.day || 99));
  const cashReal = cash.filter(f => !f.viaCard); const doneN = cashReal.filter(f => f.done).length, cashLeft = cashReal.filter(f => !f.done).reduce((a, f) => a + f.transfer, 0);
  const paid = s.fixedCard.filter(f => f.status !== '대기'), wait = s.fixedCard.filter(f => f.status === '대기'); const waitAmt = wait.reduce((a, f) => a + C.num(f.budget), 0);
  const cardSum = s.fixedCardActual + waitAmt; const total = s.fixedCashTotal + cardSum; const doneAmt = (s.fixedCashTotal - cashLeft) + s.fixedCardActual; const today = C.todayStr(), cur = today.slice(0, 7), td = Number(today.slice(8));
  const late = f => m === cur && !f.done && f.day && f.day < td;
  const cashRow = f => `<div class="fx-row${f.done ? ' done' : ''}${late(f) ? ' late' : ''}">${f.viaCard ? '<span class="fx-ck card" aria-hidden="true">카드</span>' : `<button class="fx-ck${f.done ? ' on' : ''}" data-act="fixedDone" data-i="${f.i}" title="이체 완료 기록" aria-label="${esc(f.name)} ${f.done ? '완료됨' : '미완료'}">${f.done ? '✔' : ''}</button>`}
      <div class="bk-t"><b>${who(f.person)}${esc(f.name)}</b><span><small>${f.day ? `매월 ${f.day}일` : '날짜 없음'} · ${esc(f.account || '')}${f.note ? ' · ' + esc(f.note) : ''}</small></span></div>
      <div class="bk-a"><b>${f.viaCard ? '<span class="muted">카드 사용</span>' : won(f.transfer)}</b>${late(f) ? '<small class="neg">날짜 지남</small>' : f.done ? '<small>완료</small>' : ''}</div></div>`;
  const cardRow = f => { const w = f.status === '대기'; return `<div class="fx-row${w ? '' : ' done'}${fl('fixedwait', w)}"><span class="fx-ck st${w ? '' : ' on'}" aria-hidden="true">${w ? '' : '✔'}</span>
      <div class="bk-t"><b>${who(f.person)}${esc(f.name)}</b><span><small>${f.date ? `${Number(f.date.slice(5, 7))}/${Number(f.date.slice(8))} 결제` : f.expDay ? `~${f.expDay === 31 ? '말' : f.expDay}일 예상` : '결제일 미정'} · ${esc(f.card || '카드 미정')}${f.due ? ' · ' + esc(f.due) : ''}</small></span></div>
      <div class="bk-a"><b class="${w ? 'muted' : ''}">${w ? won(f.budget) : won(f.actual)}</b>${w ? '<small>예상 · 대기</small>' : f.status === '일치' || !C.num(f.budget) ? '<small>결제됨</small>' : `<small class="${f.diff > 0 ? 'neg' : 'pos'}">예상보다 ${signed(f.diff)}</small>`}</div></div>`; };
  return `<section class="bk-hero fx-hero"><div class="bk-main"><span>${mo}월 고정지출 <small>이체 ${cashReal.length}건 + 카드 ${s.fixedCard.length}건</small></span><b>${won(total)}<small>원</small></b>
      <div class="lh-bar"><i style="width:${total ? Math.round(doneAmt / total * 100) : 0}%"></i></div><em class="fx-em">${won(doneAmt)} 나감 · <b>${won(total - doneAmt)}</b> 남음</em></div>
    <div class="lh-side fx-side"><div><span>이체 (현금)</span><b>${won(s.fixedCashTotal)}</b><small>${doneN} / ${cashReal.length} 완료 · 남은 ${won(cashLeft)}</small></div><div><span>카드 고정</span><b>${won(cardSum)}</b><small>${paid.length} / ${s.fixedCard.length} 결제 · 대기 ${won(waitAmt)}</small></div></div></section>
  <div class="grid2"><div class="col"><section class="card flush"><div class="listhead fx-lh"><span><b>이체 (현금)</b> · ${cashReal.length}건</span><a class="link" href="#/more/master">항목 편집</a></div>
      ${cash.length ? cash.map(cashRow).join('') : '<div class="empty">고정 이체 항목이 없습니다.</div>'}
      <div class="fx-row sum"><span class="fx-ck none"></span><div class="bk-t"><b>합계</b></div><div class="bk-a"><b>${won(s.fixedCashTotal)}</b><small>${doneN}/${cashReal.length} 완료</small></div></div></section>
      <p class="muted small">동그라미는 확인용 완료 표시예요. 눌러도 통장 잔액은 바뀌지 않아요. 잔액은 은행 내역과 토스 알림으로만 바뀝니다. 다시 누르면 표시가 풀려요.</p></div>
  <div class="col"><section class="card flush"><div class="listhead fx-lh"><span><b>카드 고정</b> · ${s.fixedCard.length}건</span><a class="link" href="#/more/master">항목 편집</a></div>
      ${s.fixedCard.length ? [...wait, ...paid].map(cardRow).join('') : '<div class="empty">카드 고정 항목이 없습니다.</div>'}
      ${s.fixedCardOther.length ? `<div class="fx-row"><span class="fx-ck st warn" aria-hidden="true">!</span><div class="bk-t"><b>그 외 고정 표시 ${s.fixedCardOther.length}건</b><span><small>항목명이 목록에 없어요 · 카드 내역에서 항목 확인</small></span></div><div class="bk-a"><b>${won(s.fixedCardOther.reduce((a, r) => a + r.applied, 0))}</b></div></div>` : ''}
      <div class="fx-row sum"><span class="fx-ck none"></span><div class="bk-t"><b>합계</b></div><div class="bk-a"><b>${won(cardSum)}</b><small>결제 ${won(s.fixedCardActual)} + 대기 ${won(waitAmt)}</small></div></div></section>
      <p class="muted small">"대기"는 이번 달에 그 항목으로 표시된 카드 결제가 아직 없다는 뜻입니다. 카드 알림이나 파일이 들어오면 자동으로 채워집니다.</p></div></div>`;
}
function billTable(s, editable = false) {
  const items = editable ? C.billInstItems(S.ctx, s.month) : [];
  return `<table class="tbl"><thead><tr><th>카드</th><th class="r hide-s">결제일</th><th class="r">일시불</th><th class="r">할부</th><th class="r">승인기준</th><th class="r">실제청구</th>${editable ? '<th class="r hide-s">차액</th>' : ''}</tr></thead><tbody>
  ${s.bills.map(b => { const mine = items.filter(i => i.card === b.card); const open = editable && S.billOpen === s.month + '|' + b.card && mine.length;
    return `<tr class="${fl('billmissing', b.actual === null && b.expected > 0).trim()}${fl('billover', b.discount !== null && b.discount < 0)}"><td>${who(b.person)}${esc(b.card)}</td><td class="r hide-s">${b.payDay}일</td><td class="r">${won(b.lumpNet)}</td><td class="r">${editable && mine.length ? `<button class="exp" data-act="billOpen" data-card="${esc(s.month + '|' + b.card)}" aria-expanded="${open ? 'true' : 'false'}">${open ? '▾' : '▸'} ${won(b.installment)} <small>${mine.length}건</small></button>` : won(b.installment)}</td><td class="r"><b>${won(b.expected)}</b></td>
    <td class="r">${editable ? `<input class="billin" data-money inputmode="numeric" autocomplete="off" data-month="${s.month}" data-card="${esc(b.card)}" value="${b.actual === null ? '' : fmtDigits(b.actual)}" placeholder="청구서 금액">` : (b.actual === null ? tag('대기', 'wait') : won(b.actual))}</td>
    ${editable ? `<td class="r hide-s">${b.discount === null ? '' : (b.discount < 0 ? tag(`▲ ${won(-b.discount)} 더 청구`, 'over') : b.discount > 0 ? `−${won(b.discount)}` : tag('✔ 일치', 'ok'))}</td>` : ''}</tr>
    ${open ? `<tr class="sub"><td colspan="7"><table class="tbl sm"><thead><tr><th>할부 항목</th><th class="c">회차</th><th class="r">총액</th><th class="r">이번 달 납입</th></tr></thead><tbody>${mine.map(i => `<tr><td>${esc(i.name)}</td><td class="c">${i.nth}/${i.K}</td><td class="r">${won(i.total)}</td><td class="r">${won(i.amount)}</td></tr>`).join('')}</tbody></table></td></tr>` : ''}`; }).join('')}
  <tr class="sum"><td>합계</td><td class="hide-s"></td><td class="r">${won(s.billTotal.lump)}</td><td class="r">${won(s.billTotal.installment)}</td><td class="r">${won(s.billTotal.expected)}</td><td class="r">${s.billTotal.actual === null ? '' : won(s.billTotal.actual)}</td>${editable ? `<td class="r hide-s">${s.billTotal.discount === null ? '' : signed(-s.billTotal.discount)}</td>` : ''}</tr></tbody></table>`;
}
// ---------- 카드 (사용 내역 + 카드대금 합친 화면)
const paidThis = (s, m) => m < C.todayStr().slice(0, 7) || C.todayStr() > `${m}-${String(Math.max(1, ...s.bills.filter(b => b.final).map(b => b.payDay))).padStart(2, '0')}` ? '나간' : '나갈';
function viewCardHub() {
  const m = S.month, mo = Number(m.slice(5)), s = C.monthSummary(S.ctx, m), tab = S.sub === 'bills' ? 'bills' : 'use'; const all = S.ctx.rows.filter(r => r.useMonth === m);
  const un = all.filter(r => r.unclassified).length, tmp = all.filter(r => /^임시/.test(r.status || '') && !r.spreadPart).length; const nx = C.monthSummary(S.ctx, C.addMonth(m, 1));
  const fin = x => x.bills.reduce((a, b) => a + b.final, 0), due = fin(s); const f = S.cardFilter; // 청구서를 넣은 카드는 청구액, 아직이면 예상액
  const nmo = Number(C.addMonth(m, 1).slice(5)), pmo = Number(C.addMonth(m, -1).slice(5)); const nxDue = fin(nx);
  const cr = S.ctx.cards.map(c => { const mine = all.filter(r => r.card === c.name); const b = nx.bills.find(x => x.card === c.name) || {}; return { c, used: mine.reduce((a, r) => a + r.applied, 0), n: mine.filter(r => !r.spreadPart).length, pay: b.actual ?? b.expected ?? 0, est: b.actual == null, day: b.payDay || c.pay_day }; });
  // 쓴 돈과 나갈 돈이 다른 까닭: 지난 할부 회차·정산받을 몫은 더 나가고, 미리 갚은 돈은 빠진다
  const paidAll = nx.billTotal.actual !== null && nx.bills.every(b => b.actual !== null || !b.expected), out = paidThis(nx, C.addMonth(m, 1)); const dn = nx.bills.filter(b => b.final).map(b => b.payDay).sort((a, b) => a - b), days = dn.length ? (dn[0] === dn[dn.length - 1] ? `${nmo}/${dn[0]}` : `${nmo}/${dn[0]}~${dn[dn.length - 1]}`) : '';
  const old = nx.bills.reduce((a, b) => a + b.contInst + b.legacy, 0), stl = all.reduce((a, r) => a + C.num(r.settle), 0), pre = nx.bills.reduce((a, b) => a + b.prepaid, 0), disc = nx.bills.reduce((a, b) => a + C.num(b.discount), 0), etc = nxDue - (s.cardTotal + old + stl - pre - disc);
  const why = [[`${mo}월에 쓴 돈`, s.cardTotal, 1], ['지난 할부의 이번 회차', old], ['정산받는 몫 (카드사엔 전액 냄)', stl], ['미리 갚은 돈', -pre], ['카드사 할인', -disc], ['조정·기타', etc]].filter(x => x[2] || Math.round(x[1]));
  const tiles = `<section class="card flush cd-cards"><div class="cd-ch"><span>카드 ${cr.length}장</span><span><b>${mo}월에 쓴 돈</b><small>승인 기준</small></span><span><b>${nmo}월에 ${out} 돈</b><small>할부 포함</small></span></div>${cr.map(x => `<a href="#/cards" class="cd-row${f.card === x.c.name ? ' on' : ''}" data-act="cardPick" data-v="${esc(x.c.name)}" aria-label="${esc(x.c.name)} 내역만 보기">
      <div class="cd-n">${who(x.c.person)}<b>${esc(x.c.name.replace(/^(은경|영민)\s/, ''))}</b><small>${x.n}건</small></div>
      <div class="cd-u"><b>${won(x.used)}</b></div>
      <div class="cd-p"><b>${won(x.pay)}</b><small>${nmo}/${x.day}${x.est ? ' · 예상' : ''}</small></div></a>`).join('')}
    <div class="cd-row sum"><div class="cd-n"><b>합계</b></div><div class="cd-u"><b>${won(s.cardTotal)}</b></div><div class="cd-p"><b>${won(nxDue)}</b></div></div></section>`;
  return `<section class="bk-hero cd-hero"><div class="bk-main"><span class="cd-t"><b>${mo}월에 쓴 카드</b><small>승인된 결제 ${all.filter(r => !r.spreadPart).length}건 · 우리 몫만</small></span><b>${won(s.cardTotal)}<small>원</small></b>
      <div class="cd-pills">${un ? `<a href="#/cards" class="cd-pill warn" data-act="cardKind" data-v="un">! 미분류 ${un}건 분류하기 ›</a>` : '<span class="cd-pill ok">✔ 모두 분류됨</span>'}${tmp ? `<span class="cd-pill">임시 ${tmp}건 · 명세서 올리면 교체</span>` : ''}</div></div>
    <div class="bk-next cd-due"><span class="cd-t"><b>${nmo}월에 ${out} 카드값</b><small>${paidAll ? '청구서로 확인한 금액' : out === '나간' ? '명세서를 안 넣은 카드는 예상 금액' : '예상 금액 · 명세서가 나오면 확정'}${days ? ` · ${days} 출금` : ''}</small></span><b class="cd-dueb">${won(nxDue)}<small>원</small></b>
      ${Math.abs(etc) >= 1000 ? '' : `<details class="cd-why"><summary>쓴 돈과 왜 다른가요?</summary><ul>${why.map((x, k) => `<li><b>${x[0]}</b><em>${k ? (x[1] < 0 ? '−' : '+') : ''}${won(Math.abs(x[1]))}</em></li>`).join('')}<li class="sum"><b>${nmo}월에 ${out} 돈</b><em>${won(nxDue)}</em></li></ul></details>`}
      <div class="bk-end"><span>${pmo}월에 쓰고 ${mo}월에 ${paidThis(s, m)} 카드값</span><b>${won(due)}</b></div></div></section>
  ${tiles}
  <div class="cd-seg" role="tablist"><a href="#/cards" role="tab" aria-selected="${tab === 'use'}" class="${tab === 'use' ? 'on' : ''}">결제 내역 <small>${all.filter(r => !r.spreadPart).length}</small></a><a href="#/bills" role="tab" aria-selected="${tab === 'bills'}" class="${tab === 'bills' ? 'on' : ''}">청구 · 카드대금${s.billTotal.actual === null && s.billTotal.expected > 0 ? ' <small class="w">청구서 미입력</small>' : ''}</a></div>
  ${tab === 'bills' ? viewBills() : viewCards()}`;
}
// ---------- 카드
const kindMatch = (r, k) => !k ? true : k === 'un' ? r.unclassified : k === 'fixed' ? !!r.fixed : k === 'settle' ? r.settle > 0 : k === 'onnuri' ? r.onnuri > 0 : k === 'inst' ? (r.K > 1 && r.amount > 0) : r.category === k;
function cardRows() {
  const f = S.cardFilter; const rs = S.ctx.rows.filter(r => r.useMonth === S.month && (!f.card || r.card === f.card) && kindMatch(r, f.kind));
  return rs.sort((a, b) => (b.used_date + b.used_time).localeCompare(a.used_date + a.used_time) || b.id - a.id);
}
// 미분류 건의 선택 상태(저장 전). 처음 볼 때 자동분류 제안을 미리 선택해 둔다.
// 단계 선택값 → 저장할 값. 규칙이 '정산 대상'이면 전액 정산·메모·이름까지 같이 넣는다(한 번 고르면 해제)
function stagePatch(r, st) {
  const p = { category: st.category || '', fixed: !!st.fixed, label: st.fixed && st.label ? st.label : (st.settle && st.label ? st.label : (r.label || '')), memo: st.memo !== undefined ? st.memo.trim() : (r.memo || (st.settle ? st.ruleMemo || '' : '')) };
  if (st.settle && st.auto && !(r.settle > 0)) { p.settle = r.amount; p.settle_done = false; }
  return p;
}
function stageOf(r) {
  if (!S.stage[r.id]) { const sug = C.suggest(S.ctx, r); S.stage[r.id] = sug ? { category: sug.category, fixed: sug.fixed, label: sug.label, why: sug.why, auto: true, settle: !!sug.settle, ruleMemo: sug.memo || '' } : { category: '', fixed: false, label: '', auto: false }; }
  return S.stage[r.id];
}
const stagePending = (r, st) => !!(st.category || st.fixed || (st.memo !== undefined && st.memo !== (r.memo || '')));
function stageList() { return S.ctx.rows.filter(r => r.useMonth === S.month && r.unclassified).map(r => ({ r, st: stageOf(r) })).filter(x => stagePending(x.r, x.st)); }
// 여러 건 선택(체크박스 · PC 우클릭) → 카테고리 한 번에 바꾸기
function bulkBar(rs) {
  const cats = master().card_categories || []; const allOn = rs.length && rs.every(r => S.sel.has(r.id)); const own = bulkOwn().length;
  const n = S.bulkCat ? S.sel.size : own;
  return `<div class="applybar bulk on" id="bulkbar"><span><b>${S.sel.size}건</b> 선택 <small class="muted">${S.bulkCat ? '→ 모두 아래에서 고른 분류로 바뀝니다' : `· 각 줄에서 고른 분류 ${own}건 반영 (아래를 누르면 선택 전체를 한 분류로)`}</small></span>
    <div class="pick">${cats.map(c => `<button class="pk ${S.bulkCat === c ? 'on' : ''}" data-act="bulkPick" data-cat="${esc(c)}">${S.bulkCat === c ? '✔ ' : ''}${esc(c)}</button>`).join('')}<button class="pk fx ${S.bulkCat === '__fixed' ? 'on' : ''}" data-act="bulkPick" data-cat="__fixed">${S.bulkCat === '__fixed' ? '✔ ' : ''}고정</button><button class="pk ${S.bulkCat === '__none' ? 'on' : ''}" data-act="bulkPick" data-cat="__none">${S.bulkCat === '__none' ? '✔ ' : ''}미분류로</button></div>
    <div class="row gap"><button class="btn ghost sm" data-act="selAll">${allOn ? '전체 해제' : '보이는 것 전체 선택'}</button><button class="btn ghost sm" data-act="selClear">선택 해제</button><button class="btn" data-act="bulkApply" ${n ? '' : 'disabled'}>✔ ${n}건 반영</button></div></div>`;
}
// 선택한 건 중 각 줄에서 카테고리를 골라 둔 것(일괄 분류를 고르지 않았을 때 반영 대상)
function bulkOwn() { return [...S.sel].map(id => S.ctx.rows.find(r => r.id === id)).filter(r => r && r.unclassified && S.stage[r.id] && (S.stage[r.id].category || S.stage[r.id].fixed)); }
function applyBar() {
  const list = stageList(); const auto = list.filter(x => x.st.auto).length, mine = list.length - auto; const onUn = S.cardFilter.kind === 'un';
  if (!list.length) return `<div class="applybar" id="applybar"><span class="muted">미분류 건의 카테고리를 눌러 골라 두고, 다 고른 뒤 한 번에 반영하세요.</span></div>`;
  return `<div class="applybar on" id="applybar"><span><b>분류 대기 ${list.length}건</b> <small class="muted">${mine ? `직접 고른 ${mine}건` : ''}${mine && auto ? ' · ' : ''}${auto ? `자동 제안 ${auto}건` : ''} · 아직 저장 안 됨</small></span>
    ${onUn ? '' : `<button class="btn ghost" data-act="cardFilter" data-k="kind" data-v="un">미분류에서 확인</button>`}<button class="btn ghost" data-act="stageClear">제안 지우기</button><button class="btn" data-act="stageApply">✔ ${list.length}건 반영</button></div>`;
}
function viewCards() {
  const ms = master(); const all = S.ctx.rows.filter(r => r.useMonth === S.month); const rs = cardRows(); const f = S.cardFilter; const cats = ms.card_categories || []; const fixedNames = (ms.fixed_card || []).map(x => x.name);
  const chip = (k, v, label, n) => `<button class="chip ${f[k] === v ? 'on' : ''}" data-act="cardFilter" data-k="${k}" data-v="${esc(v)}">${esc(label)} <small>${n}</small></button>`;
  const inCard = all.filter(r => !f.card || r.card === f.card), inKind = all.filter(r => kindMatch(r, f.kind)); const nK = k => { const t = all.filter(r => kindMatch(r, k)).length; if (!f.card) return t; const c = inCard.filter(r => kindMatch(r, k)).length; return c === t ? t : `${c}/${t}`; };
  const unAll = all.filter(r => r.unclassified).length;
  const stage = r => { const st = stageOf(r); const sug = st.auto && (st.category || st.fixed); return `<div class="stage ${sug ? 'sug' : ''}" data-act="noop"><div class="pick">${sug ? `<span class="autob" title="${st.why === '규칙' ? '자동분류 규칙에 맞음' : '같은 가맹점의 지난 분류를 따름'}">자동 제안${st.settle ? ' · 정산 대상' + (st.ruleMemo ? ` (${esc(st.ruleMemo)})` : '') : ''}</span>` : ''}${cats.map(c => `<button class="pk ${st.category === c ? 'on' : ''}" data-act="stagePick" data-id="${r.id}" data-cat="${esc(c)}">${st.category === c ? '✔ ' : ''}${esc(c)}</button>`).join('')}<button class="pk fx ${st.fixed ? 'on' : ''}" data-act="stagePick" data-id="${r.id}" data-cat="__fixed">${st.fixed ? '✔ ' : ''}고정</button>
      ${st.fixed ? `<select class="stfix" data-id="${r.id}" aria-label="고정 항목">${options(fixedNames.includes(st.label) || !st.label ? fixedNames : [st.label, ...fixedNames], st.label, '고정 항목 선택')}</select>` : ''}</div>
      <input class="stmemo" data-id="${r.id}" placeholder="메모" maxlength="200" autocomplete="off" value="${esc(st.memo !== undefined ? st.memo : (r.memo || ''))}"></div>`; };
  const WD = ['일', '월', '화', '수', '목', '금', '토']; const dayHead = (r, k) => { if (k && rs[k - 1].used_date === r.used_date) return ''; const same = rs.filter(x => x.used_date === r.used_date); return `<div class="bk-dh cd-dh"><b>${Number(r.used_date.slice(5, 7))}월 ${Number(r.used_date.slice(8))}일 <small>${WD[new Date(r.used_date + 'T00:00:00').getDay()]}요일</small></b><span>${same.length}건 · <b>${won(same.reduce((a, x) => a + x.applied, 0))}</b></span></div>`; };
  return `<div class="cd-up"><label class="btn">카드사 파일 올리기<input type="file" id="cardfiles" accept=".xls,.xlsx,.html" multiple hidden></label><button class="btn ghost" data-act="cardNew">직접 추가</button><a class="link" href="#/more/master">자동분류 규칙</a><small class="muted">카드사 이용내역 파일을 그대로 올리면 새 건만 추가되고, 알림으로 들어온 임시 건은 명세서 값으로 바뀝니다.</small></div><div id="uploadResult"></div>
  <div class="cd-filter"><div class="cd-f1">${[['', '전체'], ['un', '미분류']].map(([v, l]) => `<button type="button" class="cd-fb${f.kind === v ? ' on' : ''}${v === 'un' && unAll ? ' warn' : ''}" data-act="cardFilter" data-k="kind" data-v="${v}"><span>${l}</span><b>${nK(v)}</b><small>건</small></button>`).join('')}</div>
    <div class="cd-f2"><span class="cd-fl">분류</span><div class="chips scroll">${[['fixed', '고정'], ...cats.map(c => [c, c])].filter(([v]) => f.kind === v || all.some(r => kindMatch(r, v))).map(([v, l]) => chip('kind', v, l, nK(v))).join('')}${[['inst', '할부'], ['settle', '정산']].filter(([v]) => f.kind === v || all.some(r => kindMatch(r, v))).map(([v, l], k) => (k === 0 ? '<i class="cd-sep"></i>' : '') + chip('kind', v, l, nK(v))).join('')}</div></div></div>
  <section class="card flush"><div class="listhead">${(() => { const sel = rs.filter(r => !r.spreadPart), on = sel.length && sel.every(r => S.sel.has(r.id)), some = !on && sel.some(r => S.sel.has(r.id)); return `<button class="ck allck ${on ? 'on' : some ? 'some' : ''}" data-act="selAll" role="checkbox" aria-checked="${on ? 'true' : some ? 'mixed' : 'false'}" aria-label="보이는 ${sel.length}건 전체 선택" title="보이는 ${sel.length}건 전체 선택">${on ? '✔' : some ? '−' : ''}</button>`; })()}<span>${f.card ? `<button type="button" class="cd-fc" data-act="cardFilter" data-k="card" data-v="">${esc(f.card)} ✕</button> ` : ''}${rs.length}건${S.sel.size ? ` · <b class="selc">${S.sel.size}건 선택</b>` : ''}</span><b>반영액 ${won(rs.reduce((a, r) => a + r.applied, 0))}원</b></div>
  ${rs.length ? rs.map((r, k) => `${dayHead(r, k)}<div class="item ${r.canceled ? 'cancel' : ''}${fl('un', r.unclassified)}${fl('settle', r.settle > 0 && !r.settle_done)}${fl('inst', r.K > 1 && r.amount > 0)}" data-act="cardEdit" data-id="${r.id}"${r.spreadPart ? '' : ` data-sel="${S.sel.has(r.id) ? 1 : 0}"`}>
    <div class="i1">${r.spreadPart ? '<span class="ck ghostck" aria-hidden="true">↻</span>' : `<button class="ck ${S.sel.has(r.id) ? 'on' : ''}" data-act="selToggle" data-id="${r.id}" role="checkbox" aria-checked="${S.sel.has(r.id)}" aria-label="선택">${S.sel.has(r.id) ? '✔' : ''}</button>`}<span class="d dt tm">${r.used_time && r.used_time !== '00:00' ? esc(String(r.used_time).slice(0, 5)) : '<i>-</i>'}</span>${who(r.person)}<span class="m">${esc(r.label || r.merchant)}</span><b class="a">${won(r.applied)}</b></div>
    <div class="i2"><span>${esc(r.card)}${r.label ? ' · ' + esc(r.merchant) : ''}${r.K > 1 ? ` · ${r.K}개월 할부${r.auto ? ` (총 ${won(r.amount)})` : ''}` : ''}${r.spread ? (r.spreadPart ? ` · ${Number(r.used_date.slice(5, 7))}월 결제 ${won(r.spreadFirst + r.spreadLater * (r.spread - 1))} 나눠 반영 ${r.spreadPart}/${r.spread}회` : ` · 일시불 ${won(r.amount)} → 예산 ${r.spread}개월 나눠 반영 1/${r.spread}회`) : ''}${r.canceled ? ' · 취소' : ''}${r.adjustment ? ` · 조정 ${signed(r.adjustment)}` : ''}${r.prepaid ? ` · 선결제 ${won(r.prepaid)}` : ''}${r.settle ? ` · 정산 −${won(r.settle)}(${r.settle_done ? '받음' : '미수'})` : ''}${r.onnuri ? ` · 온누리 ${won(r.onnuri)}` : ''}${r.memo && !r.unclassified ? ' · ' + esc(r.memo) : ''}</span>
      <span>${/^임시/.test(r.status || '') ? tag('임시 · 명세서 전', 'tmp') : ''}${r.K > 1 && r.amount > 0 && !r.spreadPart ? (r.inst_checked ? tag('할부 확인됨', 'ok') : `<button type="button" class="miniok" data-act="instOk" data-id="${r.id}">✔ 할부 맞음</button>`) : ''}${r.fixed ? tag('고정', 'fix') : ''}${r.category ? tag(r.category, 'cat') : (r.unclassified ? tag('미분류', 'warn') : '')}</span></div>
    ${r.unclassified ? stage(r) : ''}</div>`).join('') : '<div class="empty">이 조건의 카드 내역이 없습니다.</div>'}</section>
  ${S.sel.size ? bulkBar(rs) : unAll ? applyBar() : ''}`;
}
function cardModal(r) {
  const ms = master(); const isNew = !r; r = r || { card: (ms.cards[0] || {}).name, used_date: C.todayStr().slice(0, 7) === S.month ? C.todayStr() : `${S.month}-01`, merchant: '', amount: 0, category: '', fixed: false, label: '', adjustment: 0, prepaid: 0, memo: '', source: 'manual', inst_months: 0, settle: 0, settle_done: false, onnuri: 0, onnuri_shared: false };
  openModal(`<div class="mhead"><h2>${isNew ? '카드 내역 추가' : '카드 내역'}</h2><button type="button" class="mx" data-act="modalClose" aria-label="닫기">✕</button></div>
  ${isNew ? '' : `<div class="rawinfo"><b>${who(r.person)}${esc(r.merchant)}</b><span>${esc(r.card)} · ${r.used_date} ${esc(r.used_time || '')} · 승인번호 ${esc(r.approval_no || '-')}</span><span>이용금액 ${won(r.raw_amount)}원${r.K > 1 ? ` · ${r.K}개월 할부${r.auto ? ` (첫 달 ${won(r.first)}, 이후 월 ${won(r.later)})` : ''}` : ''}${r.status ? ' · ' + esc(r.status) : ''}${r.pay_due ? ' · 결제예정 ' + r.pay_due : ''}</span></div>`}
  <form id="cardform" class="form" autocomplete="off">
  ${isNew ? `<label>카드<select name="card">${options((ms.cards || []).map(c => c.name), r.card)}</select></label><label>사용일${dateInput('used_date', r.used_date, S.month)}</label><label class="full">가맹점<input name="merchant" required maxlength="100" autocomplete="off"></label><label>금액${moneyInput('amount', '', 'required')}</label><label>할부 개월 (일시불 0)<input name="inst_months" inputmode="numeric" value="0" autocomplete="off"></label>` : ''}
  <div class="full"><span class="lbl">카테고리</span><div class="chips" id="catchips">${['', ...(ms.card_categories || [])].map(c => `<button type="button" class="chip ${r.category === c ? 'on' : ''}" data-cat="${esc(c)}">${c || '없음'}</button>`).join('')}</div></div>
  <label class="chk"><input type="checkbox" name="fixed" ${r.fixed ? 'checked' : ''}> 고정지출</label>
  <label>내용 (고정 항목명·설명)<input name="label" list="fixednames" value="${esc(r.label)}" maxlength="60" autocomplete="off"><datalist id="fixednames">${(ms.fixed_card || []).map(f => `<option value="${esc(f.name)}">`).join('')}</datalist></label>
  <label class="full">메모<input name="memo" value="${esc(r.memo)}" maxlength="200" autocomplete="off"></label>
  <div class="full grp"><span class="lbl">정산 · 같이 쓰고 내 카드로 결제한 경우</span><div class="form in"><label>정산 받을 금액 (타인 몫)${moneyInput('settle', r.settle || '')}</label><label class="chk"><input type="checkbox" name="settle_done" ${r.settle_done ? 'checked' : ''}> 정산 받음</label></div></div>
  <div class="actions full">${!isNew && r.source === 'manual' ? '<button type="button" class="btn danger" id="carddel">삭제</button>' : ''}<button type="button" class="btn ghost" data-act="modalClose">닫기</button><button class="btn">저장</button></div></form>`, sheet => {
    let cat = r.category; sheet.querySelectorAll('#catchips .chip').forEach(b => b.onclick = () => { cat = b.dataset.cat; sheet.querySelectorAll('#catchips .chip').forEach(x => x.classList.toggle('on', x === b)); });
    sheet.querySelector('#cardform').onsubmit = e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); const el = e.target.elements;
      const patch = { category: cat, fixed: el.fixed.checked, label: f.label.trim(), memo: f.memo.trim(), settle: Math.max(0, toNum(f.settle)), settle_done: el.settle_done.checked && toNum(f.settle) > 0 };
      let date = null; if (isNew) { date = parseDate(f.used_date, S.month); if (!date) return toast('사용일을 확인해 주세요. 예: 1113 또는 2026-11-13', true); }
      run(async () => {
        if (isNew) { const amt = toNum(f.amount); const c = ms.cards.find(c => c.name === f.card) || {}; const [row] = await S.store.insertCards([{ ...patch, card: f.card, person: c.person || '', used_date: date, merchant: f.merchant.trim(), raw_amount: amt, amount: amt, inst_months: Number(f.inst_months) || 0, source: 'manual', approval_no: '', canceled: false, status: '', issuer_discount: 0, used_time: '' }]); S.data.card_tx.push(row); }
        else { const row = await S.store.updateCard(r.id, patch); Object.assign(S.data.card_tx.find(x => x.id === r.id), row); delete S.stage[r.id]; }
        closeModal(); rebuild(); render();
      }, '저장했습니다.'); };
    const del = sheet.querySelector('#carddel'); if (del) del.onclick = () => { if (!confirm('이 내역을 삭제할까요?')) return; run(async () => { await S.store.deleteCard(r.id); S.data.card_tx = S.data.card_tx.filter(x => x.id !== r.id); closeModal(); rebuild(); render(); }, '삭제했습니다.'); };
  });
}
async function handleBankFile(file, password) {
  let buf = new Uint8Array(await file.arrayBuffer());
  try {
    if (isEncryptedOffice(XLSX, buf)) {
      if (!password) return openModal(`<h2>파일 비밀번호</h2><p class="muted small">은행에서 메일로 받은 엑셀은 비밀번호가 걸려 있습니다(토스뱅크: 생년월일 6자리). 비밀번호는 저장하지 않고, 파일도 이 기기 안에서만 풀어 읽습니다.</p>
        <form id="pwform" class="form" autocomplete="off"><label class="full">비밀번호<input name="pw" type="password" inputmode="numeric" autocomplete="off" required></label><div class="actions full"><button type="button" class="btn ghost" data-act="modalClose">닫기</button><button class="btn">열기</button></div></form>`, sheet => {
        sheet.querySelector('[name=pw]').focus(); sheet.querySelector('#pwform').onsubmit = e => { e.preventDefault(); const pw = e.target.elements.pw.value; closeModal(); toast('파일을 여는 중…'); handleBankFile(file, pw); }; });
      buf = await decryptOffice(XLSX, buf, password);
    }
    const parsed = parseTossGrid(gridFromBuffer(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)));
    if (!parsed || !parsed.rows.length) return toast('은행 거래내역을 찾지 못했습니다. 지금은 토스뱅크 엑셀만 읽을 수 있습니다.', true);
    const ms = master(); const open = ms.opening_date || '0000'; const known = new Set(S.data.bank_tx.map(b => b.source_ref)); const use = parsed.rows.filter(r => r.tx_date >= open); const fresh = use.filter(r => !known.has(r.source_ref));
    openModal(`<h2>${esc(parsed.bank)} 거래내역 가져오기</h2><div class="rawinfo"><b>${esc(file.name)}</b><span>전체 ${parsed.rows.length}건 · 조회 끝 ${parsed.synced || '-'}</span><span>기초잔액 기준일(${esc(open)}) 이후 ${use.length}건 중 새 거래 ${fresh.length}건</span></div>
      <form id="tossform" class="form" autocomplete="off"><label>넣을 통장<select name="account">${options((ms.accounts || []).filter(a => a.tracked).map(a => a.name), '모임통장')}</select></label><div></div>
      <div class="full">${fresh.length ? `<table class="tbl sm"><thead><tr><th>날짜</th><th>내용</th><th class="r">입금</th><th class="r">출금</th><th class="r">은행 잔액</th></tr></thead><tbody>${fresh.slice().sort((a, b) => a.source_ref.localeCompare(b.source_ref)).map(r => `<tr><td>${r.tx_date}</td><td>${esc(r.memo)}<br><small class="muted">${esc(r.note)}</small></td><td class="r pos">${r.deposit ? '+' + won(r.deposit) : ''}</td><td class="r">${r.withdrawal ? won(r.withdrawal) : ''}</td><td class="r">${won(r.balance)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">새로 넣을 거래가 없습니다. 잔액 대조만 갱신합니다.</p>'}</div>
      <p class="full muted small">직접 적어 둔 같은 날짜·금액 거래가 있으면 새로 넣지 않고 은행 내역과 연결만 합니다. 이자는 부수입, 자동이체는 고정, 급여와 같은 금액 입금은 급여로 넣고, 나머지는 전에 같은 내용으로 분류한 대로 따라갑니다.</p>
      <div class="actions full"><button type="button" class="btn ghost" data-act="modalClose">닫기</button><button class="btn">가져오기</button></div></form>`, sheet => {
      sheet.querySelector('#tossform').onsubmit = e => { e.preventDefault(); const account = e.target.elements.account.value;
        run(async () => { const r = await S.store.importBank(account, use, parsed.synced || C.todayStr()); S.data = await S.store.loadAll(); closeModal(); rebuild(); render(); toast(`새 거래 ${r.inserted}건 · 기존 기록과 연결 ${r.matched}건 · 이미 있음 ${r.duplicate}건`); }); }; });
  } catch (e) { toast(e.message || String(e), true); }
}
async function handleCardFiles(files) {
  const ms = master(); const box = document.querySelector('#uploadResult'); box.innerHTML = '<p class="muted">파일을 읽는 중…</p>';
  const existing = new Map(S.data.card_tx.map(r => [cardKey(r), r])); const plan = []; const lines = [];
  for (const file of files) {
    try {
      const { issuer, rows } = parseGrid(gridFromBuffer(await file.arrayBuffer()));
      if (!issuer) { lines.push(`<li class="neg">${esc(file.name)}: 카드 이용내역을 찾지 못했습니다.</li>`); continue; }
      const card = pickCard(ms, issuer, rows); if (!card) { lines.push(`<li class="neg">${esc(file.name)}: 어느 카드인지 알 수 없습니다. 기초 데이터의 카드 목록을 확인해 주세요.</li>`); continue; }
      let add = 0, upd = 0, same = 0, swapped = 0;
      // 알림·캡처로 먼저 넣은 "임시" 건: 같은 날·같은 금액(또는 같은 가맹점에 할인 차이 2.5% 이내)이면 새로 넣지 않고 명세서 값으로 교체(분류·정산은 유지)
      const temps = S.data.card_tx.filter(r => r.card === card.name && /^임시/.test(r.status || '')); const taken = new Set(); const nm = v => String(v || '').replace(/\s/g, '').toUpperCase();
      // 규칙의 '개인부담 고정액': 결제액 중 그 금액만큼을 정산(이미 처리됨)으로 잡아 가계 부담에서 뺀다. 결제액이 더 작으면 적용하지 않는다.
      const fixedSettle = (cardName, row) => { const r0 = C.applyRules(ms, cardName, row.merchant); const sa = r0 && !r0.suggest ? C.num(r0.settle_amount) : 0; return sa > 0 && C.num(row.amount) >= sa ? { settle: sa, settle_done: true } : {}; };
      const findTemp = row => { const c = temps.filter(t => !taken.has(t.id) && t.used_date === row.used_date && (C.num(t.raw_amount) === C.num(row.raw_amount) || (nm(t.merchant) === nm(row.merchant) && (C.num(t.raw_amount) === 0 || Math.abs(C.num(t.raw_amount) - C.num(row.raw_amount)) <= C.num(row.raw_amount) * 0.025))));
        return c.find(t => t.used_time && t.used_time === row.used_time) || c.find(t => nm(t.merchant) === nm(row.merchant)) || (c.length === 1 ? c[0] : null); };
      const mapped = rows.map(t => ({ ...t, card: card.name, person: card.person }));
      // 국민카드: 취소 전표를 원 거래에 자동 연결(같은 주기면 원 거래 0원·차감, 마감 후면 다음 청구 환급)
      let unlinked = 0; if (issuer === 'kb') { const ex = C.linkKbCancels(S.data.card_tx.filter(r => r.card === card.name), mapped, cardKey); ex.forEach(x => { plan.push({ type: 'upd', id: x.id, patch: x.patch }); upd++; }); unlinked = ex.unlinked.length; }
      for (const row of mapped) {
        const link = row._x; delete row._x; const k = cardKey(row); const old = existing.get(k);
        if (old) { const ch = ['raw_amount', 'amount', 'canceled', 'inst_months', 'status', 'pay_due', 'issuer_discount', 'onnuri'].filter(c => c === 'onnuri' ? (row.onnuri !== undefined && C.num(old.onnuri) !== C.num(row.onnuri)) : (String(old[c] ?? '') !== String(row[c] ?? '') && !(c === 'pay_due' && !row[c]))); if (ch.length && old.id) { plan.push({ type: 'upd', id: old.id, patch: Object.fromEntries(ch.map(c => [c, row[c]])) }); upd++; } else same++; }
        else if (findTemp(row)) { const t = findTemp(row); taken.add(t.id); const keepCancel = t.canceled && !row.canceled;
          plan.push({ type: 'upd', id: t.id, patch: { approval_no: row.approval_no || '', used_time: row.used_time || t.used_time || '', merchant: row.merchant, raw_amount: row.raw_amount, amount: keepCancel ? 0 : row.amount, canceled: keepCancel ? true : !!row.canceled, inst_months: row.inst_months || 0, status: keepCancel ? '취소' : (row.status || ''), pay_due: row.pay_due || t.pay_due || null, issuer_discount: row.issuer_discount || 0, source: 'upload', memo: /^임시입력/.test(t.memo || '') ? '' : (t.memo || ''), ...(!C.num(t.settle) && !keepCancel ? fixedSettle(card.name, row) : {}) } }); existing.set(k, t); upd++; swapped++; }
        else { const rule0 = C.applyRules(ms, card.name, row.merchant), rule = rule0 && !rule0.suggest ? rule0 : null; const n = { ...row, category: rule ? (rule.category || '') : '', fixed: rule ? !!rule.fixed : false, label: rule ? (rule.label || '') : '', adjustment: 0, prepaid: 0, memo: rule && rule.settle ? (rule.memo || '') : '', source: 'upload', ...(rule && rule.settle && row.amount > 0 ? { settle: row.amount, settle_done: false } : {}), ...(rule ? fixedSettle(card.name, row) : {}), ...(link || {}) }; plan.push({ type: 'add', row: n }); existing.set(k, n); add++; }
      }
      const ds = rows.map(r => r.used_date).sort();
      lines.push(`<li><b>${esc(card.name)}</b> ${esc(file.name)} — ${rows.length}건 (${ds[0] || ''}~${ds[ds.length - 1] || ''}): 새 건 ${add} · 상태 변경 ${upd}${swapped ? ` (임시 건 교체 ${swapped})` : ''} · 중복 ${same}${unlinked ? ` · <b class="neg">취소 ${unlinked}건은 원 거래를 못 찾음(부분 취소 등) — 해당 결제 금액을 직접 고쳐 주세요</b>` : ''}</li>`);
    } catch (e) { console.error(e); lines.push(`<li class="neg">${esc(file.name)}: 읽지 못했습니다 (${esc(e.message)})</li>`); }
  }
  const adds = plan.filter(p => p.type === 'add'), upds = plan.filter(p => p.type === 'upd');
  // 여러 파일을 고르면 확인 버튼 없이 한 번에 저장(중복은 승인번호로 걸러짐)
  const summary = `<ul class="plain">${lines.join('')}</ul>`;
  if (!plan.length) { box.innerHTML = summary + '<p class="muted">새로 반영할 내용이 없습니다(이미 올라간 내역).</p>'; return; }
  box.innerHTML = summary + `<p class="muted">저장하는 중… 새 건 ${adds.length}건 · 갱신 ${upds.length}건</p>`;
  await run(async () => {
    if (adds.length) S.data.card_tx.push(...await S.store.insertCards(adds.map(a => a.row)));
    for (const u of upds) { const row = await S.store.updateCard(u.id, u.patch); Object.assign(S.data.card_tx.find(x => x.id === u.id), row); }
    const months = [...new Set(adds.map(a => a.row.used_date.slice(0, 7)))].sort(); if (months.length && !months.includes(S.month)) S.month = months[months.length - 1];
    rebuild(); render();
    const nb = document.querySelector('#uploadResult'); if (nb) { nb.innerHTML = summary + `<p class="ok">✔ 저장 완료 · 새 건 ${adds.length}건 추가 · ${upds.length}건 갱신</p>`; nb.scrollIntoView({ block: 'nearest' }); }
  }, `카드 파일 ${files.length}개 · 새 건 ${adds.length}건 추가, ${upds.length}건 갱신했습니다.`);
}

// ---------- 통장
function viewBank() {
  const ms = master(); const accts = (ms.accounts || []).filter(a => a.tracked); const m = S.month; const acc = S.bankFilter; const from = ms.opening_date || '0000-00-00';
  let rs = S.ctx.bank.filter(b => b.tx_date.slice(0, 7) === m && (!acc || b.account === acc)).slice().sort((a, b) => a.tx_date.localeCompare(b.tx_date) || a.id - b.id);
  const names = acc ? [acc] : accts.map(a => a.name); const start = names.reduce((a, n) => a + C.accountBalance(S.ctx, n, `${m}-01`), 0); const tracked = `${m}-31` >= from;
  let bal = start; rs = rs.map(b => { const on = b.tx_date >= from && names.includes(b.account); if (on) bal += C.num(b.deposit) - C.num(b.withdrawal); return { ...b, bal: on ? bal : null }; });
  const inn = rs.reduce((a, b) => a + C.num(b.deposit), 0), out = rs.reduce((a, b) => a + C.num(b.withdrawal), 0); const end = bal;
  const g = { 수입: 0, 지출: 0, 이동: 0, 미분류: 0 }; rs.forEach(b => { const k = C.bankGroup(b.category === '확인 필요' ? '' : b.category) || '미분류'; g[k] += k === '수입' ? C.num(b.deposit) - C.num(b.withdrawal) : k === '지출' ? C.num(b.withdrawal) - C.num(b.deposit) : C.num(b.deposit) + C.num(b.withdrawal); });
  const grpOf = b => C.bankGroup(b.category === '확인 필요' ? '' : b.category) || '미분류';
  const cnt = { 수입: 0, 지출: 0, 이동: 0, 미분류: 0 }; rs.forEach(b => cnt[grpOf(b)]++);
  const gf = cnt[S.bankGrp] ? S.bankGrp : ''; const thisMonth = m === C.todayStr().slice(0, 7); const mo = Number(m.slice(5));
  // 날짜별 묶음(그날 마지막 잔액) + 잔액 추이 선
  const days = []; rs.forEach(b => { let d = days[days.length - 1]; if (!d || d.date !== b.tx_date) { d = { date: b.tx_date, rows: [], bal: null, inn: 0, out: 0 }; days.push(d); } d.rows.push(b); if (b.bal !== null) d.bal = b.bal; d.inn += C.num(b.deposit); d.out += C.num(b.withdrawal); });
  // 상단 오른쪽: 이번 달 남은 예정(모임통장 자금 흐름의 아직 안 나간 항목) + 월말 예상 잔액
  const cf = (!acc || acc === '모임통장') && thisMonth ? C.cashFlow(S.ctx, m) : null; const upc = cf && cf.tracked ? cf.rows.filter(t => !t.actual) : [];
  const side = upc.length ? `<div class="bk-next"><span class="bk-ct">${mo}월 남은 예정 ${upc.length}건${acc ? '' : ' · 모임통장'}</span><ul>${upc.slice(0, 4).map(t => `<li><span>${t.day}일</span><b>${esc(t.label)}</b><em class="${C.num(t.inn) ? 'in' : ''}">${C.num(t.inn) ? '+' + won(t.inn) : '−' + won(t.out)}</em></li>`).join('')}${upc.length > 4 ? `<li class="more"><span></span><b>외 ${upc.length - 4}건</b><em>${won(upc.slice(4).reduce((a, t) => a + C.num(t.inn) - C.num(t.out), 0))}</em></li>` : ''}</ul>
      <div class="bk-end"><span>월말 예상 잔액${cf.nextSalary ? ' <small>다음 달 월급 포함</small>' : ''}</span><b class="${cf.end < 0 ? 'neg' : ''}">${won(cf.end)}</b></div></div>` : '';
  const sy = (ms.bank_sync || {})[acc || '모임통장']; const syd = sy ? C.syncedBalance(S.ctx, acc || '모임통장', sy) - C.num(sy.balance) : 0; const pend = S.ctx.bank.filter(b => C.isPending(b) && names.includes(b.account)).length;
  const WD = ['일', '월', '화', '수', '목', '금', '토']; const ico = { 수입: '↓', 지출: '↑', 이동: '⇄', 미분류: '?' };
  const shown = days.map(d => ({ ...d, rows: d.rows.filter(b => !gf || grpOf(b) === gf) })).filter(d => d.rows.length); if (S.bankSort !== 'asc') { shown.reverse(); shown.forEach(d => d.rows = d.rows.slice().reverse()); }
  const tile = (k, v, sub, cls) => `<button type="button" class="bk-tile ${cls}${gf === k ? ' on' : ''}" data-act="bankGrp" data-v="${k}"><span><i>${ico[k]}</i>${k} <small>${cnt[k]}건</small></span><b>${v}</b><small>${sub}</small></button>`;
  return `<div class="bk-top"><div class="chips scroll grow">${accts.map(a => `<button class="chip ${acc === a.name ? 'on' : ''}" data-act="bankFilter" data-v="${esc(a.name)}">${esc(a.name)}</button>`).join('')}<button class="chip ${!acc ? 'on' : ''}" data-act="bankFilter" data-v="">전체 합산</button></div><button class="btn" data-act="bankNew">＋ 거래 추가</button></div>
  <section class="bk-hero${side ? '' : ' solo'}"><div class="bk-main"><span>${esc(acc || '장부 관리 통장 합산')} · ${thisMonth ? '현재 잔액' : `${mo}월 말 잔액`}</span><b class="${end < 0 ? 'neg' : ''}">${tracked ? won(end) : '-'}<small>원</small></b>
      ${sy ? `<em class="bk-sync ${syd ? 'bad' : ''}">${syd ? `▲ 은행 잔액과 ${won(Math.abs(syd))}원 차이 · 빠진 거래 확인` : '✔ 은행 잔액과 일치'} <small>${sy.last_date} 은행 내역까지 반영${pend ? ` · 알림 ${pend}건 임시` : ''}</small></em>` : ''}
      <div class="bk-eq"><div><span>${mo}월 초</span><b>${tracked ? won(start) : '-'}</b></div><i>+</i><div><span>들어온 돈 ${rs.filter(b => b.deposit).length}건</span><b>${won(inn)}</b></div><i>−</i><div><span>나간 돈 ${rs.filter(b => b.withdrawal).length}건</span><b>${won(out)}</b></div></div></div>
    ${side}</section>
  <div class="bk-tiles">${tile('수입', '+' + won(g.수입), '급여·부수입', 'in')}${tile('지출', won(g.지출), '통장에서 바로 나간 생활비', 'out')}${cnt.미분류 ? tile('미분류', won(g.미분류), '분류가 필요해요', 'un') : ''}</div>
  <section class="card flush"><div class="listhead bk-lh"><span>${gf ? `${gf}만 보는 중 · ` : ''}${shown.reduce((a, d) => a + d.rows.length, 0)}건${gf ? ` <button type="button" class="linkbtn" data-act="bankGrp" data-v="">전체 보기</button>` : ''}</span><span class="bk-tools"><button class="btn ghost sm" data-act="bankSort">${S.bankSort === 'asc' ? '↑ 오래된 순' : '↓ 최신 순'}</button><label class="btn ghost sm">은행 파일<input type="file" id="bankfile" accept=".xlsx,.xls" hidden></label><button class="btn ghost sm" data-act="bankPaste">붙여넣기</button><button class="btn ghost sm" data-act="bankMatch">잔액 맞추기</button></span></div>
  ${shown.length ? shown.map(d => `<div class="bk-day"><div class="bk-dh"><b>${Number(d.date.slice(5, 7))}월 ${Number(d.date.slice(8))}일 <small>${WD[new Date(d.date + 'T00:00:00').getDay()]}요일</small></b><span>${d.bal === null ? '' : `잔액 <b class="${d.bal < 0 ? 'neg' : ''}">${won(d.bal)}</b>`}</span></div>
    ${d.rows.map(b => { const k = grpOf(b); const dep = C.num(b.deposit), wd = C.num(b.withdrawal); return `<div class="bk-row${fl('bankun', k === '미분류')}" data-act="bankEdit" data-id="${b.id}" tabindex="0"><i class="bk-ic ${k === '수입' ? 'in' : k === '지출' ? 'out' : k === '이동' ? 'mv' : 'un'}">${ico[k]}</i>
      <div class="bk-t"><b>${esc(b.memo)}</b><span>${C.isPending(b) ? tag('임시 · 은행 파일 전', 'tmp') : ''}${b.fixed && b.category !== '고정' ? tag('고정', 'fix') : ''}${k === '미분류' ? tag('! 미분류', 'warn') : tag(b.category, k === '수입' ? 'ok' : k === '이동' ? 'wait' : 'cat')}<small>${!acc ? esc(b.account) + (b.note ? ' · ' : '') : ''}${esc(C.isPending(b) ? (b.note || '').replace(/^임시입력 · /, '') : b.note || '')}</small></span></div>
      <div class="bk-a"><b class="${dep ? 'pos' : ''}">${dep ? '+' + won(dep) : '−' + won(wd)}</b>${b.bal === null ? '' : `<small>${won(b.bal)}</small>`}</div></div>`; }).join('')}</div>`).join('') : '<div class="empty">이 조건의 통장 거래가 없습니다.</div>'}</section>
  <p class="muted small">잔액은 기초잔액 기준일(${esc(from)}) 이후 거래부터 계산합니다. 그 이전 달은 잔액 없이 내역만 보입니다. <b>수입</b>(급여·부수입)만 수입에, <b>지출</b>은 예산 실행에 잡히고, <b>이동</b>(이체·정산입금·카드대금·저축·대출상환)은 수입·지출에 잡히지 않습니다.</p>`;
}
function parseBankLines(text, account) {
  const ms = master(); const last = {}; S.ctx.bank.forEach(b => { if (b.category) last[b.memo] = b; });
  return text.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(line => {
    const tk = line.split(/\t+|\s+/).filter(Boolean); const date = parseDate(tk[0], S.month); let ai = -1; for (let i = tk.length - 1; i >= 1; i--) if (/^[+\-−]?[\d,]+원?$/.test(tk[i]) && /\d/.test(tk[i])) { ai = i; break; }
    if (!date || ai < 1) return { line, error: !date ? '날짜를 읽지 못함' : '금액을 읽지 못함' };
    let memo = tk.slice(1, ai).concat(tk.slice(ai + 1)).join(' '); let dep = tk[ai].startsWith('+'); if (memo.startsWith('+')) { dep = true; memo = memo.slice(1).trim(); } const amt = toNum(tk[ai].replace(/[+\-−]/g, ''));
    if (!memo || !amt) return { line, error: !memo ? '내용이 없음' : '금액이 0' };
    const fc = (ms.fixed_cash || []).find(f => f.name === memo), inc = (ms.incomes || []).find(f => f.name === memo), p = last[memo];
    return { line, row: { tx_date: date, account, memo: memo.slice(0, 80), deposit: dep ? amt : 0, withdrawal: dep ? 0 : amt, category: fc ? '고정' : inc ? '급여' : p ? p.category : '', fixed: fc ? true : p ? !!p.fixed : false, note: '', source: 'manual' } };
  });
}
function bankPasteModal() {
  const ms = master();
  openModal(`<h2>여러 건 붙여넣기</h2><p class="muted small">한 줄에 한 건, <b>날짜 내용 금액</b> 순서로 적습니다. 금액 앞에 +를 붙이면 입금, 없으면 출금입니다. 엑셀에서 복사해 붙여도 됩니다. 전에 같은 내용으로 넣은 적이 있으면 분류를 따라갑니다.</p>
  <form id="pasteform" class="form" autocomplete="off"><label>통장<select name="account">${options((ms.accounts || []).map(a => a.name), S.bankFilter || '모임통장')}</select></label><div></div>
  <label class="full">거래 목록<textarea name="text" rows="7" spellcheck="false" placeholder="1103 이마트 35,000&#10;1105 +이자 1,200&#10;11-07 관리비 120000"></textarea></label>
  <div class="full" id="pastePrev"><p class="muted small">적으면 아래에 미리 보기가 나옵니다.</p></div>
  <div class="actions full"><button type="button" class="btn ghost" data-act="modalClose">닫기</button><button class="btn" id="pasteSave">저장</button></div></form>`, sheet => {
    const form = sheet.querySelector('#pasteform'); const prev = sheet.querySelector('#pastePrev'); let parsed = [];
    const draw = () => { parsed = parseBankLines(form.elements.text.value, form.elements.account.value); const bad = parsed.filter(p => p.error).length;
      prev.innerHTML = parsed.length ? `<table class="tbl sm"><thead><tr><th>날짜</th><th>내용</th><th>분류</th><th class="r">입금</th><th class="r">출금</th></tr></thead><tbody>${parsed.map(p => p.error ? `<tr><td colspan="5" class="neg">! ${esc(p.line)} — ${p.error}</td></tr>` : `<tr><td>${p.row.tx_date}</td><td>${esc(p.row.memo)}</td><td>${p.row.category ? tag(p.row.category, 'cat') : tag('미분류', 'warn')}</td><td class="r pos">${p.row.deposit ? '+' + won(p.row.deposit) : ''}</td><td class="r">${p.row.withdrawal ? won(p.row.withdrawal) : ''}</td></tr>`).join('')}</tbody></table><p class="muted small">읽은 건 ${parsed.length - bad}건${bad ? ` · <span class="neg">못 읽은 줄 ${bad}개(고쳐야 저장됩니다)</span>` : ''}</p>` : ''; };
    form.elements.text.oninput = draw; form.elements.account.onchange = draw;
    form.onsubmit = e => { e.preventDefault(); draw(); const ok = parsed.filter(p => p.row); if (!ok.length) return toast('저장할 거래가 없습니다.', true); if (ok.length !== parsed.length) return toast('못 읽은 줄을 고치거나 지워 주세요.', true);
      run(async () => { S.data.bank_tx.push(...await S.store.insertBank(ok.map(p => p.row))); closeModal(); rebuild(); render(); }, `${ok.length}건을 저장했습니다.`); };
  });
}
// 토스에 보이는 잔액과 장부 잔액을 견준다. 차이를 임의로 채우지 않고, 빠진 거래를 찾아 적게 한다.
function bankMatchModal() {
  const accts = (master().accounts || []).filter(a => a.tracked).map(a => a.name);
  openModal(`<h2>잔액 맞추기</h2><p class="muted small">토스 앱에 보이는 지금 잔액을 적으면 장부와 견줘 드려요.</p>
  <form id="matchform" class="form" autocomplete="off"><label>통장<select name="account">${options(accts, S.bankFilter || '모임통장')}</select></label><label>토스에 보이는 잔액${moneyInput('real', '')}</label>
  <div class="full" id="matchout"></div><div class="actions full"><button type="button" class="btn ghost" data-act="modalClose">닫기</button><button class="btn">비교하기</button></div></form>`, sheet => {
    const form = sheet.querySelector('#matchform'), out = sheet.querySelector('#matchout'); const clear = () => { out.innerHTML = ''; }; form.elements.real.addEventListener('input', clear); form.elements.account.onchange = clear;
    form.onsubmit = e => { e.preventDefault(); if (!form.elements.real.value.trim()) return toast('토스에 보이는 잔액을 적어 주세요.', true);
      const account = form.elements.account.value, real = toNum(form.elements.real.value), book = C.accountBalance(S.ctx, account), d = real - book;
      out.innerHTML = `<div class="rawinfo"><span>장부 잔액 ${won(book)}원 · 토스 잔액 ${won(real)}원</span><b>${d ? `장부가 ${won(Math.abs(d))}원 더 ${d < 0 ? '많아요' : '적어요'}` : '✔ 딱 맞아요'}</b></div>${d ? `<p class="muted small">장부에 빠진 ${d < 0 ? '출금' : '입금'}이 있을 수 있어요. 토스 거래내역과 견줘 보고 빠진 거래를 적어 주세요. 여러 건이면 한 건씩 나눠 적으세요. 나중에 은행 파일이 오면 같은 날짜·금액끼리 자동으로 이어집니다.</p><button type="button" class="btn" id="matchadd">빠진 거래 적기</button>` : ''}`;
      const add = out.querySelector('#matchadd'); if (add) add.onclick = () => { closeModal(); bankModal(null, { account, tx_date: C.todayStr(), deposit: d > 0 ? d : 0, withdrawal: d < 0 ? -d : 0 }); }; };
  });
}
function bankModal(b, preset) {
  const ms = master(); const isNew = !b; b = b || { tx_date: C.todayStr().slice(0, 7) === S.month ? C.todayStr() : `${S.month}-01`, account: '모임통장', memo: '', deposit: 0, withdrawal: 0, category: '', fixed: false, note: '', ...preset };
  const list = ms.bank_categories || []; const cats = (b.category && !list.includes(b.category)) ? [...list, b.category] : list;
  const catOpts = `<option value="">미분류</option>` + Object.keys(C.BANK_GROUPS).map(gp => `<optgroup label="${gp}">${options(cats.filter(c => C.bankGroup(c) === gp), b.category)}</optgroup>`).join('');
  openModal(`<h2>${isNew ? '통장 거래 추가' : '통장 거래'}</h2><form id="bankform" class="form" autocomplete="off">
  <label>날짜${dateInput('tx_date', b.tx_date, S.month)}</label><label>통장<select name="account">${options((ms.accounts || []).map(a => a.name), b.account)}</select></label>
  <label class="full">내용<input name="memo" value="${esc(b.memo)}" required maxlength="80" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"></label>
  <label>입금${moneyInput('deposit', b.deposit || '')}</label><label>출금${moneyInput('withdrawal', b.withdrawal || '')}</label>
  <label>분류<select name="category">${catOpts}</select></label><label class="chk"><input type="checkbox" name="fixed" ${b.fixed ? 'checked' : ''}> 고정 이체</label>
  <label class="full">메모<input name="note" value="${esc(b.note)}" maxlength="200" autocomplete="off"></label>
  <div class="full muted small">날짜는 숫자만 쳐도 됩니다. 예: 1113 → ${S.month.slice(0, 4)}-11-13, 5 → ${S.month}-05. 내용에 고정지출·수입 항목명을 그대로 적으면 금액과 분류가 채워집니다.</div>
  <div class="actions full">${isNew ? '' : '<button type="button" class="btn danger" id="bankdel">삭제</button>'}<button type="button" class="btn ghost" data-act="modalClose">닫기</button><button class="btn">저장</button></div></form>`, sheet => {
    const form = sheet.querySelector('#bankform');
    form.elements.memo.onchange = () => { const v = form.elements.memo.value.trim(); const fc = (ms.fixed_cash || []).find(f => f.name === v); const mth = (parseDate(form.elements.tx_date.value, S.month) || `${S.month}-01`).slice(0, 7); const inc = C.incomesAt(ms, mth).find(f => f.name === v);
      if (fc && isNew) { form.elements.fixed.checked = true; form.elements.category.value = '고정'; if (!form.elements.withdrawal.value) { const s = C.monthSummary(S.ctx, mth); form.elements.withdrawal.value = fmtDigits((s.fixedCash.find(x => x.name === v) || {}).transfer || fc.amount); } }
      if (inc && isNew) { form.elements.category.value = '급여'; form.elements.account.value = inc.account; if (!form.elements.deposit.value) form.elements.deposit.value = fmtDigits(inc.amount); } };
    form.onsubmit = e => { e.preventDefault(); const f = Object.fromEntries(new FormData(form)); const date = parseDate(f.tx_date, S.month); if (!date) return toast('날짜를 확인해 주세요. 예: 1113 또는 2026-11-13', true);
      const row = { tx_date: date, account: f.account, memo: f.memo.trim(), deposit: toNum(f.deposit), withdrawal: toNum(f.withdrawal), category: f.category, fixed: form.elements.fixed.checked, note: f.note.trim() };
      if (!row.deposit && !row.withdrawal) return toast('입금 또는 출금 금액을 입력해 주세요.', true);
      run(async () => { if (isNew) S.data.bank_tx.push(...await S.store.insertBank([{ ...row, source: 'manual' }])); else Object.assign(S.data.bank_tx.find(x => x.id === b.id), await S.store.updateBank(b.id, row)); closeModal(); rebuild(); render(); }, '저장했습니다.'); };
    const del = sheet.querySelector('#bankdel'); if (del) del.onclick = () => { if (!confirm('이 거래를 삭제할까요?')) return; run(async () => { await S.store.deleteBank(b.id); S.data.bank_tx = S.data.bank_tx.filter(x => x.id !== b.id); closeModal(); rebuild(); render(); }, '삭제했습니다.'); };
  });
}
// ---------- 카드대금
function viewBills() {
  const use = S.month, m = C.addMonth(use, 1), s = C.monthSummary(S.ctx, m), sp = C.monthSummary(S.ctx, use); const umo = Number(use.slice(5)), bmo = Number(m.slice(5)), pmo = Number(C.addMonth(use, -1).slice(5));
  const firstBill = C.billMonthRange(S.ctx).first || m; const months = Array.from({ length: 6 }, (_, i) => C.addMonth(m, i - 3)).filter(x => x >= firstBill); const board = C.billBoard(S.ctx, months); const max = Math.max(1, ...board.map(b => b.expected)); const cards = S.ctx.cards;
  const cur = C.todayStr().slice(0, 7);
  return `${sec(`${umo}월 결제 <small class="cd-sub">(${bmo}월 청구)</small>`, `${billTable(s, true)}<p class="muted small">${umo}월에 결제한 일시불과 ${bmo}월 회차 할부가 ${bmo}월 결제일에 청구됩니다. 할부 금액(▸)을 누르면 할부 건이 펼쳐지고, 청구서 금액을 넣으면 차액이 표시됩니다.</p>`, m > cur ? tag('아직 청구 전', 'wait') : '')}
  ${sec(`${pmo}월 결제 <small class="cd-sub">(${umo}월 청구)</small>`, `${billTable(sp, true)}<p class="muted small">${umo}월 결제일에 통장에서 나간(나갈) 돈입니다.</p>`, sp.billTotal.actual === null && sp.billTotal.expected > 0 ? tag('청구서 미입력', 'warn') : '')}
  ${sec('결제월별 한눈에', `<div class="tablewrap"><table class="tbl board"><thead><tr><th>결제월 (청구월)</th>${cards.map(c => `<th class="r hide-s">${who(c.person)}${esc(c.name.replace(/^(은경|영민)\s/, ''))}</th>`).join('')}<th class="r">일시불</th><th class="r">할부</th><th class="r">승인기준</th><th class="mixh hide-s">구성</th><th class="r">실제 청구</th></tr></thead><tbody>
    ${board.map(b => `<tr class="${b.month === m ? 'cur' : ''}"><td><a href="#/bills" data-act="gotoMonth" data-m="${C.addMonth(b.month, -1)}"><b>${Number(C.addMonth(b.month, -1).slice(5))}월 결제</b></a> <small class="muted">(${Number(b.month.slice(5))}월 청구)</small>${C.addMonth(b.month, -1) === cur ? ' ' + tag('이번 달', 'wait') : b.month > C.addMonth(cur, 1) ? ' ' + tag('예정', 'wait') : ''}</td>${b.bills.map(x => `<td class="r hide-s">${x.expected ? won(x.expected) : '<span class="muted">-</span>'}</td>`).join('')}<td class="r">${won(b.lump)}</td><td class="r">${won(b.installment)}</td><td class="r"><b>${won(b.expected)}</b></td>
      <td class="hide-s"><div class="mix" role="img" aria-label="일시불 ${won(b.lump)} 할부 ${won(b.installment)}"><i class="lump" style="width:${Math.round(Math.max(0, b.lump) / max * 100)}%"></i><i class="inst" style="width:${Math.round(b.installment / max * 100)}%"></i></div></td>
      <td class="r">${b.actual === null ? (b.month > cur ? '<span class="muted">-</span>' : tag('미입력', 'wait')) : won(b.actual) + (b.entered < b.cards ? ` <small class="muted">(${b.entered}/${b.cards})</small>` : '')}</td></tr>`).join('')}</tbody></table></div>
    <div class="legend sm"><span><i class="lump"></i>일시불 (진한 색)</span><span><i class="inst"></i>할부 (빗금)</span><span class="muted">결제월을 누르면 그 달 화면으로 바뀝니다. 앞으로의 달은 지금까지 결제한 것(주로 할부) 기준입니다.</span></div>`)}
  <div>${sec(`${umo}월 결제 일시불 계산`, `<table class="tbl"><thead><tr><th>카드</th><th class="r">일시불 승인</th><th class="r">선결제</th><th class="r">일시불 청구</th></tr></thead><tbody>${s.bills.map(b => `<tr><td>${who(b.person)}${esc(b.card)}</td><td class="r">${won(b.lump)}</td><td class="r">${b.prepaid ? '−' + won(b.prepaid) : ''}</td><td class="r"><b>${won(b.lumpNet)}</b></td></tr>`).join('')}</tbody></table><p class="muted small">${umo}월 결제분의 일시불입니다(국민카드는 결제예정일 기준).</p>`)}</div>`;
}
// ---------- 더보기 (자주 쓰는 메뉴는 왼쪽 메뉴에 고정 — 이 기기에만 저장)
const pins = () => { try { return JSON.parse(localStorage.getItem('ol_pins') || '[]').filter(k => MORE.some(m => m[0] === k)); } catch { return []; } };
const setPins = a => { try { localStorage.setItem('ol_pins', JSON.stringify([...new Set(a)])); } catch { } render(); };
function pinDrop(k, beforeK) { if (!MORE.some(m => m[0] === k)) return; const a = pins().filter(x => x !== k); const i = beforeK && beforeK !== k ? a.indexOf(beforeK) : -1; if (i >= 0) a.splice(i, 0, k); else a.push(k); setPins(a); }
document.addEventListener('dragstart', e => { const el = e.target.closest && e.target.closest('[data-pin]'); if (!el) return; e.dataTransfer.setData('text/plain', 'pin:' + el.dataset.pin); e.dataTransfer.effectAllowed = 'move'; document.body.classList.add('pindrag'); });
document.addEventListener('dragend', () => { document.body.classList.remove('pindrag'); document.querySelectorAll('.dropat').forEach(x => x.classList.remove('dropat')); });
document.addEventListener('dragover', e => { if (!document.body.classList.contains('pindrag')) return; const side = e.target.closest && e.target.closest('.side'); if (!side) return; e.preventDefault(); document.querySelectorAll('.dropat').forEach(x => x.classList.remove('dropat')); const a = e.target.closest('.side a[data-pin]'); if (a) a.classList.add('dropat'); });
document.addEventListener('drop', e => { const side = e.target.closest && e.target.closest('.side'); const d = e.dataTransfer && e.dataTransfer.getData('text/plain'); document.body.classList.remove('pindrag'); if (!side || !d || !d.startsWith('pin:')) return; e.preventDefault(); const a = e.target.closest('.side a[data-pin]'); pinDrop(d.slice(4), a ? a.dataset.pin : ''); });
function viewMore() {
  if (!S.sub) { const pn = pins(); const list = [...pn.map(k => MORE.find(m => m[0] === k)), ...MORE.filter(m => !pn.includes(m[0]))];
    return `<p class="muted small pinhelp"><span class="hide-s">자주 쓰는 메뉴는 <b>왼쪽 메뉴로 끌어다 놓거나</b> ☆를 누르면 왼쪽에 고정됩니다. 왼쪽에서 다시 끌면 순서도 바뀝니다.</span><span class="show-s">☆를 누르면 자주 쓰는 메뉴가 맨 위로 올라옵니다.</span> <small>(이 기기에만 저장)</small></p>
    <div class="menu">${list.map(m => { const on = pn.includes(m[0]); return `<a href="#/more/${m[0]}" class="card ${on ? 'pinned' : ''}" draggable="true" data-pin="${m[0]}"><b>${m[1]}</b><small>${m[2]}</small><button class="pinbtn ${on ? 'on' : ''}" data-act="pinToggle" data-k="${m[0]}" aria-pressed="${on}" aria-label="${m[1]} ${on ? '고정 해제' : '왼쪽 메뉴에 고정'}" title="${on ? '고정 해제' : '왼쪽 메뉴에 고정'}">${on ? '★' : '☆'}</button></a>`; }).join('')}</div>`; }
  return ({ guide: viewGuide, budget: viewBudget, inst: viewInst, goals: viewGoals, tax: viewTax, trend: viewTrend, calendar: viewCalendar, closes: viewCloses, master: viewMaster, data: viewData, alerts: viewAlerts, audit: viewAudit, account: viewAccount })[S.sub]?.() || '';
}
// ---------- 사용 안내(더보기 > 사용 안내): 처음 쓰는 사람도 따라 할 수 있게 쉬운 말로
function viewGuide() {
  const step = (items) => `<ol class="gsteps">${items.map(t => `<li>${t}</li>`).join('')}</ol>`;
  const rows = (items) => `<dl class="grows">${items.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
  const g = (n, title, body) => `<section class="card gcard"><h2><i>${n}</i>${title}</h2>${body}</section>`;
  const chip = t => `<span class="gchip">${t}</span>`;
  return `<div class="guide">
  <div class="ghero"><b>우리 둘의 가계부, 이렇게 써요</b><p>카드 내역 파일만 올리면 한 달에 얼마 벌고, 얼마 쓰고, 얼마 남는지 자동으로 계산해 줘요. 아래 순서대로 한 번만 따라 해 보세요.</p>
    <nav class="gtoc">${[['g1', '시작하기'], ['g2', '홈 읽는 법'], ['g3', '카드 올리고 나누기'], ['g4', '돌려받을 돈'], ['g5', '둘이 같이 쓸 때'], ['g6', '자주 헷갈리는 것']].map(([id, t]) => `<a href="#/more/guide" data-act="guideJump" data-id="${id}">${t}</a>`).join('')}</nav></div>
  <div class="ggrid">
  <div id="g1">${g(1, '시작하기', `${step(['크롬(아이폰은 사파리)에서 앱 주소를 열고 <b>로그인</b>해요.', '브라우저 메뉴(⋮ 또는 공유 버튼)에서 <b>"홈 화면에 추가"</b>를 누르면 아이콘으로 바로 열려요.', '"지문·얼굴로 잠금 해제"를 물으면 <b>사용</b>을 눌러요. 다음부터 비밀번호를 안 쳐도 돼요.'])}
    <p class="gtip"><b>PC에서도 똑같이 써요.</b> 같은 주소로 로그인하면 폰에서 고친 내용이 바로 보여요.</p>
    <h3>메뉴 6개</h3>${rows([['홈', '이번 달 남은 돈, 어디에 썼는지, 확인할 일을 한눈에'], ['카드', '카드 쓴 내역을 올리고 "식비·낚시…"로 나누는 곳. 다음 달 카드값도 여기서 봐요'], ['통장', '모임통장에 들어오고 나간 돈'], ['고정지출', '월세·보험·구독처럼 매달 나가는 돈'], ['대출', '대출별 남은 돈, 이자, 갚을 계획'], ['더보기', '할부, 목표, 연말정산, 설정, 이 안내']])}
    <p class="muted small">화면 위 "‹ 2026년 11월 ›"을 누르면 다른 달도 볼 수 있어요.</p>`)}</div>
  <div id="g2">${g(2, '홈 화면 읽는 법', `<p>숫자가 많아 보여도 볼 건 딱 두 개예요.</p>
    ${rows([['큰 숫자', '<b>지금까지 남은 돈.</b> 이번 달 들어온 돈에서 쓴 돈을 뺀 금액이에요.'], ['고정지출까지 빼면', '아직 안 나간 카드 고정지출(구독·통신비 등)까지 빼고 남는 돈이에요.'], ['어디에 썼나', '이번 달 쓴 돈을 종류별로 나눈 그림이에요.'], ['모임통장 월말 예상 잔액', '나갈 돈까지 계산한 월말 통장 잔액이에요.'], ['확인할 것', '할 일 목록이에요. 누르면 고칠 화면으로 데려다주고, 처리하면 사라져요.']])}
    <p class="gtip"><b>"들어온 돈"과 "쓴 돈"은 눌러 보세요.</b> 무엇으로 이루어진 숫자인지 자세히 나와요.</p>
    <p class="muted small">카드는 "긁은 날" 바로 쓴 돈으로 잡혀요. 카드값은 다음 달에 빠져나가지만 장부에서는 쓴 달에 이미 계산했기 때문에, 카드값이 나갈 때 또 빠지지 않아요.</p>`)}</div>
  <div id="g3">${g(3, '카드 내역 올리고 나누기', `<p>일주일에 한 번 정도, 3분이면 돼요.</p>
    ${step(['카드사 앱·홈페이지에서 <b>이용내역(승인내역)을 엑셀 파일</b>로 받아요.', '<b>카드</b> 메뉴에서 <b>"카드사 파일 올리기"</b>를 누르고 파일을 골라요. 여러 개를 한 번에 골라도 돼요.', '위쪽에서 <b>"미분류"</b>를 눌러요. 아직 안 나눈 내역만 모여요.', '내역마다 <b>무슨 돈인지 버튼</b>을 눌러요.', '맨 아래 <b>"✔ ○건 반영"</b>을 눌러야 저장돼요. <b>안 누르면 저장이 안 돼요!</b>'])}
    <p class="gtip"><b>같은 파일을 또 올려도 괜찮아요.</b> 이미 있는 내역은 알아서 빼 줘요. 넷플릭스·배달앱 같은 건 앱이 미리 골라 놓으니 맞는지만 보면 돼요.</p>
    <h3>버튼 뜻</h3>${rows([[chip('식비'), '같이 먹은 밥, 장보기, 배달'], [chip('낚시'), '낚시 용품, 배, 숙소'], [chip('용돈'), '혼자 쓴 돈 (개인 커피, 점심, 취미)'], [chip('용돈가불'), '용돈을 미리 당겨 쓴 큰돈. 다음 달 용돈에서 빠져요'], [chip('기타'), '위에 안 맞는 같이 쓴 돈'], [chip('고정'), '매달 나가는 돈 (통신비, 구독, 보험)'], [chip('리셀'), '되팔려고 산 물건. 예산에서 빠져요']])}
    <p class="muted small">여러 건을 한꺼번에 나누려면 왼쪽 네모를 체크(PC는 마우스 오른쪽 버튼)한 뒤 아래 막대에서 분류를 골라요.</p>`)}</div>
  <div id="g4">${g(4, '돌려받을 돈은 "정산"', `<p>남의 것을 대신 결제했으면, 카드 메뉴에서 그 내역을 눌러 <b>정산 금액</b>을 적어요. 우리 예산에서는 빠지고, 홈의 <b>"정산 미수"</b>에 받을 돈으로 떠요.</p>
    ${step(['돈을 받으면 <b>모임통장(월급 통장)</b>에 넣어요.', '홈 "정산 미수"에서 받은 건을 체크하고 <b>"묶어서 받음"</b>을 눌러요.'])}
    <h3>알아두면 좋은 것</h3>${rows([['포켓몬고', '포켓몬고 결제는 정산이 아니라 "포켓몬고" 카테고리로 따로 모여요.'], ['취소한 결제', '카드 파일을 다시 올리면 알아서 0원이 돼요.'], ['할부', '매달 내는 금액만 그 달 쓴 돈으로 잡혀요.'], ['큰 지출 나눠 잡기', '일시불로 냈지만 몇 달에 나눠 잡고 싶으면 내역을 눌러 "예산 나눠 반영 개월"에 숫자를 넣어요.']])}`)}</div>
  <div id="g5">${g(5, '둘이 같이 쓸 때', `<p>둘이 동시에 열어도 돼요. 앱이 알려줘요.</p>
    <p><span class="gpill"><i></i>○○님이 지금 카드 화면을 수정 중</span><br>상대가 어느 화면을 보고 있는지, 고치는 중인지 화면 제목 아래에 떠요. <b>같은 화면을 고치는 중이면 잠깐 기다려 주세요.</b></p>
    <p><span class="gpill dark">○○님이 방금 내용을 바꿨어요 <em>새로 불러오기</em></span><br>상대가 저장하면 내 화면도 자동으로 새 내용으로 바뀌어요. 내가 뭔가 고치는 중이면 이 버튼이 뜨니, 하던 걸 끝내고 눌러요.</p>
    <p class="gtip warn"><b>이것만은 물어보고 바꿔요.</b> 더보기에 있는 예산·규칙·고정지출 같은 <b>설정</b>은 둘 다에게 바로 적용돼요. 바꾸기 전에 서로 한마디만!</p>`)}</div>
  <div id="g6">${g(6, '자주 헷갈리는 것', rows([['숫자가 이상해요', '화면을 새로고침하거나 앱을 껐다 켜요.'], ['잘못 나눴어요', '카드 메뉴에서 그 내역을 눌러 다시 고르면 돼요.'], ['반영을 눌렀는데 그대로예요', '각 줄에서 버튼을 고른 뒤 맨 아래 "✔ ○건 반영"까지 눌렀는지 봐요.'], ['누가 바꿨지?', '더보기 › 변경 이력에 다 남아요.'], ['로그인이 풀렸어요', '이메일·비밀번호로 다시 로그인하면 돼요. 내용은 그대로 있어요.']]))}</div>
  </div></div>`;
}
// ---------- 더보기 화면 공통: 접는 칸
const fold = (id, title, sub, body) => `<details class="fold card" data-fold="${id}" ${S.folds && S.folds[id] ? 'open' : ''}><summary><b>${title}</b><small>${sub || ''}</small></summary><div class="foldb">${body}</div></details>`;
document.addEventListener('toggle', e => { const d = e.target; if (d.dataset && d.dataset.fold) (S.folds = S.folds || {})[d.dataset.fold] = d.open; }, true);
function viewBudget() {
  const ms = master(), m = S.month, s = C.monthSummary(S.ctx, m); const b = ms.budgets || { defaults: {}, overrides: {} };
  const used = x => !/식대$/.test(x.cat) || C.num(x.budget) || C.num(x.actual); const defs = [...s.variable, ...s.mealBudgets], rows = defs.filter(used); // 안 쓰는 식대는 숨김
  const tb = rows.reduce((a, v) => a + C.num(v.budget), 0), ta = rows.reduce((a, v) => a + C.num(v.actual), 0);
  const left = v => !C.num(v.budget) ? '<span class="muted">실비</span>' : `<b class="${v.budget - v.actual < 0 ? 'neg' : ''}">${won(v.budget - v.actual)}</b>`;
  return `${sec(`${Number(m.slice(5))}월 예산`, `<div class="bg" id="budgettbl"><div class="bgr bgh"><span>분류</span><span>예산</span><span>쓴 돈</span><span>남은 돈</span></div>
    ${rows.map(v => `<div class="bgr" data-cat="${esc(v.cat)}"><b>${esc(v.cat)}</b><span><input data-money data-f="mon" inputmode="numeric" aria-label="${esc(v.cat)} 예산" placeholder="없음" value="${C.num(v.budget) ? fmtDigits(v.budget) : ''}"></span><span>${won(v.actual)}</span><span>${left(v)}</span>${C.num(v.budget) ? bar(v.actual, v.budget) : ''}</div>`).join('')}
    <div class="bgr bgs"><b>합계</b><span>${tb ? won(tb) : '없음'}</span><span>${won(ta)}</span><span>${tb ? won(tb - ta) : '실비'}</span></div></div>
    <div class="row gap end"><button class="btn" data-act="budgetSave">저장</button></div><p class="muted small">예산을 비워 두면 쓴 만큼만 보여 줍니다(실비). 여기서 넣은 예산은 ${Number(m.slice(5))}월에만 적용됩니다.</p>`)}
  ${fold('bdef', '매달 기본 예산 · 새 분류', '모든 달에 이어지는 금액', `<div id="budgetdef" class="bdef">${defs.map(v => `<label data-cat="${esc(v.cat)}"><span>${esc(v.cat)}</span><input data-money data-f="def" inputmode="numeric" placeholder="없음" value="${C.num((b.defaults || {})[v.cat]) ? fmtDigits(b.defaults[v.cat]) : ''}"></label>`).join('')}<label data-new="1"><input data-f="name" placeholder="새 분류 이름"><input data-money data-f="def" inputmode="numeric" placeholder="기본 예산"></label></div><div class="row gap end"><button class="btn" data-act="budgetSave">저장</button></div>`)}`;
}
// 할부: 항목별 한 줄 — 월 납입 / 회차 / 남은 금액 / 끝나는 달
function instItems(m) {
  const legacy = S.ctx.installments.map(i => ({ name: i.item, card: i.card, charges: i.charges || {}, note: i.seller || '' }));
  const auto = S.ctx.rows.filter(r => r.auto).map(r => ({ name: r.label || r.merchant, card: r.card, note: `${r.used_date} 결제`, charges: Object.fromEntries(Array.from({ length: r.K }, (_, i) => [C.addMonth(r.billMonth, i), i ? r.later : r.first])) }));
  return [...legacy, ...auto].map(x => { const ks = Object.keys(x.charges).filter(k => C.num(x.charges[k])).sort(); const sum = f => ks.filter(f).reduce((a, k) => a + C.num(x.charges[k]), 0);
    return { ...x, n: ks.length, done: ks.filter(k => k <= m).length, now: C.num(x.charges[m]), next: C.num(x.charges[ks.find(k => k >= m)]), first: ks[0], end: ks[ks.length - 1], total: sum(() => true), left: sum(k => k > m), person: ((master().cards || []).find(c => c.name === x.card) || {}).person || '' }; });
}
function viewInst() {
  const m = S.month, mo = Number(m.slice(5)); const all = instItems(m).filter(x => x.n); const live = all.filter(x => x.end >= m).sort((a, b) => b.end.localeCompare(a.end) || b.next - a.next), done = all.filter(x => x.end < m);
  const sum = (rs, k) => rs.reduce((a, r) => a + r[k], 0); const lastEnd = live.map(x => x.end).sort().pop(); const ym = k => `${k.slice(2, 4)}.${k.slice(5)}`;
  const months = Array.from({ length: 12 }, (_, i) => C.addMonth(m, i)).filter(k => !lastEnd || k <= lastEnd); const tot = months.map(k => live.reduce((a, x) => a + C.num(x.charges[k]), 0)); const mx = Math.max(1, ...tot);
  LISTS.instlist = { cols: [{ k: 'item', label: '물품' }, { k: 'card', label: '카드', t: 'select', opts: () => (master().cards || []).map(c => c.name), blank: '미지정' }, { k: 'seller', label: '판매처' }, { k: 'months', label: '개월', t: 'num', w: 48 }, { k: 'first_month', label: '첫 청구월', t: 'month' }, { k: 'monthly', label: '월 납입액', t: 'money' }, { k: 'note', label: '비고' }], get: () => doc('installments') || [],
    save: rows => saveDoc('installments', rows.map(r => { const old = (doc('installments') || []).find(o => o.item === r.item); const same = old && old.months === r.months && old.first_month === r.first_month && old.monthly === r.monthly; return { ...r, charges: same ? old.charges : Object.fromEntries(Array.from({ length: r.months || 0 }, (_, i) => [C.addMonth(r.first_month, i), r.monthly])) }; })) };
  const line = x => `<div class="itr"><div class="it-n">${who(x.person)}<b>${esc(x.name)}</b><small>${esc((x.card || '카드 미지정').replace(/^(은경|영민)\s/, ''))}${x.note ? ' · ' + esc(x.note) : ''}</small></div>
    <div class="it-m"><small>월 납입</small><b>${won(x.now || x.next)}</b></div><div class="it-c"><small>회차</small><span>${x.done}/${x.n}${x.done ? '' : ` <em>${Number(x.first.slice(5))}월부터</em>`}</span>${bar(x.done, x.n)}</div><div class="it-l"><small>남은 금액</small><b>${won(x.left)}</b></div><div class="it-e"><small>끝나는 달</small><span>${ym(x.end)}${x.end === m ? ' ' + tag('이번 달 끝', 'ok') : ''}</span></div></div>`;
  return `<div class="tri"><div><span>${mo}월 청구 할부</span><b>${won(sum(live, 'now'))}</b></div><div><span>${mo}월 내고 남는 할부</span><b>${won(sum(live, 'left'))}</b></div><div><span>전부 끝나는 달</span><b>${lastEnd ? ym(lastEnd) : '-'}</b></div></div>
  ${sec(`진행 중 할부 ${live.length}건`, live.length ? `<div class="itbl"><div class="itr ith"><span>항목</span><span>월 납입</span><span>회차</span><span>남은 금액</span><span>끝나는 달</span></div>${live.map(line).join('')}</div>` : '<div class="empty">진행 중인 할부가 없습니다.</div>')}
  ${live.length ? sec('달마다 나갈 할부', `<div class="mbars">${months.map((k, i) => `<div class="${i ? '' : 'on'}"><span>${ym(k)}</span><i><u style="width:${Math.round(tot[i] / mx * 100)}%"></u></i><b>${won(tot[i])}</b></div>`).join('')}</div>`) : ''}
  ${done.length ? fold('idone', `끝난 할부 ${done.length}건`, '', done.sort((a, b) => b.end.localeCompare(a.end)).map(x => `<div class="mrow"><div><b>${esc(x.name)}</b><small>${esc(x.card || '카드 미지정')} · ${x.n}회</small></div><span>${won(x.total)}</span><em>${ym(x.end)} 끝</em></div>`).join('')) : ''}
  ${fold('iedit', '이전 할부 직접 수정', `${(master().auto_inst_from || '').slice(0, 7)} 전에 산 것만`, listEditor('instlist', LISTS.instlist.get(), LISTS.instlist.cols) + '<p class="muted small">그 뒤에 산 할부는 카드 내역에서 자동으로 계산됩니다. 개월·첫 청구월·월 납입액을 바꾸면 청구 일정을 똑같이 나눠 다시 만듭니다.</p>')}`;
}
function viewLoans() {
  const months = Array.from({ length: 13 }, (_, i) => C.addMonth(S.month, i - 1)); const m = S.month;
  LISTS.loanlist = { cols: [{ k: 'name', label: '대출명' }, { k: 'borrower', label: '차주', t: 'select', opts: ['은경', '영민', '공동'], blank: '-' }, { k: 'rate', label: '이율(%)', t: 'num', w: 56 }, { k: 'day', label: '이자일', t: 'num', w: 44 }, { k: 'principal', label: '실행금액', t: 'money' }, { k: 'balance', label: '기준 잔액', t: 'money' }, { k: 'base_month', label: '기준월', t: 'month' }, { k: 'note', label: '비고' }], get: () => doc('loans') || [], save: rows => saveDoc('loans', rows.map(r => ({ plan: {}, ...r }))) };
  const loans = S.ctx.loans; const mo = Number(m.slice(5));
  const kindOf = l => /보증금/.test(l.name) ? '보증금 중 돌려줄 돈' : /버팀목|전세/.test(l.name) ? '전세대출' : /어머님|아버님|가족|부모|본가/.test(l.name) ? '가족 차입' : '신용·담보대출';
  const KINDS = [['신용·담보대출', '갚아 나가는 대출'], ['전세대출', '보증금으로 돌려받는 대출'], ['보증금 중 돌려줄 돈', '보증금을 낼 때 빌린 돈'], ['가족 차입', '이자 없는 차입']];
  const rows = loans.map(l => { const bal = C.loanBalance(l, m), p = C.num(l.principal); const paid = Math.max(0, p - bal); const keys = Object.keys(l.plan || {});
    return { l, kind: kindOf(l), bal, p, paid, rate: p ? Math.max(0, Math.min(1, paid / p)) : 0, mInt: Math.round(bal * C.num(l.rate) / 1200), plan: C.num((l.plan || {})[m]),
      next: keys.filter(k => k > m && C.num(l.plan[k])).sort()[0], end: keys.filter(k => C.loanBalance(l, k) === 0).sort()[0] }; });
  const agg = rs => ({ bal: rs.reduce((a, r) => a + r.bal, 0), p: rs.reduce((a, r) => a + r.p, 0), paid: rs.reduce((a, r) => a + r.paid, 0), mInt: rs.reduce((a, r) => a + r.mInt, 0), plan: rs.reduce((a, r) => a + r.plan, 0), n: rs.length });
  const all = agg(rows); const groups = KINDS.map(([k, d]) => ({ k, d, rs: rows.filter(r => r.kind === k).sort((a, b) => b.bal - a.bal) })).filter(g => g.rs.length).map(g => ({ ...g, t: agg(g.rs) }));
  const main = (groups.find(g => g.k === '신용·담보대출') || groups[0] || { t: all, k: '' }); const mt = main.t;
  const lastEnd = (main.rs || []).map(r => r.end).filter(Boolean).sort().pop();
  const seg = ['a', 'b', 'd', 'f'];
  const loanCard = r => { const l = r.l;
    return `<div class="loan ${r.bal === 0 ? 'done' : ''}"><div class="lh"><b>${who(l.borrower)}${esc(l.name)}</b>${r.bal === 0 ? tag('✔ 상환 완료', 'ok') : l.rate ? tag(`연 ${l.rate}%`, 'wait') : ''}</div>
      <div class="lb"><span class="lbl2">남은 잔액</span><b>${won(r.bal)}</b></div>${bar(r.paid, r.p)}
      <div class="lf"><span>갚은 돈 <b class="${r.paid ? 'pos' : ''}">${won(r.paid)}</b> · ${pct(r.rate)}</span><span>실행 ${won(r.p)}</span></div>
      <div class="lgrid"><div><small>월 이자(추정)</small><b>${r.mInt ? won(r.mInt) : '-'}</b></div><div><small>${l.day ? `납부일` : '납부일'}</small><b>${l.day ? `매월 ${l.day}일` : '-'}</b></div><div><small>${mo}월 원금 상환</small><b>${r.plan ? won(r.plan) : '-'}</b></div><div><small>완납 예정</small><b>${r.bal === 0 ? '완납' : r.end || '-'}</b></div></div>
      <div class="lm">${r.next ? `다음 원금 상환 <b>${r.next}</b> ${won(l.plan[r.next])}` : (r.bal ? '이후 원금 상환 계획 없음' : '')}${l.note ? `<br><span class="muted">${esc(l.note)}</span>` : ''}</div></div>`; };
  return `<div class="loanhero"><div class="lh-main"><span>${mo}월 말 ${esc(main.k || '대출')} 남은 잔액 <small>${main.rs ? main.rs.length : all.n}건</small></span><b>${won(mt.bal)}<small>원</small></b>
      <div class="lh-bar"><i style="width:${mt.p ? Math.round(mt.paid / mt.p * 100) : 0}%"></i></div>
      <em>실행 ${won(mt.p)} 중 <b>${won(mt.paid)}</b> 갚음 · ${pct(mt.p ? mt.paid / mt.p : null)}${lastEnd ? ` · 계획대로면 ${lastEnd} 전부 완납` : ''}</em></div>
    <div class="lh-side"><div><span>${mo}월 원금 상환 계획</span><b>${won(all.plan)}</b><small>${rows.filter(r => r.plan).length}건</small></div><div><span>${mo}월 상환 실적</span><b>${won(C.monthSummary(S.ctx, m).repaid)}</b><small>통장 "대출상환"</small></div><div><span>월 이자 (추정)</span><b>${won(all.mInt)}</b><small>잔액 × 이율 ÷ 12</small></div><div><span>전체 대출 잔액</span><b>${won(all.bal)}</b><small>전세·가족 포함 ${all.n}건</small></div></div></div>
  <div class="card"><div class="sechead"><h2>종류별 잔액</h2></div><div class="seg">${groups.map((g, i) => `<i class="sg-${seg[i % 4]}" style="width:${all.bal ? Math.max(1.5, g.t.bal / all.bal * 100) : 0}%" title="${esc(g.k)}"></i>`).join('')}</div>
    <table class="tbl sm mt"><thead><tr><th>종류</th><th class="r">남은 잔액</th><th class="r">갚은 돈</th><th class="r hide-s">실행</th><th class="r hide-s">월 이자(추정)</th></tr></thead><tbody>${groups.map((g, i) => `<tr><td><i class="dot sg-${seg[i % 4]}"></i><b>${esc(g.k)}</b> <small class="muted">${g.t.n}건 · ${esc(g.d)}</small></td><td class="r"><b>${won(g.t.bal)}</b></td><td class="r">${won(g.t.paid)} <small class="muted">${pct(g.t.p ? g.t.paid / g.t.p : null)}</small></td><td class="r hide-s">${won(g.t.p)}</td><td class="r hide-s">${g.t.mInt ? won(g.t.mInt) : '-'}</td></tr>`).join('')}
    <tr class="sum"><td>합계</td><td class="r">${won(all.bal)}</td><td class="r">${won(all.paid)}</td><td class="r hide-s">${won(all.p)}</td><td class="r hide-s">${won(all.mInt)}</td></tr></tbody></table></div>
  ${groups.map(g => `<div class="loangrp"><h3>${esc(g.k)} <small>${esc(g.d)} · 남은 ${won(g.t.bal)}</small></h3><div class="loans">${g.rs.map(loanCard).join('')}</div></div>`).join('')}
  ${sec('월말 잔액 일정 (상환 계획 반영)', `<div class="tablewrap"><table class="tbl sched"><thead><tr><th>대출</th>${months.map(x => `<th class="r ${x === m ? 'curc' : ''}">${x.slice(2).replace('-', '.')}</th>`).join('')}</tr></thead><tbody>${loans.map(l => `<tr><td>${who(l.borrower)}${esc(l.name)}</td>${months.map(x => { const b = C.loanBalance(l, x), pl = C.num((l.plan || {})[x]); return `<td class="r ${x === m ? 'curc' : ''} ${b === 0 ? 'zero' : ''}">${b === 0 ? '완납' : won(b)}${pl ? `<small class="repay">↓ ${won(pl)}</small>` : ''}</td>`; }).join('')}</tr>`).join('')}
    <tr class="sum"><td>합계</td>${months.map(x => `<td class="r ${x === m ? 'curc' : ''}">${won(loans.reduce((a, l) => a + C.loanBalance(l, x), 0))}</td>`).join('')}</tr></tbody></table></div><p class="muted small">↓ 표시는 그 달의 상환 계획입니다. 가로로 넘겨 보세요.</p>`)}
  ${sec('상환 계획 입력', `<form id="planform" class="row gap wrap" autocomplete="off"><select name="loan">${options(loans.map(l => l.name))}</select><input type="month" name="month" value="${m}" required>${moneyInput('amount', '', 'placeholder="상환액 (0이면 삭제)"')}<button class="btn">계획 저장</button></form>`)}
  ${sec('대출 목록 편집', listEditor('loanlist', LISTS.loanlist.get(), LISTS.loanlist.cols))}`;
}
function goalChart(t, target) {
  const W = 640, H = 230, L = 78, R = 14, T = 14, B = 26; const rs = t.rows; if (rs.length < 2) return ''; const cur = C.todayStr().slice(0, 7);
  const mx = Math.max(target, ...rs.map(r => r.planCum), 1); const x = i => L + (W - L - R) * i / (rs.length - 1), y = v => T + (H - T - B) * (1 - Math.max(0, v) / mx);
  const act = rs.filter(r => r.month <= cur); const pt = (a, k) => a.map((r, i) => `${x(i).toFixed(1)},${y(r[k]).toFixed(1)}`).join(' '); const la = act.length - 1; const man = v => `${Math.round(v / 10000).toLocaleString('ko-KR')}만`;
  const ticks = [0, .5, 1].map(f => mx * f); const xt = rs.map((r, i) => i).filter(i => i === 0 || i === rs.length - 1 || (i % 6 === 0 && i < rs.length - 3));
  return `<svg class="gch" viewBox="0 0 ${W} ${H}" role="img" aria-label="계획 누적과 실적 누적 비교">${ticks.map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="g"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${man(v)}</text>`).join('')}
    ${target ? `<line x1="${L}" x2="${W - R}" y1="${y(target)}" y2="${y(target)}" class="tg"/>` : ''}<polyline points="${pt(rs, 'planCum')}" class="pl"/><polyline points="${pt(act, 'actCum')}" class="ac"/>${la >= 0 ? `<circle cx="${x(la)}" cy="${y(act[la].actCum)}" r="5" class="dot2"/>` : ''}
    ${xt.map(i => `<text x="${x(i)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === rs.length - 1 ? 'end' : 'middle'}">${rs[i].month.slice(2).replace('-', '.')}</text>`).join('')}</svg>
    <div class="legend sm"><span><i class="k-ac"></i>실제로 모은 돈</span><span><i class="k-pl"></i>계획</span><span><i class="k-tg"></i>목표 ${man(target)}</span></div>`;
}
function viewGoals() {
  const g = doc('goals') || {}, t = C.goalTracker(S.ctx); const sum = a => (a || []).reduce((x, y) => x + C.num(y.amount ?? y.balance), 0); const cur = C.todayStr().slice(0, 7);
  const mk = (id, key, cols) => { LISTS[id] = { cols, get: () => (doc('goals') || {})[key] || [], save: rows => saveDoc('goals', { ...doc('goals'), [key]: rows }) }; return listEditor(id, LISTS[id].get(), cols); };
  const na = [{ k: 'name', label: '항목' }, { k: 'amount', label: '금액', t: 'money' }]; const wd = g.wedding_date ? Math.round((new Date(g.wedding_date) - new Date(C.todayStr())) / 86400000) : null;
  const ci = Math.max(0, t.rows.findIndex(r => r.month === cur)); const near = S.goalAll ? t.rows : t.rows.slice(Math.max(0, ci - 2), ci + 4); const short = t.need === null ? null : t.need - t.surplus;
  const evs = (g.events || []).filter(e => (e.month || '') >= cur).sort((a, b) => a.month.localeCompare(b.month)).slice(0, 3);
  return `<div class="loanhero"><div class="lh-main"><span>목표 ${won(g.target)}원 중</span><b>${won(t.achieved)}<small>원 모음</small></b><div class="lh-bar"><i style="width:${Math.min(100, Math.round((t.rate || 0) * 100))}%"></i></div>
      <em>${pct(t.rate)} 달성 · 남은 금액 <b>${won(Math.max(0, C.num(g.target) - t.achieved))}</b></em></div>
    <div class="lh-side"><div><span>목표일까지</span><b>${t.dday === null ? '-' : `D-${t.dday}`}</b><small>${g.target_date || ''}</small></div><div><span>결혼까지</span><b>${wd === null ? '-' : `D-${wd}`}</b><small>${g.wedding_date || ''}</small></div><div><span>매달 모아야 할 돈</span><b>${t.need === null ? '-' : won(t.need)}</b><small>남은 ${t.monthsLeft}개월</small></div><div><span>매달 모을 수 있는 돈</span><b>${won(t.surplus)}</b><small>계획 기준</small></div></div></div>
  ${short === null ? '' : `<div class="verdict ${short > 0 ? 'bad' : 'ok'}">${short > 0 ? `지금 계획이면 매달 <b>${won(short)}원</b> 모자랍니다.` : `지금 계획이면 목표일 안에 모을 수 있습니다.`}</div>`}
  <div class="grid2">${sec('계획과 실제', goalChart(t, C.num(g.target)))}
  ${sec('월별', `<div class="gt"><div class="gtr gth"><span>월</span><span>계획</span><span>모은 돈</span><span>누적</span></div>${near.map(r => `<div class="gtr ${r.month === cur ? 'cur' : ''}"><span>${r.month}</span><span>${won(r.plan)}</span><span>${r.month > cur ? '<i class="muted">-</i>' : won(r.actual)}</span><span>${r.month > cur ? '<i class="muted">-</i>' : `<b>${won(r.actCum)}</b>`}</span></div>`).join('')}</div><p class="muted small">모은 돈 = 통장 "저축" + 대출 원금 상환. ${esc(g.tracker_start || '')} 이후 새로 받은 대출은 넣지 않습니다.</p>`, `<button class="btn ghost sm" data-act="goalAll">${S.goalAll ? '가까운 달만' : '전체 보기'}</button>`)}</div>
  ${evs.length ? sec('다가오는 가족행사', evs.map(e => `<div class="mrow"><div><b>${esc(e.event)}</b><small>${esc(e.target || '')}${e.note ? ' · ' + esc(e.note) : ''}</small></div><span>${won(e.amount)}</span><em>${esc(e.month)}</em></div>`).join('')) : ''}
  <h3 class="fh">설정·편집 <small>누르면 펼쳐집니다</small></h3>
  <div class="folds">${fold('gset', '목표 설정', `${won(g.target)} · ${g.target_date || ''}`, `<form id="goalform" class="form"><label>목표 저축액${moneyInput('target', g.target)}</label><label>목표일<input type="date" name="target_date" value="${esc(g.target_date || '')}"></label><label>결혼 목표<input type="date" name="wedding_date" value="${esc(g.wedding_date || '')}"></label><label>월 변동비 가정${moneyInput('monthly_variable', (g.scenario || {}).monthly_variable)}</label><label>시작 전에 모은 돈${moneyInput('base_cumulative', g.base_cumulative)}</label><label>시나리오 기간(개월)<input name="months" inputmode="numeric" value="${(g.scenario || {}).months ?? ''}"></label><label>대출 전액상환분${moneyInput('loan_payoff', (g.scenario || {}).loan_payoff)}</label><label>이자 절감 예상${moneyInput('interest_saving', (g.scenario || {}).interest_saving)}</label><div class="actions full"><button class="btn">저장</button></div></form><p class="muted small">매달 모을 수 있는 돈 = 수입 ${won(t.incomePlan)} − 고정 ${won(t.fixed)} − 변동 ${won(t.variable)}. 시나리오(${t.months}개월)대로면 총 ${won(t.total)}.</p>`)}
  ${fold('gev', '가족행사 계획', `${(g.events || []).length}건 · ${won(sum(g.events))}`, mk('gevents', 'events', [{ k: 'month', label: '월', t: 'month' }, { k: 'event', label: '행사' }, { k: 'target', label: '대상' }, { k: 'amount', label: '금액', t: 'money' }, { k: 'note', label: '비고' }]))}
  ${fold('gd1', '보증금 구성', won(sum(g.deposit_parts)), mk('gdep', 'deposit_parts', na))}
  ${fold('gd2', '만기 때 돌려받는 구성', won(sum(g.deposit_return)), mk('gret', 'deposit_return', na))}
  ${fold('gfa', '가족에게 빌린 돈', won(sum(g.family_loans)), mk('gfam', 'family_loans', na))}
  ${fold('gsa', '저축·투자 계좌', won(sum(g.savings_accounts)), mk('gsav', 'savings_accounts', [{ k: 'name', label: '계좌' }, { k: 'balance', label: '현재 잔액', t: 'money' }]))}</div>`;
}
function viewTax() {
  const tax = doc('tax') || {}; const r = C.taxSummary(S.ctx); const ps = Object.keys(tax.people || {}).sort((a, b) => (a === '은경' ? -1 : b === '은경' ? 1 : 0));
  const inp = (p, k, v) => `<input data-money inputmode="numeric" data-p="${p}" data-k="${k}" aria-label="${p}" value="${fmtDigits(v)}">`;
  const g3 = (label, f, cls = '') => `<div class="txr ${cls}"><span>${label}</span>${ps.map(p => `<span>${f(r[p], p)}</span>`).join('')}</div>`; const head = `<div class="txr txh"><span></span>${ps.map(p => `<span>${who(p)}${p}</span>`).join('')}</div>`;
  const man = (label, k) => g3(label, (x, p) => inp(p, k, tax.people[p].manual[k]), 'in');
  return `<div class="txcards">${ps.map(p => { const x = r[p], full = x.d1 >= x.baseLimit; return `<section class="card txc"><div class="txt">${who(p)}<b>${p}</b>${full ? tag('기본한도 다 참', 'ok') : x.toThreshold ? tag('공제 시작 전', 'wait') : tag('공제 중', 'ok')}</div>
      <span class="txl">예상 절세액</span><b class="txb">${won(x.saving)}<small>원</small></b>
      <div class="txg"><div><span>공제 시작선 (급여의 25%)</span><b>${x.toThreshold ? `${won(x.toThreshold)} 남음` : '넘음'}</b></div>${bar(Math.min(x.total, x.threshold), x.threshold)}</div>
      <div class="txg"><div><span>기본한도 ${won(x.baseLimit)}</span><b>${pct(x.baseLimit ? x.d1 / x.baseLimit : null)}</b></div>${bar(x.d1, x.baseLimit)}</div>
      <p class="txs">${x.toThreshold ? '시작선까지는 <b>혜택 좋은 신용카드</b>를 쓰세요.' : full ? '더 공제받으려면 <b>전통시장·대중교통</b>만 효과가 있습니다.' : `<b>체크카드·현금영수증</b>으로 ${won(x.needDebit)}원 더 쓰면 한도가 찹니다.`}</p>
      ${x.salary && x.total > x.salary ? `<p class="txw">사용액이 총급여보다 큽니다. 입력값을 확인해 주세요.</p>` : ''}</section>`; }).join('')}</div>
  ${sec(`${tax.year}년 계산 과정`, `<div class="tx">${head}${g3('총급여', x => won(x.salary))}${g3('카드 등 사용액', x => won(x.total))}${g3('공제 시작선', x => '−' + won(x.threshold))}${g3('기본공제', x => won(x.d1), 'ln')}${g3('추가공제 <small>시장·교통·문화</small>', x => won(x.d2))}${g3('총 소득공제', x => won(x.deduction), 'sum')}${g3('예상 절세액', x => won(x.saving), 'sum')}</div><p class="muted small">간이 계산이라 실제 연말정산 결과와 다를 수 있습니다.</p>`)}
  ${fold('txd', '사용액 자세히', '결제수단별', `<div class="tx">${head}${g3('신용카드', x => won(x.credit))}${g3('체크·현금영수증', x => won(x.debit))}${g3('대중교통', x => won(x.transit))}${g3('전통시장', x => won(x.market))}${g3('도서·공연', x => won(x.culture))}${g3('합계', x => won(x.total), 'sum')}${g3('공제 안 되는 사용액', x => won(x.auto.제외))}</div><p class="muted small">공과금·통신비·보험료·상품권은 공제에서 자동으로 빠지고, 취소한 구매는 세지 않습니다.</p>`)}
  ${fold('txi', '급여·사용액 입력', `카드 자동 집계는 ${esc(tax.auto_start || '')}부터`, `<div class="tx" id="taxtbl">${head}${g3('총급여(세전)', (x, p) => inp(p, 'salary', tax.people[p].salary), 'in')}${man('신용카드 <small>자동 집계 전</small>', 'credit')}${man('대중교통', 'transit')}${man('체크·현금영수증', 'debit')}${man('전통시장', 'market')}${man('도서·공연', 'culture')}</div><div class="row gap end"><button class="btn" data-act="taxSave">저장</button></div>`)}`;
}
// 어디에 썼나: 고정(이체)·고정(카드)·분류별(카드+통장)·미분류·할부 납입 → 합계는 "쓴 돈"과 같다
function spendParts(s) { const m = s.month; const rM = S.ctx.rows.filter(r => r.useMonth === m), bM = S.ctx.bank.filter(b => b.tx_date.slice(0, 7) === m && C.bankGroup(b.category) === '지출' && b.category !== '고정');
  const by = {}; rM.filter(r => !r.fixed && r.category).forEach(r => by[r.category] = (by[r.category] || 0) + C.num(r.applied)); bM.forEach(b => by[b.category] = (by[b.category] || 0) + C.num(b.withdrawal) - C.num(b.deposit));
  const list = [['고정 (이체)', s.fixedCashTotal, '대출이자·월세·보험 등'], ['고정 (카드)', s.fixedCardActual, '통신·구독·공과금 등'], ...Object.entries(by).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, v, '카드 + 통장']), ['분류 안 됨', s.misc, '아직 분류 안 한 카드'], ['할부 납입', s.result.spent.inst, '지난 할부의 이번 달 몫']].filter(x => x[1] > 0);
  const rest = s.result.spent.total - list.reduce((a, x) => a + x[1], 0); if (Math.abs(rest) >= 1) list.push(['그 외', rest, '조정·선결제 등']); return list; }
function spendDonut(s, dark = false, max = 0) { let pl = spendParts(s).sort((a, b) => b[1] - a[1]); if (max && pl.length > max) pl = [...pl.slice(0, max - 1), [`그 외 ${pl.length - max + 1}개`, pl.slice(max - 1).reduce((a, x) => a + x[1], 0), '']]; const tot = pl.reduce((a, x) => a + x[1], 0) || 1; const PAL = dark ? ['#ffffff', '#9fd3c2', '#f2c66d', '#8fb8f0', '#c9a8f0', '#f3a696', '#7fd0dc', '#d5dc8a', '#b9c4bf'] : ['#17403a', '#2a6a5c', '#d98b3a', '#3f6fb5', '#8a5fbf', '#c9503c', '#4f9aa8', '#9aa53c', '#b9c4bf']; const R = 15.9155; let acc = 0;
  if (!pl.length) return '<div class="empty">아직 쓴 돈이 없어요.</div>';
  const donut = `<svg class="tr-donut${dark ? ' dk' : ''}" viewBox="0 0 42 42" role="img" aria-label="${s.month} 분류별 비중"><circle cx="21" cy="21" r="${R}" fill="none" stroke="${dark ? 'rgba(255,255,255,.14)' : '#e9ede9'}" stroke-width="6"/>${pl.map((x, k) => { const f = Math.max(0, x[1]) / tot * 100; const c = `<circle cx="21" cy="21" r="${R}" fill="none" stroke="${PAL[k % PAL.length]}" stroke-width="6" stroke-dasharray="${Math.max(0, f - .6).toFixed(2)} ${(100 - Math.max(0, f - .6)).toFixed(2)}" stroke-dashoffset="${(25 - acc).toFixed(2)}"/>`; acc += f; return c; }).join('')}<text x="21" y="19.4" text-anchor="middle" class="t1">쓴 돈</text><text x="21" y="24.6" text-anchor="middle" class="t2">${Math.round(s.result.spent.total / 1e4).toLocaleString('ko-KR')}만</text></svg>`;
  return `<div class="tr-dn${dark ? ' dk' : ''}">${donut}<ul class="tr-lg">${pl.map((x, k) => `<li><i class="dot" style="background:${PAL[k % PAL.length]}"></i><span title="${esc(x[2] || '')}">${esc(x[0])}</span><b>${won(x[1])}</b><small>${(x[1] / tot * 100).toFixed(1)}%</small></li>`).join('')}</ul></div>`; }
// 달력: 홈의 "들어온 돈·쓴 돈"과 같은 항목을 날짜에 나눠 놓는다. 날짜가 없는 항목(지난 할부의 이번 달 몫 등)은 달력 아래에 따로 적어 합계를 맞춘다
function calendarItems(m, s) {
  const N = C.num, dim = C.daysIn(m), out = [], day = d => Math.min(Number(d), dim); const add = (d, inn, exp, name, x) => { if (inn || exp) out.push({ d, inn, exp, name, ...x }); };
  S.ctx.rows.filter(r => r.useMonth === m).forEach(r => add(r.spreadPart ? 0 : day(r.used_date.slice(8)), 0, N(r.applied), r.label || r.merchant, { person: r.person, tag: r.fixed ? '고정' : r.category, sub: r.card + (r.K > 1 ? ` · ${r.K}개월 할부 첫 달` : ''), act: 'cardEdit', id: r.id }));
  S.ctx.bank.filter(b => b.tx_date.slice(0, 7) === m).forEach(b => { const g = C.bankGroup(b.category === '확인 필요' ? '' : b.category), x = { tag: b.category, sub: b.account, act: 'bankEdit', id: b.id }, d = day(b.tx_date.slice(8));
    if (g === '지출' && b.category !== '고정') add(d, 0, N(b.withdrawal) - N(b.deposit), b.memo, x); else if (b.category === '부수입') add(d, N(b.deposit) - N(b.withdrawal), 0, b.memo, x); });
  s.fixedCash.forEach(f => add(N(f.day) ? day(f.day) : 0, 0, N(f.transfer), f.name, { person: f.person, tag: '고정', sub: '고정지출 이체', wait: !f.done }));
  s.incomes.forEach(i => add(i.early ? 1 : day(N(i.day) || 1), N(i.amount), 0, i.name, { person: i.person, tag: '급여', sub: i.early ? '전달 말에 받은 이번 달 월급' : '' }));
  add(0, 0, N(s.result.spent.inst), '지난 할부의 이번 달 몫', { tag: '할부', sub: '할부 화면에서 볼 수 있어요' }); return out;
}
function viewCalendar() {
  const m = S.month, s = C.monthSummary(S.ctx, m), items = calendarItems(m, s), dim = C.daysIn(m), today = C.todayStr(); const sum = (a, k) => a.reduce((x, y) => x + y[k], 0); const by = d => items.filter(x => x.d === d);
  const man = v => { const a = Math.abs(v); return a >= 1e6 ? `${Math.round(a / 1e4).toLocaleString('ko-KR')}만` : a >= 1e4 ? `${(Math.round(a / 1e3) / 10).toLocaleString('ko-KR')}만` : won(a); };
  const amt = (v, k) => v ? `<span class="${k}"><em>${k === 'in' === v > 0 ? '+' : '−'}${won(Math.abs(v))}</em><i>${k === 'in' === v > 0 ? '+' : '−'}${man(v)}</i></span>` : '';
  const sel = S.calDay && S.calDay.slice(0, 7) === m ? Number(S.calDay.slice(8)) : today.slice(0, 7) === m ? Number(today.slice(8)) : Math.max(1, ...items.map(x => x.d)); const lead = new Date(m + '-01T00:00:00').getDay(), WD = ['일', '월', '화', '수', '목', '금', '토'];
  const cells = Array.from({ length: dim }, (_, k) => { const d = k + 1, key = `${m}-${String(d).padStart(2, '0')}`, t = by(d), i = sum(t, 'inn'), e = sum(t, 'exp'), w = (lead + k) % 7; return `<button type="button" class="cal-d${d === sel ? ' on' : ''}${key === today ? ' today' : ''}${key > today ? ' fut' : ''}${w === 0 ? ' sun' : w === 6 ? ' sat' : ''}" data-act="calPick" data-d="${key}" aria-pressed="${d === sel}" aria-label="${d}일 들어온 돈 ${won(i)}원, 쓴 돈 ${won(e)}원"><b>${d}</b>${amt(i, 'in')}${amt(e, 'out')}</button>`; }).join('');
  const row = x => `<div class="cf-row${x.act ? ' hm-rc' : ''}"${x.act ? ` data-act="${x.act}" data-id="${x.id}" role="button" tabindex="0"` : ''}><div class="bk-t"><b>${x.person ? who(x.person) : ''}${esc(x.name)}</b><span>${x.tag ? tag(x.tag, x.tag === '고정' ? 'fix' : x.inn ? 'ok' : 'cat') : tag('분류 안 됨', 'warn')}${x.wait ? tag('예정', 'wait') : ''}<small>${esc(x.sub || '')}</small></span></div><div class="bk-a"><b class="${x.inn ? 'pos' : ''}">${x.inn ? '+' + won(x.inn) : (x.exp < 0 ? '+' : '−') + won(Math.abs(x.exp))}</b></div></div>`;
  const list = by(sel).sort((a, b) => b.inn - a.inn || b.exp - a.exp), rest = by(0); const I = s.income, E = s.result.spent.total;
  return `<div class="cal"><section class="card flush"><div class="cal-sum"><div><span>들어온 돈</span><b class="pos">+${won(I)}</b></div><div><span>쓴 돈</span><b>−${won(E)}</b></div><div><span>남은 돈</span><b class="${I - E < 0 ? 'neg' : ''}">${I - E < 0 ? '▲ ' : ''}${won(I - E)}</b></div></div>
    <div class="cal-g"><div class="cal-w">${WD.map((w, k) => `<span class="${k === 0 ? 'sun' : k === 6 ? 'sat' : ''}">${w}</span>`).join('')}</div><div class="cal-m">${'<i></i>'.repeat(lead)}${cells}</div></div></section>
  <div class="col"><section class="card flush"><div class="listhead cal-lh"><b>${Number(m.slice(5))}월 ${sel}일 <small>${WD[(lead + sel - 1) % 7]}요일</small></b><span>${sum(list, 'inn') ? `<b class="pos">+${won(sum(list, 'inn'))}</b> ` : ''}${sum(list, 'exp') ? `<b>−${won(sum(list, 'exp'))}</b>` : ''}</span></div>${list.length ? list.map(row).join('') : '<div class="empty">이 날은 들어온 돈도 쓴 돈도 없어요.</div>'}</section>
  ${rest.length ? `<section class="card flush"><div class="listhead cal-lh"><b>날짜 없는 비용</b><span><b>−${won(sum(rest, 'exp'))}</b></span></div>${rest.map(row).join('')}</section>` : ''}
  <p class="muted small">카드는 결제한 날, 고정지출은 정해 둔 이체일에 넣어요. 카드대금·이체·정산입금·대출은 들어온 돈·쓴 돈이 아니라서 빠집니다.</p></div></div>`;
}
function viewTrend() {
  const months = C.monthsWithData(S.ctx); const cur = C.todayStr().slice(0, 7); if (!months.includes(cur)) months.push(cur);
  const rows = months.map(m => C.monthSummary(S.ctx, m)); const cats = rows[0].variable.map(v => v.cat); const allP = [...new Set(rows.flatMap(r => r.persons))];
  const parts = spendParts; const man = v => Math.round(v / 1e4).toLocaleString('ko-KR');
  const fixedOf = s => s.fixedCashTotal + s.fixedCardActual; const sel = rows.find(r => r.month === S.month) || rows[rows.length - 1]; const si = rows.indexOf(sel); const prev = rows[si - 1];
  const max = Math.max(1, ...rows.map(r => r.result.spent.total)); const top = Math.ceil(max / 1e6) * 1e6; const W = 100 / rows.length;
  const chart = `<div class="tr-chart" role="img" aria-label="월별 쓴 돈 막대그래프"><div class="tr-y">${[1, .75, .5, .25, 0].map(f => `<span>${man(top * f)}</span>`).join('')}</div><div class="tr-plot">${[.25, .5, .75, 1].map(f => `<i class="tr-grid" style="bottom:calc(22px + (100% - 40px) * ${f})"></i>`).join('')}
    ${rows.map(r => { const t = r.result.spent.total, fx = Math.min(t, fixedOf(r)); return `<button type="button" class="tr-bar${r === sel ? ' on' : ''}" style="width:${W}%" data-act="trendPick" data-m="${r.month}" aria-label="${r.month} 쓴 돈 ${won(t)}원"><span class="tr-v">${man(t)}</span><span class="tr-col" style="height:${t / top * 100}%"><i class="vr" style="flex:${Math.max(0, t - fx)}"></i><i class="fx" style="flex:${fx}"></i></span><span class="tr-x">${Number(r.month.slice(5))}월</span></button>`; }).join('')}</div></div>
    <div class="tr-legend"><span><i class="dot fx"></i>고정비</span><span><i class="dot vr"></i>변동비</span><span class="muted">단위 만원 · 막대를 누르면 그 달 내용이 나와요</span></div>`;
  const d = sel.result; const dv = prev ? d.spent.total - prev.result.spent.total : null; const pl = parts(sel); const tot = pl.reduce((a, x) => a + x[1], 0) || 1;
  const kv = (k, v, cls = '') => `<div><span>${k}</span><b class="${cls}">${v}</b></div>`;
  const head = `<div class="tr-grid2"><section class="card"><div class="sechead"><h2>월별 쓴 돈</h2><span class="muted small">${rows[0].month} ~ ${rows[rows.length - 1].month}</span></div>${chart}
      <div class="tr-detail"><div class="tr-dh"><b>${sel.month}${d.open ? ' <small>진행 중</small>' : ''}</b><a href="#/home" data-act="gotoMonth" data-m="${sel.month}">이 달 홈으로 ›</a></div>
        ${kv('쓴 돈', won(d.spent.total))}${kv('전월 대비', dv === null ? '-' : `${dv > 0 ? '+' : dv < 0 ? '−' : ''}${won(Math.abs(dv))}${prev.result.spent.total ? ` <small>(${dv > 0 ? '+' : ''}${(dv / prev.result.spent.total * 100).toFixed(1)}%)</small>` : ''}`, dv > 0 ? 'neg' : dv < 0 ? 'pos' : '')}${kv('고정비', won(fixedOf(sel)))}${kv('변동비', won(d.spent.total - fixedOf(sel)))}${kv('수입', won(sel.income))}${kv(d.open ? '남는 돈 (현재)' : '남는 돈', `${d.leftNow < 0 ? '▲ ' : ''}${won(d.leftNow)}`, d.leftNow < 0 ? 'neg' : '')}${kv('저축', won(sel.saved))}${kv('대출 상환', won(sel.repaid))}</div></section>
    <section class="card"><div class="sechead"><h2>어디에 썼나</h2><span class="muted small">${sel.month} · 금액순</span></div>
      ${spendDonut(sel)}</section></div>`;
  const last = rows.slice(-3).reverse(); const line = (label, f, cls = '') => `<tr class="${cls}"><td>${label}</td>${last.map((r, k) => `<td class="r${k === 0 ? ' now' : ' past'}">${f(r)}</td>`).join('')}</tr>`;
  const usedCats = cats.filter(c => last.some(r => (r.variable.find(v => v.cat === c) || {}).actual)); const usedP = allP.filter(p => last.some(r => r.persons.includes(p)));
  return head + sec('최근 3개월 비교', `<div class="tablewrap"><table class="tbl sm tr-cmp" data-rt="keep"><thead><tr><th>항목</th>${last.map((r, k) => `<th class="r${k === 0 ? ' now' : ' past'}">${k === 0 ? `<span class="tr-pill">${r.result.open ? '이번 달 · 진행 중' : '최근 달'}</span>` : `<span class="tr-pill past">${k === 1 ? '지난달' : '지지난달'}</span>`}<a href="#/home" data-act="gotoMonth" data-m="${r.month}">${Number(r.month.slice(5))}월</a></th>`).join('')}</tr></thead><tbody>
    ${line('수입', r => won(r.income))}${line('쓴 돈', r => `<b>${won(r.result.spent.total)}</b>`)}${line('남는 돈', r => `<b class="${r.result.leftNow < 0 ? 'neg' : ''}">${r.result.leftNow < 0 ? '▲ ' : ''}${won(r.result.leftNow)}</b>`, 'sum')}
    ${line('고정 (이체)', r => won(r.fixedCashTotal))}${line('고정 (카드)', r => won(r.fixedCardActual))}${usedCats.map(c => line(esc(c), r => won((r.variable.find(v => v.cat === c) || {}).actual || 0))).join('')}${usedP.map(p => line(`${p} 용돈`, r => r.persons.includes(p) && r.allowance[p] ? won(r.allowance[p].used + r.allowance[p].advance) : '-')).join('')}
    ${line('카드 사용 합계', r => won(r.cardTotal))}${line('카드대금 (낸 돈)', r => won(r.billTotal.actual ?? r.billTotal.expected))}${line('저축', r => won(r.saved))}${line('대출 상환', r => won(r.repaid))}</tbody></table></div>
    <p class="muted small">카드는 쓴 달 기준입니다. 남는 돈 = 수입 − 쓴 돈(고정 이체 + 카드 사용 + 할부 월 납입 + 통장 지출).</p>`);
}
function closeSnapshot(m) { const s = C.monthSummary(S.ctx, m); const g = C.goalTracker(S.ctx); return { 수입: s.income, 부수입: s.side, '고정(현금) 이체': s.fixedCashTotal, '고정(카드) 예산': s.fixedCardBudget, '고정(카드) 승인': s.fixedCardActual, ...Object.fromEntries(s.variable.flatMap(v => [[`${v.cat} 예산`, v.budget], [`${v.cat} 실행`, v.actual]])), ...Object.fromEntries(s.persons.flatMap(p => [[`${p} 용돈`, s.allowance[p].used], [`${p} 가불`, s.allowance[p].advance]])), 할부: s.installment, 기타: s.misc, '카드대금 승인기준': s.billTotal.expected, '카드대금 실제': s.billTotal.actual, '승인−청구 차액': s.billTotal.discount, '모임통장 예상 월말': s.mainEnd, '저축 실적': s.saved, '대출상환 실적': s.repaid, '목표 누적': g.achieved, '대출 잔액': s.loanTotal, 저축률: s.saveRate }; }
function viewCloses() {
  const cs = S.data.closes.slice().sort((a, b) => b.month.localeCompare(a.month)); if (!cs.length) return `<section class="card empty">아직 마감한 달이 없습니다. 홈 화면 아래의 "월 마감 저장"을 누르면 그 시점의 숫자가 여기에 보관됩니다.</section>`;
  const keys = [...new Set(cs.flatMap(c => Object.keys(c.snapshot)))];
  return sec('마감 기록 (저장 당시 값)', `<div class="tablewrap"><table class="tbl sm"><thead><tr><th>항목</th>${cs.map(c => `<th class="r">${c.month}<br><small>${c.closed_at.slice(0, 10)}</small></th>`).join('')}</tr></thead><tbody>${keys.map(k => `<tr><td>${esc(k)}</td>${cs.map(c => `<td class="r">${k === '저축률' ? pct(c.snapshot[k]) : won(c.snapshot[k])}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p class="muted small">마감 후 데이터를 고쳐도 이 표의 숫자는 바뀌지 않습니다. 다시 저장하면 덮어씁니다.</p>`);
}
function masterDefs() {
  const ms = master(); const acct = () => (master().accounts || []).map(a => a.name), cardsN = () => (master().cards || []).map(c => c.name); const ppl = ['은경', '영민', '공동'], d = v => v ? `매월 ${v}일` : '';
  const j = (...a) => a.filter(Boolean).map(esc).join(' · '); const cur = C.todayStr().slice(0, 7); const over = r => r.until && r.until < cur;
  return [
    ['accounts', '통장 (통장 쪼개기)', [{ k: 'name', label: '통장명' }, { k: 'memo', label: '메모' }, { k: 'purpose', label: '용도' }, { k: 'person', label: '사람', t: 'select', opts: ppl }, { k: 'opening', label: `기초잔액 (${ms.opening_date || ''})`, t: 'money' }, { k: 'tracked', label: '장부관리', t: 'bool' }], '장부관리에 체크한 통장만 잔액을 계산합니다. 계좌번호는 저장하지 않습니다.', { short: '통장', name: r => r.name, sub: r => j(r.memo, r.purpose), val: r => r.tracked ? won(r.opening) : '', groups: [['장부에서 잔액을 계산하는 통장 · 금액은 기초잔액', r => r.tracked], ['이름만 쓰는 통장', r => !r.tracked]] }],
    ['assets', '자산 (적금·보증금)', [{ k: 'name', label: '이름' }, { k: 'kind', label: '종류', t: 'select', opts: ['적금·예금', '전세보증금', '기타 자산'] }, { k: 'amount', label: '금액', t: 'money' }, { k: 'note', label: '비고' }], '홈 화면 위젯의 재무상태표에 씁니다. 모임통장 잔액과 받을 정산금은 자동으로 더하니 여기에 적지 마세요. 빚은 대출 화면의 목록에서 고칩니다(이름에 "보증금"이 있으면 "보증금 중 돌려줄 돈"으로 묶임).', { short: '자산', name: r => r.name, sub: r => j(r.kind, r.note), val: r => won(r.amount), groups: [['', () => true]], total: ['자산 합계', 'amount', () => true] }],
    ['cards', '카드', [{ k: 'name', label: '카드' }, { k: 'person', label: '사람', t: 'select', opts: ppl }, { k: 'issuer', label: '카드사 파일', t: 'select', opts: [['lotte', '롯데'], ['kb', '국민'], ['hd', '현대']] }, { k: 'pay_day', label: '결제일', t: 'num', w: 44 }, { k: 'pay_account', label: '결제계좌', t: 'select', opts: acct }, { k: 'period_start', label: '이용기간 시작일', t: 'num', w: 44 }], '카드 이름을 바꾸면 기존 내역과 연결이 끊어지니 바꾸지 마세요. 새 카드는 행을 추가하세요.', { short: '카드', name: r => r.name, sub: r => j(d(r.pay_day) + ' 결제', r.pay_account), val: () => '', groups: [['', () => true]] }],
    ['incomes', '수입', [{ k: 'name', label: '항목' }, { k: 'person', label: '사람', t: 'select', opts: ppl }, { k: 'day', label: '입금일', t: 'num', w: 44 }, { k: 'amount', label: '금액', t: 'money' }, { k: 'deposit', label: '모임통장 입금액 (전액이면 비움)', t: 'money' }, { k: 'account', label: '입금계좌', t: 'select', opts: acct }, { k: 'from', label: '시작월', t: 'month' }, { k: 'until', label: '종료월', t: 'month' }, { k: 'early', label: '전월 말 선지급', t: 'bool' }], '월급이 바뀌면 예전 줄에 종료월을, 새 줄에 시작월을 넣으세요. 지난달 숫자는 그대로 남습니다.', { short: '수입', name: r => r.name, sub: r => j(d(r.day), r.account, r.early && '전월 말 선지급', r.from && `${r.from}부터`, r.until && `${r.until}까지`), val: r => won(r.amount), groups: [['', r => !r.until || r.until > cur], ['끝나는 항목', r => r.until && r.until <= cur]], total: ['다음 달 수입', 'amount', r => C.incomesAt({ incomes: [r] }, C.addMonth(cur, 1)).length] }],
    ['fixed_cash', '고정지출 (현금·이체)', [{ k: 'name', label: '항목' }, { k: 'person', label: '사람', t: 'select', opts: ppl }, { k: 'account', label: '출금계좌', t: 'select', opts: acct }, { k: 'day', label: '출금일', t: 'num', w: 44 }, { k: 'amount', label: '월 금액', t: 'money' }, { k: 'until', label: '종료월', t: 'month' }, { k: 'allowance', label: '용돈 차감', t: 'bool' }, { k: 'via_card', label: '카드로 사용', t: 'bool' }, { k: 'note', label: '비고' }], '"용돈 차감"에 체크한 항목은 전월 카드 용돈·가불만큼 이체액이 줄어듭니다. 기본 용돈을 넘겨 쓴 금액은 이월하지 않습니다.', { short: '고정(이체)', name: r => r.name, sub: r => j(d(r.day), r.account, r.until && `${r.until}까지`), val: r => won(r.amount), groups: [['', r => !over(r)], ['끝난 항목', over]], total: ['매달 이체', 'amount', r => !over(r)] }],
    ['fixed_card', '고정지출 (카드)', [{ k: 'name', label: '항목' }, { k: 'person', label: '사람', t: 'select', opts: ppl }, { k: 'card', label: '카드', t: 'select', opts: cardsN, blank: '-' }, { k: 'due', label: '결제일(참고)' }, { k: 'budget', label: '월 예산', t: 'money' }, { k: 'note', label: '비고' }], '항목명이 카드 내역의 "내용"과 같아야 홈 화면에서 승인 여부가 맞춰집니다.', { short: '고정(카드)', name: r => r.name, sub: r => j(r.due, r.card), val: r => C.num(r.budget) ? won(r.budget) : '실비', groups: [['', () => true]], total: ['매달 카드 고정지출', 'budget', () => true] }],
    ['rules', '자동분류 규칙', [{ k: 'keyword', label: '가맹점 키워드' }, { k: 'card', label: '적용 카드', t: 'select', opts: cardsN, blank: '전체' }, { k: 'category', label: '카테고리', t: 'select', opts: () => master().card_categories || [], blank: '-' }, { k: 'fixed', label: '고정', t: 'bool' }, { k: 'label', label: '내용(항목명)' }, { k: 'settle', label: '정산 대상', t: 'bool' }, { k: 'settle_amount', label: '개인부담 고정액', t: 'money' }, { k: 'memo', label: '정산 메모' }, { k: 'suggest', label: '제안만', t: 'bool' }], '위에서부터 먼저 맞는 규칙을 적용합니다(띄어쓰기는 무시). 카드 파일을 올릴 때 새 건에 적용되고, 미분류 건에는 카드 화면에서 미리 선택된 상태로 제안됩니다. "정산 대상"을 켜면 전액을 정산(돌려받을 돈)으로 걸어 공동 예산에서 뺍니다. "제안만"을 켜면 파일을 올릴 때 바로 적용하지 않고 미분류로 두되, 카드 화면에서 미리 선택된 제안으로만 보여 줍니다.', { short: '자동분류', name: r => r.keyword, sub: r => j(r.label, r.card, r.settle && '정산', C.num(r.settle_amount) && `개인부담 ${won(r.settle_amount)}`, r.suggest && '제안만'), val: r => [r.category && tag(esc(r.category), 'cat'), r.fixed && tag('고정', 'fix')].filter(Boolean).join(' '), groups: [['', () => true]] }],
  ].map(([key, title, cols, help, view]) => ({ key, title, cols, help, ...view }));
}
function viewMaster() {
  const ms = master(), defs = masterDefs(); const tab = S.mtab || 'accounts', D = defs.find(d => d.key === tab);
  defs.forEach(({ key, cols }) => { LISTS['m_' + key] = { cols, get: () => master()[key] || [], save: rows => saveDoc('master', { ...master(), [key]: rows }) }; });
  const tabs = `<div class="mtabs">${[...defs.map(d => [d.key, d.short, (ms[d.key] || []).length]), ['misc', '분류·기준', '']].map(([k, l, n]) => `<button class="${k === tab ? 'on' : ''}" data-act="mtab" data-k="${k}">${l}${n === '' ? '' : `<small>${n}</small>`}</button>`).join('')}</div>`;
  if (!D) return tabs + sec('분류·기준', `<form id="miscform" class="form"><label class="full">카드 카테고리 (쉼표로 구분)<input name="card_categories" value="${esc((ms.card_categories || []).join(', '))}"></label><label class="full">통장 분류 (쉼표로 구분)<input name="bank_categories" value="${esc((ms.bank_categories || []).join(', '))}"></label>
    <label>새 방식 시작 월<input type="month" name="start_month" value="${esc(ms.start_month || '')}"></label><label>기초잔액 기준일<input type="date" name="opening_date" value="${esc(ms.opening_date || '')}"></label>
    <label>월초 고정지출 일괄 출금일<input name="fixed_day" inputmode="numeric" autocomplete="off" value="${(ms.flow || {}).fixed_day ?? 2}"></label><label>카드대금 이체일(급여 후)<input name="card_day" inputmode="numeric" autocomplete="off" value="${(ms.flow || {}).card_day ?? 10}"></label>
    <label class="chk full"><input type="checkbox" name="deduct_card" ${ms.allowance_deduct_card !== false ? 'checked' : ''}> 전월 카드 용돈을 이번 달 용돈 이체액에서 뺍니다 (끄면 가불만 뺍니다)</label>
    <div class="actions full"><button class="btn">저장</button></div></form><p class="muted small">"용돈"·"용돈가불" 카테고리 이름은 용돈 차감 계산에, "리셀"은 예산 제외에, 통장 분류의 "급여·부수입·정산입금·고정·경조사·가족·기타·이체·카드대금·저축·대출상환"은 집계에 쓰이니 이름을 바꾸지 마세요. 새로 추가한 통장 분류는 지출로 봅니다.</p>`);
  const rows = (ms[tab] || []).map((r, i) => ({ r, i })); const row = ({ r, i }) => `<button class="mrow" data-act="mEdit" data-k="${tab}" data-i="${i}"><div>${who(r.person)}<b>${esc(D.name(r) || '(이름 없음)')}</b><small>${D.sub(r)}</small></div><span>${D.val(r)}</span><em>›</em></button>`;
  return `${tabs}${sec(D.title, `${D.groups.map(([label, f]) => { const g = rows.filter(x => f(x.r)); return g.length ? `${label ? `<h3 class="mgh">${label} <small>${g.length}</small></h3>` : ''}<div class="mlist">${g.map(row).join('')}</div>` : ''; }).join('')}${D.total ? `<div class="mtot"><span>${D.total[0]}</span><b>${won(rows.filter(x => D.total[2](x.r)).reduce((a, x) => a + C.num(x.r[D.total[1]]), 0))}</b></div>` : ''}${D.help ? `<p class="muted small">${D.help}</p>` : ''}`, `<button class="btn sm" data-act="mEdit" data-k="${tab}" data-i="-1">+ 추가</button>`)}`;
}
// 기초 데이터 한 건 수정
function masterModal(key, i) {
  const D = masterDefs().find(d => d.key === key), L = LISTS['m_' + key]; const isNew = i < 0; const src = isNew ? {} : (L.get()[i] || {}); const before = JSON.stringify(src);
  const fld = c => { const v = src[c.k], n = `data-k="${c.k}"`; if (c.t === 'bool') return `<label class="chk full"><input type="checkbox" ${n} ${v ? 'checked' : ''}> ${esc(c.label)}</label>`;
    const el = c.t === 'select' ? `<select ${n}>${options(typeof c.opts === 'function' ? c.opts() : c.opts, v, c.blank ?? (isNew ? '선택' : undefined))}</select>` : c.t === 'money' ? `<input ${n} data-money inputmode="numeric" value="${v === undefined || v === null || v === '' ? '' : fmtDigits(v)}">` : c.t === 'num' ? `<input ${n} inputmode="numeric" value="${esc(v ?? '')}">` : c.t === 'month' ? `<input type="month" ${n} value="${esc(v ?? '')}">` : `<input ${n} autocomplete="off" value="${esc(v ?? '')}">`;
    return `<label class="${['note', 'purpose', 'keyword'].includes(c.k) || c === D.cols[0] ? 'full' : ''}">${esc(c.label)}${el}</label>`; };
  openModal(`<h2>${esc(D.short)} ${isNew ? '추가' : '수정'}</h2><form class="form" id="mform">${D.cols.map(fld).join('')}<div class="actions full">${isNew ? '' : '<button type="button" class="btn ghost danger" id="mdel">삭제</button>'}<button type="button" class="btn ghost" id="mno">취소</button><button class="btn">저장</button></div></form>`, sh => {
    const f = sh.querySelector('#mform'); const rowsNow = () => { const rs = L.get().slice(); if (!isNew && JSON.stringify(rs[i] || {}) !== before) { toast('그 사이 내용이 바뀌었습니다. 닫고 다시 열어 주세요.', true); return null; } return rs; };
    sh.querySelector('#mno').onclick = closeModal;
    const del = sh.querySelector('#mdel'); if (del) del.onclick = () => { if (!confirm(`"${D.name(src)}"을(를) 삭제할까요?`)) return; const rs = rowsNow(); if (!rs) return; rs.splice(i, 1); closeModal(); L.save(rs); };
    f.onsubmit = e => { e.preventDefault(); const r = { ...src }; D.cols.forEach(c => { const el = f.querySelector(`[data-k="${c.k}"]`); const v = c.t === 'bool' ? el.checked : c.t === 'money' ? toNum(el.value) : c.t === 'num' ? (el.value === '' ? 0 : Number(el.value) || 0) : el.value.trim(); if (isNew || c.k in src || v) r[c.k] = v; });
      if (!r[D.cols[0].k]) { toast(`${D.cols[0].label}을(를) 적어 주세요.`, true); return; } const rs = rowsNow(); if (!rs) return; if (isNew) rs.push(r); else rs[i] = r; closeModal(); L.save(rs); };
  });
}
function viewData() {
  const meta = doc('meta') || {}; const checks = (meta.checks || []).map(c => ({ ...c, actual: S.ctx.rows.filter(r => r.useMonth === c.month && r.card === c.card && r.source === 'excel').reduce((a, r) => a + ((r.raw || {}).excel_applied ?? (C.num(r.amount) + C.num(r.adjustment))), 0) }));
  const okN = checks.filter(c => c.actual === c.expected).length;
  return `${sec('가져오기 · 내보내기', `<div class="row gap wrap"><label class="btn">이관 파일(JSON) 가져오기<input type="file" id="seedfile" accept=".json" hidden></label><button class="btn ghost" data-act="export">전체 백업 내려받기</button></div><p class="muted small">이관 파일은 미니가 기존 엑셀(7~11월)과 v4 기준정보로 만든 <b>우리의장부_이관데이터.json</b>입니다. 이미 있는 내역은 건너뛰므로 다시 올려도 중복되지 않습니다. 백업 파일에는 가계부 전체가 들어 있으니 안전한 곳에 보관하세요.</p><div id="seedResult"></div>`)}
  ${checks.length ? sec(`엑셀 대조 ${okN}/${checks.length} 일치`, `<table class="tbl sm"><thead><tr><th>대상 (엑셀 시트의 반영액 합계 = 금액 + 조정액)</th><th class="r">엑셀</th><th class="r">앱</th><th class="c">결과</th></tr></thead><tbody>${checks.map(c => `<tr><td>${esc(c.label)}</td><td class="r">${won(c.expected)}</td><td class="r">${won(c.actual)}</td><td class="c">${c.actual === c.expected ? tag('일치', 'ok') : tag(signed(c.actual - c.expected), 'warn')}</td></tr>`).join('')}</tbody></table><p class="muted small">이관한 뒤 앱에서 조정액을 고치면 차이가 생길 수 있습니다.</p>`) : ''}
  ${(meta.warnings || []).length ? sec(`확인 필요 ${meta.warnings.length}건 (엑셀 이관 시 발견)`, `<ul class="plain">${meta.warnings.map(w => `<li>${esc(w)}</li>`).join('')}</ul>`) : ''}`;
}
function viewAudit() {
  setTimeout(async () => { const box = document.querySelector('#auditbox'); if (!box) return; try { const rows = await S.store.audit(); const names = Object.fromEntries(S.member.members.map(m => [m.user_id, m.display_name])); const T = { ledger_card_tx: '카드', ledger_bank_tx: '통장', ledger_card_bills: '카드대금' }, A = { insert: '추가', update: '수정', delete: '삭제' };
    const diff = a => { const b = a.before || {}, n = a.after || {}; const skip = ['updated_at', 'updated_by', 'created_at', 'created_by', 'household_id', 'id']; if (a.action !== 'update') { const x = n.merchant || n.memo || b.merchant || b.memo || a.row_id; return esc(`${x} ${won(n.amount ?? n.withdrawal ?? n.deposit ?? n.actual ?? b.amount ?? '')}`); } return Object.keys(n).filter(k => !skip.includes(k) && JSON.stringify(b[k]) !== JSON.stringify(n[k])).map(k => `${esc(k)}: ${esc(b[k] ?? '∅')} → ${esc(n[k] ?? '∅')}`).join('<br>'); };
    box.innerHTML = rows.length ? `<table class="tbl sm"><thead><tr><th>시각</th><th>누가</th><th>대상</th><th>작업</th><th>내용</th></tr></thead><tbody>${rows.map(a => `<tr><td>${esc(new Date(a.at).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' }))}</td><td>${esc(names[a.actor] || '-')}</td><td>${T[a.tbl] || esc(a.tbl)}</td><td>${A[a.action] || esc(a.action)}</td><td><small>${diff(a)}</small></td></tr>`).join('')}</tbody></table>` : '<div class="empty">변경 이력이 없습니다.</div>'; } catch (e) { box.textContent = e.message; } }, 0);
  return `<section class="card flush"><div id="auditbox" class="tablewrap"><div class="empty">불러오는 중…</div></div></section><p class="muted small">카드·통장·카드대금의 최근 변경 200건입니다.</p>`;
}
function viewAccount() {
  const h = S.member.household;
  return `${sec('함께 쓰는 사람', `<div class="chips">${S.member.members.map(m => `<span class="chip ${personClass(m.display_name)}">${esc(m.display_name)}</span>`).join('')}</div>
  ${S.member.members.length < h.max_members ? `<p>초대 코드: <b class="code">${esc(h.invite_code)}</b></p><p class="muted small">상대방이 이 주소에서 가입한 뒤 "가계부 연결" 화면에 이 코드를 넣으면 같은 가계부를 봅니다. 두 사람이 모두 들어오면 코드는 더 쓸 수 없습니다.</p>` : '<p class="muted small">두 사람이 모두 연결됐습니다.</p>'}`)}
  ${sec('이 기기', `<p class="muted small">${esc(S.session.user.email || '')} (${S.store.mode === 'demo' ? '데모' : '로그인됨'}) · 로그아웃하지 않으면 다시 로그인하지 않아도 됩니다.</p>
    <div class="row gap wrap" id="biobox"><span class="muted small">지문·얼굴 잠금 확인 중…</span></div>
    <div class="row gap mt"><button class="btn" data-act="pwChange">비밀번호 바꾸기</button><button class="btn ghost" data-act="logout">로그아웃</button></div>`)}`;
}

async function migrate() {
  for (const fn of [C.migrateV2, C.migrateV3, C.migrateV4]) { const plan = fn(S.data); if (!plan) continue;
    for (const c of plan.cardPatches) Object.assign(S.data.card_tx.find(x => x.id === c.id), await S.store.updateCard(c.id, c.patch));
    for (const b of plan.bankPatches) Object.assign(S.data.bank_tx.find(x => x.id === b.id), await S.store.updateBank(b.id, b.patch));
    await S.store.saveDoc('master', plan.master); S.data.docs.master = plan.master; }
}
// ---------- 동작
const ACT = {
  month(el) { S.month = C.addMonth(S.month, Number(el.dataset.d)); S.sel.clear(); render(); },
  trendPick(el) { S.month = el.dataset.m; render(); },
  goCash() { document.querySelector('#cashplan')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); },
  calPick(el) { S.calDay = el.dataset.d; keepScroll(); },
  gotoMonth(el) { S.month = el.dataset.m; if (location.hash === el.getAttribute('href')) { render(); window.scrollTo(0, 0); } },
  authMode() { S.authMode = S.authMode === 'up' ? 'in' : 'up'; render(); },
  async bioOn() { try { await bioEnable(S.session.user.email); S.unlocked = true; markSeen(); toast('다음부터 지문·얼굴로 열립니다.'); render(); } catch { toast('설정하지 못했습니다. 이 기기에서 지문·얼굴 인식이 켜져 있는지 확인해 주세요.', true); } },
  bioOff() { bioDisable(); toast('지문·얼굴 잠금을 껐습니다.'); render(); },
  breakdown(el) { breakdownModal(el.dataset.k); },
  pwChange() {
    openModal(`<h2>비밀번호 바꾸기</h2><p class="muted small">${esc(S.session.user.email || '')} 계정의 비밀번호를 새로 정합니다. 지금 비밀번호는 몰라도 됩니다.</p><form class="form" id="pwform"><label class="full">새 비밀번호 (8자 이상)<input name="p1" type="password" minlength="8" required autocomplete="new-password"></label><label class="full">한 번 더<input name="p2" type="password" minlength="8" required autocomplete="new-password"></label><label class="full" id="pwcode" hidden>메일로 온 확인 번호<input name="code" inputmode="numeric" autocomplete="one-time-code"></label><label class="chk full"><input type="checkbox" id="pwshow"> 비밀번호 보기</label><p class="full small neg" id="pwmsg" role="alert"></p><div class="actions full"><button type="button" class="btn ghost" id="pwno">취소</button><button class="btn">바꾸기</button></div></form>`, sh => {
      const f = sh.querySelector('#pwform'), msg = sh.querySelector('#pwmsg'), code = sh.querySelector('#pwcode'); sh.querySelector('#pwno').onclick = closeModal;
      sh.querySelector('#pwshow').onchange = e => { f.p1.type = f.p2.type = e.target.checked ? 'text' : 'password'; };
      f.onsubmit = async e => { e.preventDefault(); e.stopPropagation(); msg.textContent = ''; const b = f.querySelector('.btn:not(.ghost)');
        if (f.p1.value !== f.p2.value) { msg.textContent = '두 칸의 비밀번호가 다릅니다.'; return; } if (!code.hidden && !f.code.value.trim()) { msg.textContent = '메일로 온 확인 번호를 넣어 주세요.'; return; }
        b.disabled = true; try { const r = await S.store.changePassword(f.p1.value, code.hidden ? '' : f.code.value.trim()); if (r === 'code') { code.hidden = false; f.code.focus(); msg.textContent = '본인 확인을 위해 가입한 메일로 확인 번호를 보냈습니다.'; } else { closeModal(); toast('비밀번호를 바꿨습니다. 새 앱에서 이 비밀번호로 로그인하세요.'); } }
        catch (x) { msg.textContent = x.message; } finally { b.disabled = false; } };
    });
  },
  alertsOpen() { APP?.openAlerts(); },
  logout() { run(async () => { bioDisable(); APP?.clearKey(); await S.store.signOut(); S.session = null; S.member = null; S.data = null; render(); }); },
  modalClose() { closeModal(); },
  guideJump(el, e) { e && e.preventDefault(); document.getElementById(el.dataset.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); },
  liveReload() { liveReload(); },
  conflictLoad() { const c = S.conflict; if (!c) return; S.data.docs[c.key] = c.theirs; S.conflict = null; closeModal(); rebuild(); render(); toast('최신 내용을 불러왔어요. 필요한 부분만 다시 고쳐 주세요.'); },
  conflictForce() { const c = S.conflict; if (!c) return; S.conflict = null; closeModal(); run(async () => { await S.store.saveDoc(c.key, c.merged, true); S.data.docs[c.key] = c.merged; rebuild(); render(); }, c.msg); },
  todo(el) { closeModal(); S.flash = el.dataset.flash || ''; if (el.dataset.kind !== undefined) S.cardFilter = { card: '', kind: el.dataset.kind }; },
  cfToggle(el) { S.cfOpen = !S.cfOpen; const t = el.closest('table'); t.classList.toggle('cfopen', S.cfOpen); el.setAttribute('aria-expanded', S.cfOpen ? 'true' : 'false'); el.querySelector('.cfx').textContent = S.cfOpen ? '▾ 지난 내역 접기' : '▸ 지난 내역 펼치기'; try { localStorage.setItem('ol_cfopen', S.cfOpen ? '1' : ''); } catch {} },
  billOpen(el) { S.billOpen = S.billOpen === el.dataset.card ? '' : el.dataset.card; const y = window.scrollY; render(); window.scrollTo(0, y); },
  bankSort() { S.bankSort = S.bankSort === 'asc' ? 'desc' : 'asc'; render(); },
  bankPaste() { bankPasteModal(); },
  jump(el) { document.getElementById(el.dataset.to)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); },
  cardFilter(el) { S.cardFilter[el.dataset.k] = el.dataset.v; S.sel.clear(); render(); },
  instOk(el) { const id = Number(el.dataset.id); run(async () => { const row = await S.store.updateCard(id, { inst_checked: true }); Object.assign(S.data.card_tx.find(x => x.id === id), row); rebuild(); keepScroll(); }, '할부 확인했습니다.'); },
  selToggle(el) { const id = Number(el.dataset.id); S.sel.has(id) ? S.sel.delete(id) : S.sel.add(id); if (!S.sel.size) S.bulkCat = ''; keepScroll(); },
  selAll() { const rs = cardRows().filter(r => !r.spreadPart); const all = rs.length && rs.every(r => S.sel.has(r.id)); rs.forEach(r => all ? S.sel.delete(r.id) : S.sel.add(r.id)); if (!S.sel.size) S.bulkCat = ''; keepScroll(); },
  selClear() { S.sel.clear(); S.bulkCat = ''; keepScroll(); },
  bulkPick(el) { S.bulkCat = S.bulkCat === el.dataset.cat ? '' : el.dataset.cat; keepScroll(); },
  bulkApply() { const c = S.bulkCat;
    const jobs = c ? [...S.sel].map(id => [id, c === '__fixed' ? { fixed: true } : c === '__none' ? { category: '', fixed: false } : { category: c, fixed: false }])
      : bulkOwn().map(r => [r.id, stagePatch(r, S.stage[r.id])]);
    if (!jobs.length) return;
    run(async () => { for (const [id, patch] of jobs) { Object.assign(S.data.card_tx.find(x => x.id === id), await S.store.updateCard(id, patch)); delete S.stage[id]; S.sel.delete(id); } if (c) S.sel.clear(); S.bulkCat = ''; rebuild(); keepScroll(); }, `${jobs.length}건을 반영했습니다.`); },
  cardEdit(el) { cardModal(S.ctx.rows.find(r => r.id === Number(el.dataset.id))); },
  cardNew() { cardModal(null); },
  noop() { },
  stagePick(el) { const r = S.ctx.rows.find(x => x.id === Number(el.dataset.id)); const st = stageOf(r); st.auto = false;
    if (el.dataset.cat === '__fixed') { st.fixed = !st.fixed; if (st.fixed && !st.label) { const rule = C.applyRules(master(), r.card, r.merchant); st.label = (rule && rule.label) || ''; } }
    else st.category = st.category === el.dataset.cat ? '' : el.dataset.cat;
    const y = window.scrollY; render(); window.scrollTo(0, y); },
  stageClear() { S.ctx.rows.filter(r => r.useMonth === S.month && r.unclassified).forEach(r => { S.stage[r.id] = { category: '', fixed: false, label: '', auto: false }; }); render(); },
  stageApply() { const list = stageList(); if (!list.length) return; const miss = list.filter(x => x.st.fixed && !x.st.label && !x.r.label); if (miss.length && !confirm(`고정 항목을 고르지 않은 건이 ${miss.length}건 있습니다. 그대로 반영할까요?`)) return;
    run(async () => { for (const { r, st } of list) { const patch = stagePatch(r, st); Object.assign(S.data.card_tx.find(x => x.id === r.id), await S.store.updateCard(r.id, patch)); delete S.stage[r.id]; } rebuild(); render(); }, `${list.length}건을 반영했습니다.`); },
  settleDone(el) { const r = S.ctx.rows.find(x => x.id === Number(el.dataset.id));
    openModal(`<h2>정산 받음</h2><div class="rawinfo"><b>${who(r.person)}${esc(r.label || r.merchant)}</b><span>${r.used_date} · ${esc(r.card)}</span><span>받을 금액 <b>${won(r.settle)}원</b></span></div><p class="muted small">받은 돈은 모임통장에 넣습니다. 토스 거래내역을 올리면 입금이 자동으로 들어오니 보통은 "받음만 표시"를 누르세요(입금 기록까지 남기면 중복될 수 있어요). "정산입금"은 수입에 잡히지 않습니다.</p><div class="actions"><button class="btn ghost" data-act="modalClose">닫기</button><button class="btn ghost" data-act="settleMark" data-id="${r.id}" data-bank="0">받음만 표시</button><button class="btn" data-act="settleMark" data-id="${r.id}" data-bank="1">받음 + 모임통장 입금 기록</button></div>`); },
  settleBulk() { const cks = [...document.querySelectorAll('.settleck:checked')]; const ids = (cks.length ? cks : [...document.querySelectorAll('.settleck')]).map(c => Number(c.dataset.id)); if (!ids.length) return;
    const rows = ids.map(id => S.ctx.rows.find(x => x.id === id && !x.spreadPart)).filter(Boolean), tot = rows.reduce((a, r) => a + r.settle, 0);
    if (!confirm(`${rows.length}건 ${won(tot)}원을 받음 처리할까요?\n(받은 돈은 모임통장에 넣어 주세요. 입금 내역은 토스 거래내역으로 들어옵니다.)`)) return;
    run(async () => { for (const r of rows) Object.assign(S.data.card_tx.find(x => x.id === r.id), await S.store.updateCard(r.id, { settle_done: true })); rebuild(); render(); }, `정산 ${rows.length}건 ${won(tot)}원을 받음 처리했습니다.`); },
  settleMark(el) { const id = Number(el.dataset.id); const r = S.ctx.rows.find(x => x.id === id);
    run(async () => { Object.assign(S.data.card_tx.find(x => x.id === id), await S.store.updateCard(id, { settle_done: true }));
      if (el.dataset.bank === '1') S.data.bank_tx.push(...await S.store.insertBank([{ tx_date: C.todayStr(), account: '모임통장', memo: `정산 ${r.label || r.merchant}`.slice(0, 80), deposit: r.settle, withdrawal: 0, category: '정산입금', fixed: false, note: `${r.used_date} ${r.card} 결제분`, source: 'manual' }]));
      closeModal(); rebuild(); render(); }, '정산을 기록했습니다.'); },
  bankFilter(el) { S.bankFilter = el.dataset.v; render(); },
  cardPick(el) { S.cardFilter.card = S.cardFilter.card === el.dataset.v ? '' : el.dataset.v; S.sel.clear(); if (location.hash === '#/cards') render(); },
  cardKind(el) { S.cardFilter.kind = el.dataset.v; S.sel.clear(); if (location.hash === '#/cards') render(); },
  bankGrp(el) { S.bankGrp = S.bankGrp === el.dataset.v ? '' : el.dataset.v; render(); },
  bankNew() { bankModal(null); },
  bankMatch() { bankMatchModal(); },
  bankEdit(el) { bankModal(S.data.bank_tx.find(b => b.id === Number(el.dataset.id))); },
  fixedDone(el) { const s = C.monthSummary(S.ctx, S.month); const f = s.fixedCash[Number(el.dataset.i)];
    run(async () => {
      if (f.done) { const rows = S.data.bank_tx.filter(b => b.tx_date.slice(0, 7) === S.month && b.fixed && b.memo === f.name && b.source === 'check'); if (!rows.length) return toast('통장 화면에서 직접 입력한 거래입니다. 통장 화면에서 고쳐 주세요.', true); for (const b of rows) { await S.store.deleteBank(b.id); S.data.bank_tx = S.data.bank_tx.filter(x => x.id !== b.id); } }
      else { const day = String(Math.min(f.day || 1, C.daysIn(S.month))).padStart(2, '0');
        S.data.bank_tx.push(...await S.store.insertBank([{ tx_date: `${S.month}-${day}`, account: C.MARK_ACCOUNT, memo: f.name, deposit: 0, withdrawal: f.transfer, category: '고정', fixed: true, note: `→ ${f.account}`, source: 'check' }])); }
      rebuild(); render();
    }); },
  pinToggle(el) { const k = el.dataset.k, a = pins(); setPins(a.includes(k) ? a.filter(x => x !== k) : [...a, k]); },
  closeMonth() { if (!confirm(`${monthLabel(S.month)} 숫자를 지금 값으로 마감 저장할까요?`)) return; run(async () => { const row = await S.store.saveClose(S.month, closeSnapshot(S.month), ''); S.data.closes = S.data.closes.filter(c => c.month !== S.month).concat(row); render(); }, '마감을 저장했습니다.'); },
  mtab(el) { S.mtab = el.dataset.k; render(); },
  mEdit(el) { masterModal(el.dataset.k, Number(el.dataset.i)); },
  goalAll() { S.goalAll = !S.goalAll; keepScroll(); },
  rowAdd(el) { addRow(el.dataset.target, LISTS[el.dataset.target].cols); },
  rowDel(el) { el.closest('tr').remove(); },
  listSave(el) { const L = LISTS[el.dataset.target]; L.save(readList(el.dataset.target, L.cols, L.get())); },
  budgetSave() { const ms = structuredClone(master()); ms.budgets = ms.budgets || { defaults: {}, overrides: {} }; ms.budgets.overrides = ms.budgets.overrides || {}; const ov = { ...(ms.budgets.overrides[S.month] || {}) };
    document.querySelectorAll('#budgetdef label').forEach(l => { const def = l.querySelector('[data-f=def]').value;
      if (l.dataset.new) { const name = l.querySelector('[data-f=name]').value.trim(); if (!name) return; ms.budgets.defaults[name] = toNum(def); if (!ms.card_categories.includes(name)) ms.card_categories.push(name); if (!ms.bank_categories.includes(name)) ms.bank_categories.splice(Math.max(0, ms.bank_categories.indexOf('저축')), 0, name); return; }
      ms.budgets.defaults[l.dataset.cat] = toNum(def); });
    document.querySelectorAll('#budgettbl [data-cat]').forEach(tr => { const cat = tr.dataset.cat, d = C.num(ms.budgets.defaults[cat]), oldDef = C.num(master().budgets.defaults[cat]), mon = toNum(tr.querySelector('[data-f=mon]').value);
      if (mon !== d && !(d !== oldDef && mon === oldDef && !(cat in ov))) ov[cat] = mon; else delete ov[cat]; });
    if (Object.keys(ov).length) ms.budgets.overrides[S.month] = ov; else delete ms.budgets.overrides[S.month]; saveDoc('master', ms); },
  taxSave() { const tax = structuredClone(doc('tax')); document.querySelectorAll('#taxtbl input[data-p]').forEach(i => { const p = tax.people[i.dataset.p]; if (i.dataset.k === 'salary') p.salary = toNum(i.value); else p.manual[i.dataset.k] = toNum(i.value); }); saveDoc('tax', tax); },
  export() { const text = JSON.stringify({ version: 1, exported: new Date().toISOString(), docs: S.data.docs, card_tx: S.data.card_tx, bank_tx: S.data.bank_tx, card_bills: S.data.card_bills, closes: S.data.closes }); const name = `가계부_백업_${C.todayStr()}.json`; if (APP) { APP.saveFile(name, text); return; } const blob = new Blob([text], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); },
};
function keepScroll() { const y = window.scrollY; render(); window.scrollTo(0, y); }
// PC: 카드 내역에서 마우스 오른쪽 버튼을 누르면 그 줄이 선택/해제된다
document.addEventListener('contextmenu', e => { const it = e.target.closest('.item[data-sel]'); if (!it || e.target.closest('input,select,textarea')) return; e.preventDefault(); ACT.selToggle(it); });
document.addEventListener('click', e => { const el = e.target.closest('[data-act]'); if (!el || !ACT[el.dataset.act]) return; if (el.tagName === 'BUTTON') e.preventDefault(); ACT[el.dataset.act](el, e); });
document.addEventListener('input', e => { const t = e.target; if (t.classList && t.classList.contains('stmemo')) { const r = S.ctx.rows.find(x => x.id === Number(t.dataset.id)); if (!r) return; stageOf(r).memo = t.value; const bar = document.querySelector('#applybar'); if (bar) bar.outerHTML = applyBar(); } });
document.addEventListener('change', e => {
  const t = e.target;
  if (t.classList.contains('stfix')) { const r = S.ctx.rows.find(x => x.id === Number(t.dataset.id)); if (r) { const st = stageOf(r); st.label = t.value; st.auto = false; } return; }
  if (t.classList.contains('settleck')) { const on = [...document.querySelectorAll('.settleck:checked')], el = document.querySelector('#settleSum'); if (el) el.textContent = on.length ? `${on.length}건 · ${won(on.reduce((a, c) => a + Number(c.dataset.amt), 0))}원 선택` : `선택 없음 — 누르면 ${document.querySelectorAll('.settleck').length}건 전체`; return; }
  if (t.id === 'cardfiles' && t.files.length) { const fs = [...t.files]; t.value = ''; handleCardFiles(fs); }
  if (t.id === 'bankfile' && t.files.length) { const f = t.files[0]; t.value = ''; handleBankFile(f); }
  if (t.id === 'seedfile' && t.files.length) importSeed(t.files[0]);
  if (t.classList.contains('billin')) { const v = t.value.trim() === '' ? null : toNum(t.value); run(async () => { const bm = t.dataset.month || S.month; const row = await S.store.setBill(bm, t.dataset.card, v, ''); S.data.card_bills = S.data.card_bills.filter(b => !(b.bill_month === bm && b.card === t.dataset.card)).concat(row); rebuild(); render(); }, '청구액을 저장했습니다.'); }
});
document.addEventListener('submit', e => {
  const f = e.target; if (!['planform', 'goalform', 'miscform'].includes(f.id)) return; e.preventDefault(); const v = Object.fromEntries(new FormData(f));
  if (f.id === 'planform') { const loans = structuredClone(doc('loans')); const l = loans.find(x => x.name === v.loan); l.plan = l.plan || {}; const amt = toNum(v.amount); if (amt) l.plan[v.month] = amt; else delete l.plan[v.month]; saveDoc('loans', loans); }
  if (f.id === 'goalform') { const g = structuredClone(doc('goals') || {}); Object.assign(g, { target: toNum(v.target), target_date: v.target_date, wedding_date: v.wedding_date, base_cumulative: toNum(v.base_cumulative) }); g.scenario = { ...(g.scenario || {}), months: Number(v.months) || 0, monthly_variable: toNum(v.monthly_variable), loan_payoff: toNum(v.loan_payoff), interest_saving: toNum(v.interest_saving) }; saveDoc('goals', g); }
  if (f.id === 'miscform') { const ms = structuredClone(master()); const list = s => [...new Set(s.split(',').map(x => x.trim()).filter(Boolean))]; ms.card_categories = list(v.card_categories); ms.bank_categories = list(v.bank_categories); ms.start_month = v.start_month; ms.opening_date = v.opening_date; ms.allowance_deduct_card = f.elements.deduct_card.checked; ms.flow = { ...(ms.flow || {}), fixed_day: Math.min(28, Math.max(1, Number(v.fixed_day) || 2)), card_day: Math.min(28, Math.max(1, Number(v.card_day) || 10)) }; saveDoc('master', ms); }
});
async function importSeed(file) {
  const box = document.querySelector('#seedResult');
  await run(async () => {
    const seed = JSON.parse(await file.text()); if (!seed.docs || !Array.isArray(seed.card_tx)) throw new Error('이관 파일 형식이 아닙니다.');
    const hasData = !!S.data.docs.master; if (hasData && !confirm('기초 데이터가 이미 있습니다.\n[확인] 기초 데이터는 그대로 두고, 없는 카드·통장 내역만 추가합니다.')) return;
    box.innerHTML = '<p class="muted">가져오는 중… 창을 닫지 마세요.</p>';
    if (!hasData) for (const [k, v] of Object.entries(seed.docs)) { await S.store.saveDoc(k, v); S.data.docs[k] = v; }
    const have = new Set(S.data.card_tx.map(cardKey)); const cards = seed.card_tx.filter(r => !have.has(cardKey(r)));
    const refs = new Set(S.data.bank_tx.map(b => b.source_ref).filter(Boolean)); const bank = (seed.bank_tx || []).filter(b => !b.source_ref || !refs.has(b.source_ref));
    if (cards.length) S.data.card_tx.push(...await S.store.insertCards(cards));
    if (bank.length) S.data.bank_tx.push(...await S.store.insertBank(bank));
    for (const b of seed.card_bills || []) { if (!S.data.card_bills.some(x => x.bill_month === b.bill_month && x.card === b.card)) S.data.card_bills.push(await S.store.setBill(b.bill_month, b.card, b.actual, b.note)); }
    await migrate(); rebuild(); render(); toast(`가져오기 완료: 카드 ${cards.length}건 · 통장 ${bank.length}건${hasData ? '' : ' · 기초 데이터'}`);
  });
}
boot();
