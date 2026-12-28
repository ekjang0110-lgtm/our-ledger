-- 카드 알림 키 발급: 로그인한 구성원 본인 것만. 원문은 한 번만 돌려주고 해시만 저장한다.
create or replace function public.ledger_notif_key_issue() returns text
language plpgsql security definer set search_path to '' as $$
declare u uuid := (select auth.uid()); m public.ledger_members; k text;
begin
  if u is null then raise exception '로그인이 필요합니다.' using errcode = '28000'; end if;
  select * into m from public.ledger_members where user_id = u;
  if m.user_id is null then raise exception '가계부에 연결된 계정이 아닙니다.' using errcode = '42501'; end if;
  if (select count(*) from public.ledger_notif_keys where user_id = u and created_at > now() - interval '1 day') >= 20 then raise exception '오늘 연결 횟수를 넘었습니다.'; end if;
  k := 'nk_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.ledger_notif_keys(token_hash, label, active, household_id, person, user_id)
  values (encode(sha256(convert_to(k, 'UTF8')), 'hex'), m.display_name, true, m.household_id, m.display_name, u);
  return k;
end $$;
revoke all on function public.ledger_notif_key_issue() from public, anon;
grant execute on function public.ledger_notif_key_issue() to authenticated;
-- 알림 표는 서버 함수로만 다룬다
revoke all on public.ledger_notif_keys, public.ledger_notif_raw from anon, authenticated;
