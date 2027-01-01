-- 수락된 참가자가 빠지면 작성자에게 알릴 수 있도록, 철회 함수가 알릴 작성자를 돌려준다.
-- 대기·거절된 신청이거나 이미 시작했거나 끝난 경기면 null. 나머지 동작은 이전과 같다.
-- 반환 형식은 create or replace로 바꿀 수 없어 지우고 다시 만든다. 권한도 다시 준다.
begin;

drop function public.match_withdraw_application(uuid);

create function public.match_withdraw_application(p_post uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_post public.match_posts;
  v_status text;
begin
  -- 수락과 동시에 실행돼도 순서대로 처리되도록 글부터 잠근다.
  select * into v_post from public.match_posts where id = p_post for update;

  delete from public.match_applications
   where post_id = p_post and applicant_id = auth.uid()
  returning status into v_status;
  if not found then raise exception 'not_found'; end if;

  if v_status <> 'accepted' then return null; end if;
  perform public.update_match_accepted_count(p_post);

  -- 시작 시각은 글자 칸이라, 형식이 달라도 철회가 실패하지 않도록 시각으로 바꾸지 않고 글자로 비교한다.
  if v_post.status in ('open', 'closed')
     and to_char(v_post.play_date, 'YYYY-MM-DD') || ' ' || left(v_post.play_time_start, 5)
         > to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI') then
    return v_post.author_id;
  end if;
  return null;
end;
$$;

revoke execute on function public.match_withdraw_application(uuid) from public, anon;
grant execute on function public.match_withdraw_application(uuid) to authenticated;

commit;
