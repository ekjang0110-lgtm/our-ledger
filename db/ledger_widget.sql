-- 홈 화면 위젯용 읽기 전용 조회. 안드로이드 앱이 알림 키(x-notif-key)로 부른다. 표를 고치지 않는다.
-- 앱이 로그인해서 받은 키만 통한다: ledger_notif_key_issue가 생긴 2026-12-28 이전에 손으로 만든 키(MacroDroid용)는 보내기만 되고 읽지 못한다.
-- 돌려주는 값은 계산 재료이고, 계산은 앱의 Fin.java가 한다(js/calc.js의 monthSummary().result, cashPlan과 같은 규칙).
-- 앱 3.3(재무상태표·다음 달 말 예상)용 항목은 뒤에 덧붙였다. 앱 3.2는 앞의 항목만 읽으므로 이름과 순서를 바꾸지 않는다.
create or replace function public.ledger_widget() returns json
language plpgsql stable security definer set search_path to '' as $$
declare
  k text := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::json ->> 'x-notif-key';
  h uuid; d date := date_trunc('month', now() at time zone 'Asia/Seoul')::date; v jsonb; r json; o date;
begin
  if k is null or length(k) < 20 then raise exception 'unauthorized' using errcode = '28000'; end if;
  select n.household_id into h from public.ledger_notif_keys n
    join public.ledger_members m on m.household_id = n.household_id and m.user_id = n.user_id
   where n.token_hash = encode(sha256(convert_to(k, 'UTF8')), 'hex') and n.active
     and n.created_at >= timestamptz '2026-12-28 00:00+09';
  if h is null then raise exception 'unauthorized' using errcode = '28000'; end if;
  select value into v from public.ledger_docs where household_id = h and key = 'master';
  o := coalesce(nullif(v->>'opening_date', '')::date, '1900-01-01'::date);
  select json_build_object('m', to_char(d, 'YYYY-MM'),
    'cards', v->'cards', 'aif', v->'auto_inst_from', 'start', v->'start_month', 'adc', v->'allowance_deduct_card', 'budgets', v->'budgets',
    'fc', v->'fixed_cash', 'inc', v->'incomes',
    'inst', (select value from public.ledger_docs where household_id = h and key = 'installments'),
    'rows', (select coalesce(json_agg(json_build_array(t.used_date, t.card, t.person, to_char(t.pay_due, 'YYYY-MM'), t.inst_months, t.amount, t.category, t.adjustment, t.settle, t.onnuri, t.onnuri_shared, t.spread_months, left(coalesce(nullif(t.label, ''), t.merchant), 40), t.label, t.prepaid, t.approval_no)), '[]'::json)
       from public.ledger_card_tx t where t.household_id = h and (t.used_date >= d - interval '2 months' or t.pay_due >= d or t.inst_months > 1 or t.spread_months > 1 or t.category in ('용돈', '용돈가불'))),
    'bank', (select coalesce(json_agg(json_build_object('c', b.category, 'n', b.withdrawal - b.deposit, 'd', b.tx_date, 't', left(b.memo, 40))), '[]'::json)
       from public.ledger_bank_tx b where b.household_id = h and b.tx_date >= d and b.tx_date < d + interval '1 month'),
    'today', (now() at time zone 'Asia/Seoul')::date, 'flow', v->'flow', 'sync', v->'bank_sync'->'모임통장', 'paid', v->'inst_paid_off', 'fxc', v->'fixed_card', 'assets', v->'assets',
    'loans', (select value from public.ledger_docs where household_id = h and key = 'loans'),
    'bills', (select coalesce(json_agg(json_build_array(x.bill_month, x.card, x.actual)), '[]'::json) from public.ledger_card_bills x where x.household_id = h and x.bill_month >= to_char(d, 'YYYY-MM') and x.actual is not null),
    'wait', (select coalesce(json_agg(json_build_array(t.used_date, left(coalesce(nullif(t.label, ''), t.merchant), 40), t.settle) order by t.used_date), '[]'::json) from public.ledger_card_tx t where t.household_id = h and t.settle > 0 and not coalesce(t.settle_done, false)),
    -- 장부 관리 통장의 이번 달 말까지 잔액. source = 'check'는 고정지출 완료 표시라 돈의 움직임이 아니다
    'bal', (select coalesce(json_object_agg(a->>'name', coalesce((a->>'opening')::numeric, 0) + coalesce((select sum(b.deposit - b.withdrawal) from public.ledger_bank_tx b
         where b.household_id = h and b.account = a->>'name' and b.source is distinct from 'check' and b.tx_date >= o and b.tx_date < d + interval '1 month'), 0)), '{}'::json)
       from jsonb_array_elements(coalesce(v->'accounts', '[]'::jsonb)) a where (a->>'tracked')::boolean),
    'main', (select coalesce(json_agg(json_build_array(b.tx_date, b.deposit, b.withdrawal, b.category, left(b.memo, 40), b.source)), '[]'::json)
       from public.ledger_bank_tx b where b.household_id = h and b.account = '모임통장' and b.source is distinct from 'check' and b.tx_date >= d - interval '1 month' and b.tx_date < d + interval '1 month')) into r;
  return r;
end $$;
revoke all on function public.ledger_widget() from public;
grant execute on function public.ledger_widget() to anon, authenticated;
