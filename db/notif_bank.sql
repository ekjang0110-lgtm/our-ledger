-- 토스 모임통장 알림 → 통장 탭 임시 건. 은행 파일(ledger_import_bank)이 오면 정식 내역으로 바뀐다.
create or replace function public.ledger_notif_bank(p_id bigint) returns text
language plpgsql security definer set search_path to 'public' as $f$
declare
  r ledger_notif_raw%rowtype; k ledger_notif_keys%rowtype; parts text[]; s text; m text[]; kind text; amt int; lhs text; rhs text;
  dep int := 0; wd int := 0; nm text; ts timestamp; ms jsonb; cat text := ''; fx boolean := false; hit bigint;
begin
  select * into r from ledger_notif_raw where id = p_id; if not found then return 'none'; end if;
  select * into k from ledger_notif_keys where label = r.src and household_id is not null limit 1; if not found then return 'skip:nokey'; end if;
  parts := regexp_split_to_array(replace(r.raw, E'\r', ''), '\s*\|\|\|\s*');
  s := btrim(regexp_replace(coalesce(parts[3], '') || ' | ' || coalesce(parts[1], ''), '\s+', ' ', 'g'));
  if s !~ '모임' or s ~ '^내일은' then return 'skip:toss'; end if;
  m := regexp_match(s, '([0-9][0-9,]*)원\s*(입금|출금|자동이체|송금|이체)\s*\|\s*(.+?)\s*(?:→|->)\s*(.+)$');
  if m is null then return 'skip:toss-unparsed'; end if;
  amt := replace(m[1], ',', '')::int; kind := m[2]; lhs := btrim(m[3]); rhs := btrim(m[4]);
  if amt <= 0 then return 'skip:toss-unparsed'; end if;
  -- 모임통장 쪽 알림만: 입금은 받는 쪽, 나머지는 보내는 쪽이 모임통장일 때 (같은 돈이 개인 통장에 찍힌 알림은 건너뜀)
  if kind = '입금' then if rhs !~ '모임' then return 'skip:toss-other'; end if; dep := amt; nm := lhs;
  else if lhs !~ '모임' then return 'skip:toss-other'; end if; wd := amt; nm := rhs; end if;
  -- 자동이체는 맨 뒤 괄호 안이 은행 내역의 이름과 같다
  if kind = '자동이체' then m := regexp_match(nm, '\s\(([^()]+)\)?$'); if m is not null then nm := btrim(m[1]); end if; end if;
  nm := left(nm, 80);
  ts := r.received_at at time zone 'Asia/Seoul';
  if coalesce(parts[5], '') ~ '^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$' and parts[5]::timestamp between ts - interval '4 days' and ts + interval '10 minutes' then ts := parts[5]::timestamp; end if;
  select value into ms from ledger_docs where household_id = k.household_id and key = 'master';
  if ts::date < coalesce(nullif(ms->>'opening_date', '')::date, '1900-01-01'::date) then return 'skip:before-opening'; end if;

  -- 두 사람 폰에서 온 같은 거래는 한 건만: 5분 안의 같은 금액(다른 폰), 또는 1분 안의 같은 금액·이름(같은 폰)
  select b.id into hit from ledger_bank_tx b
   where b.household_id = k.household_id and b.account = '모임통장' and b.deposit = dep and b.withdrawal = wd
     and b.source_ref ~ '^toss[|~]\d{4}-\d\d-\d\d \d\d:\d\d:\d\d'
     and abs(extract(epoch from substr(b.source_ref, 6, 19)::timestamp - ts)) <= 300
     and (not exists (select 1 from ledger_notif_raw q where q.src = r.src and q.applied in ('bank:' || b.id, 'dupbank:' || b.id))
          or (abs(extract(epoch from substr(b.source_ref, 6, 19)::timestamp - ts)) <= 60 and exists (select 1 from ledger_notif_raw q where q.src = r.src and q.applied in ('bank:' || b.id, 'dupbank:' || b.id) and split_part(q.raw, '|||', 1) = split_part(r.raw, '|||', 1))))
   order by abs(extract(epoch from substr(b.source_ref, 6, 19)::timestamp - ts)), b.id limit 1;
  -- 앱에서 이미 직접 적어 둔 같은 날·같은 금액
  if hit is null then
    select b.id into hit from ledger_bank_tx b
     where b.household_id = k.household_id and b.account = '모임통장' and b.tx_date = ts::date and b.deposit = dep and b.withdrawal = wd and b.source_ref is null
       and not exists (select 1 from ledger_notif_raw q where q.src = r.src and q.applied = 'dupbank:' || b.id) order by b.id limit 1;
  end if;
  if hit is not null then return 'dupbank:' || hit; end if;

  -- 분류: 은행 파일을 가져올 때와 같은 규칙
  if kind = '자동이체' then cat := '고정'; fx := true;
  elsif dep > 0 and exists (select 1 from jsonb_array_elements(coalesce(ms->'incomes', '[]'::jsonb)) i where (i->>'amount')::numeric = dep) then cat := '급여';
  else
    select b.category, b.fixed into cat, fx from ledger_bank_tx b
     where b.household_id = k.household_id and b.account = '모임통장' and b.memo = nm and b.category <> '' and b.source in ('toss', 'notif') and (b.deposit > 0) = (dep > 0)
     order by b.tx_date desc, b.id desc limit 1;
    cat := coalesce(cat, ''); fx := coalesce(fx, false);
  end if;
  insert into ledger_bank_tx(household_id, tx_date, account, memo, deposit, withdrawal, category, fixed, note, source, source_ref, created_by, updated_by)
  values (k.household_id, ts::date, '모임통장', nm, dep, wd, cat, fx, '임시입력 · 토스 알림 기준', 'notif',
          'toss~' || to_char(ts, 'YYYY-MM-DD HH24:MI:SS') || '|' || (dep - wd) || '|n' || p_id, k.user_id, k.user_id) returning id into hit;
  return 'bank:' || hit;
end $f$;
revoke all on function public.ledger_notif_bank(bigint) from public, anon, authenticated;

-- 기존 함수 두 개는 필요한 줄만 바꾼다. 찾는 문구가 없으면 전체를 멈춘다.
do $p$
declare d text; n text;
begin
  d := pg_get_functiondef('public.ledger_notif_apply(bigint)'::regprocedure);
  n := replace(d, $a$if app = '토스' then res := 'skip:toss';$a$, $b$if app = '토스' then res := ledger_notif_bank(p_id); update ledger_notif_raw set applied = res where id = p_id; return res;$b$);
  if n = d then raise exception 'ledger_notif_apply: 바꿀 곳 없음'; end if; execute n;

  d := pg_get_functiondef('public.ledger_import_bank_core(uuid,text,jsonb,date,text)'::regprocedure);
  n := replace(d, $a$set source_ref = r->>'source_ref', note = case when coalesce(note,'') = '' then r->>'note' else note end where id = v_id;$a$,
    $b$set source_ref = r->>'source_ref', source = case when source = 'notif' then 'toss' else source end,
        note = case when coalesce(note,'') = '' or (source = 'notif' and note = '임시입력 · 토스 알림 기준') then coalesce(r->>'note','') else note end where id = v_id;$b$);
  if n = d then raise exception 'ledger_import_bank_core: 바꿀 곳 없음'; end if; execute n;
end $p$;
