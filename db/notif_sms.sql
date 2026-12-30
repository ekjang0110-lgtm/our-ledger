-- 국민카드 문자, 현대카드 문자·앱 알림도 읽는다. ledger_notif_apply에서 필요한 줄만 바꾸고, 찾는 문구가 없으면 전체를 멈춘다.
do $p$
declare d text; n text;
begin
  d := pg_get_functiondef('public.ledger_notif_apply(bigint)'::regprocedure);
  n := replace(d, $a$  else res := 'skip:other';
  end if;$a$, $b$  elsif r.raw ~ 'KB국민카드\d{4}' then
    -- 문자: KB국민카드1234 승인 / 1,000 원(일시불) / 가게 / 고객명 홍*동님 / 승인시각 12/30 19:36 / 누적 …원
    flat := btrim(regexp_replace(case when body ~ 'KB국민카드\d{4}' then body else coalesce(parts[4], body) end, '\s+', ' ', 'g'));
    issuer := '국민'; sqm := substring(flat from 'KB국민카드\d{4}\s*([^0-9]*)');
    kind := case when sqm ~ '거절|불가|실패' then null when sqm ~ '취소' then '취소' when sqm ~ '승인' then '승인' end;
    m := regexp_match(flat, '([0-9,]+)\s*원\s*\(?(일시불|\d+개월)\)?\s*(.+)$');
    if kind is null or m is null or m[3] !~ '고객명' then res := 'skip:unparsed'; else
      amt := replace(m[1], ',', '')::int; if m[2] <> '일시불' then inst := regexp_replace(m[2], '\D', '', 'g')::int; end if;
      merch := btrim(split_part(m[3], '고객명', 1));
      m := regexp_match(flat, '시각\s*(\d{1,2})/(\d{1,2})\s+(\d{1,2}:\d{2})');
      if m is null then res := 'skip:nodate'; else mon := m[1]::int; dy := m[2]::int; tm := m[3]; end if;
    end if;
  elsif app = '현대카드' or r.raw ~ '(^|\n|\]|\|)\s*현대(카드)?\s[^\n|]{0,20}(승인|취소)' then
    -- 문자: 현대카드 ZERO 승인 / 홍*동 / 1,000원 일시불 / 07/19 00:50 / 가게 / 누적…원   해외: 현대 ZERO 해외승인 / 홍*동 / USD 1.00 / 12/17 13:44 / 가게
    flat := regexp_replace(body, '\s+', ' ', 'g'); if flat !~ '승인|취소' then flat := title || ' ' || flat; end if;
    flat := btrim(regexp_replace(flat, '\s*누적\s*[0-9,]+\s*원.*$', '')); issuer := '현대';
    m := regexp_match(flat, '([0-9,]+)\s*원\s*(일시불|\d+개월)?\s*(\d{1,2})/(\d{1,2})\s+(\d{1,2}:\d{2})\s+(.+)$');
    if m is not null then amt := replace(m[1], ',', '')::int; if coalesce(m[2], '일시불') <> '일시불' then inst := regexp_replace(m[2], '\D', '', 'g')::int; end if;
      sqm := split_part(flat, m[1], 1); mon := m[3]::int; dy := m[4]::int; tm := m[5]; merch := btrim(m[6]);
    else
      m := regexp_match(flat, '\m([A-Z]{3})\s*([0-9][0-9.,]*)\s+(\d{1,2})/(\d{1,2})\s+(\d{1,2}:\d{2})\s+(.+)$');
      if m is not null then amt := 0; usd := m[1] || ' ' || m[2]; sqm := split_part(flat, m[1], 1); mon := m[3]::int; dy := m[4]::int; tm := m[5]; merch := btrim(m[6]);
        v_memo := '임시입력 · 알림 기준(해외 ' || usd || ', 원화 금액 확인 필요), 명세서 오면 교체'; end if;
    end if;
    kind := case when m is null or sqm ~ '거절|불가|실패' then null when sqm ~ '취소' then '취소' when sqm ~ '승인' then '승인' end;
    if kind is null then res := 'skip:unparsed'; end if;
  else res := 'skip:other';
  end if;$b$);
  if n = d then raise exception '바꿀 곳 없음(카드 읽기)'; end if; d := n;
  -- 같은 취소가 앱 알림과 문자로 둘 다 오면 한 번만 처리한다
  n := replace(d, $a$    if hit is null then res := 'cancel:nomatch';$a$, $b$    if exists (select 1 from ledger_notif_raw q join ledger_card_tx t on q.applied = 'cancel:' || t.id where q.src = r.src and q.id <> r.id and q.received_at > r.received_at - interval '10 minutes'
         and t.card = cardname and t.raw_amount = amt and amt > 0 and split_part(q.raw, '|||', 2) <> split_part(r.raw, '|||', 2)) then hit := null; res := 'dupcancel';
    elsif hit is null then res := 'cancel:nomatch';$b$);
  if n = d then raise exception '바꿀 곳 없음(취소 중복)'; end if;
  execute n;
end $p$;
