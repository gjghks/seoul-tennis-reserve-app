-- 매칭 수락·거절·취소를 한 번에 처리한다.
-- 이전에는 거절할 때도 글 상태를 다시 계산해 작성자가 마감한 글이 열렸고, 두 화면에서 수락하면 정원을 넘었다.

-- 정원이 차서 자동으로 마감된 글만 자리가 나면 다시 연다. 작성자가 직접 마감한 글은 false로 남는다.
alter table public.match_posts add column if not exists auto_closed boolean not null default false;

-- 상태나 정원이 바뀔 때마다 확인한다. 행을 잠근 뒤 실행되므로 동시에 수락해도 어긋나지 않는다.
-- 오류: full(정원이 찬 글은 다시 열 수 없음), too_small(이미 수락한 인원보다 정원을 줄일 수 없음)
create or replace function public.match_posts_guard()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.max_participants < old.max_participants and new.accepted_count > new.max_participants then
    raise exception 'too_small';
  end if;
  if new.status is distinct from old.status then
    if new.status = 'open' and new.accepted_count >= new.max_participants then raise exception 'full'; end if;
    -- 자동 마감은 아래 함수가 auto_closed를 함께 바꾼다. 상태만 바뀌었으면 작성자가 고른 것이다.
    if new.auto_closed is not distinct from old.auto_closed then new.auto_closed := false; end if;
  end if;
  return new;
end;
$$;

drop trigger if exists match_posts_guard on public.match_posts;
create trigger match_posts_guard before update on public.match_posts
  for each row execute function public.match_posts_guard();

-- 수락 인원을 다시 센다. match_withdraw_application과 delete_user_account가 쓴다.
create or replace function public.update_match_accepted_count(post_uuid uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_post public.match_posts;
  v_count integer;
begin
  select * into v_post from public.match_posts where id = post_uuid for update;
  if not found then return; end if;

  select count(*)::integer into v_count
    from public.match_applications
   where post_id = post_uuid and status = 'accepted';

  update public.match_posts
     set accepted_count = v_count,
         status = case
           when v_post.status = 'open' and v_count >= v_post.max_participants then 'closed'
           when v_post.status = 'closed' and v_post.auto_closed and v_count < v_post.max_participants then 'open'
           else v_post.status
         end,
         auto_closed = case
           when v_post.status = 'open' then v_count >= v_post.max_participants
           when v_post.status = 'closed' and v_count < v_post.max_participants then false
           else v_post.auto_closed
         end,
         updated_at = now()
   where id = post_uuid;
end;
$$;

-- 작성자가 대기 중인 신청을 수락하거나 거절한다. 거절은 글을 바꾸지 않는다.
-- 오류: not_found, decided, full, not_open
create or replace function public.match_decide_application(p_post uuid, p_application uuid, p_status text)
returns uuid
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_post public.match_posts;
  v_app public.match_applications;
  v_count integer;
begin
  if p_status is null or p_status not in ('accepted', 'rejected') then raise exception 'bad_status'; end if;

  select * into v_post from public.match_posts
   where id = p_post and author_id = auth.uid() for update;
  if not found then raise exception 'not_found'; end if;

  select * into v_app from public.match_applications
   where id = p_application and post_id = p_post for update;
  if not found then raise exception 'not_found'; end if;
  if v_app.status <> 'pending' then raise exception 'decided'; end if;

  if p_status = 'accepted' then
    if v_post.status not in ('open', 'closed') then raise exception 'not_open'; end if;
    select count(*)::integer into v_count
      from public.match_applications
     where post_id = p_post and status = 'accepted';
    if v_count >= v_post.max_participants then raise exception 'full'; end if;
    v_count := v_count + 1;

    update public.match_posts
       set accepted_count = v_count,
           status = case when v_post.status = 'open' and v_count >= v_post.max_participants then 'closed' else v_post.status end,
           auto_closed = case when v_post.status = 'open' then v_count >= v_post.max_participants else v_post.auto_closed end,
           updated_at = now()
     where id = p_post;
  end if;

  update public.match_applications set status = p_status, updated_at = now() where id = p_application;
  return v_app.applicant_id;
end;
$$;

-- 신청자가 자기 신청을 취소한다. 신청자는 글을 고칠 권한이 없어 security definer로 두고 본인 신청만 지운다.
create or replace function public.match_withdraw_application(p_post uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_status text;
begin
  -- 수락과 동시에 실행돼도 순서대로 처리되도록 글부터 잠근다.
  perform 1 from public.match_posts where id = p_post for update;

  delete from public.match_applications
   where post_id = p_post and applicant_id = auth.uid()
  returning status into v_status;
  if not found then raise exception 'not_found'; end if;

  if v_status = 'accepted' then perform public.update_match_accepted_count(p_post); end if;
end;
$$;

revoke execute on function public.match_decide_application(uuid, uuid, text) from public, anon;
revoke execute on function public.match_withdraw_application(uuid) from public, anon;
grant execute on function public.match_decide_application(uuid, uuid, text) to authenticated;
grant execute on function public.match_withdraw_application(uuid) to authenticated;
