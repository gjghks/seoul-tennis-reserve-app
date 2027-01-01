-- 1) 닉네임을 바꾸면 이미 쓴 글과 신청의 이름도 함께 바꾼다.
-- 2) 작성 시각과 수락 인원처럼 시스템이 정하는 칸은 회원이 Data API로 직접 쓸 수 없게 한다.
begin;

-- 글을 쓰는 순간에 닉네임이 바뀌어도 옛 이름이 남지 않도록 회원 행을 잠그고 읽는다.
create or replace function public.set_member_name()
returns trigger
language plpgsql
security definer -- 회원은 남의 users 행을 읽을 수 없다.
set search_path = ''
as $$
declare
  v_id_column constant text := tg_argv[0];
  v_name_column constant text := tg_argv[1];
  v_member uuid := (to_jsonb(new) ->> v_id_column)::uuid;
  v_nickname text;
begin
  if tg_op = 'UPDATE' and v_member is distinct from (to_jsonb(old) ->> v_id_column)::uuid then
    raise exception 'member_cannot_change' using errcode = '42501';
  end if;
  select u.nickname into v_nickname from public.users u where u.id = v_member for share;
  return jsonb_populate_record(new, jsonb_build_object(v_name_column, v_nickname));
end;
$$;

-- 비우면 예전 글에 남은 이름을 다른 회원이 가져갈 수 있다.
create or replace function public.users_require_nickname()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'nickname_required' using errcode = '23502';
end;
$$;

create or replace function public.users_sync_member_name()
returns trigger
language plpgsql
security definer -- 남의 글에 한 신청은 신청자가 고칠 수 없다.
set search_path = ''
as $$
begin
  update public.match_posts set author_name = new.nickname where author_id = new.id;
  update public.match_applications set applicant_name = new.nickname where applicant_id = new.id;
  update public.court_transfers set seller_name = new.nickname where seller_id = new.id;
  update public.transfer_interests set buyer_name = new.nickname where buyer_id = new.id;
  return null;
end;
$$;

revoke execute on function public.users_require_nickname() from public, anon, authenticated;
revoke execute on function public.users_sync_member_name() from public, anon, authenticated;

drop trigger if exists users_require_nickname on public.users;
create trigger users_require_nickname before update of nickname on public.users
  for each row when (old.nickname is not null and new.nickname is null)
  execute function public.users_require_nickname();

drop trigger if exists users_sync_member_name on public.users;
create trigger users_sync_member_name after update of nickname on public.users
  for each row when (new.nickname is distinct from old.nickname)
  execute function public.users_sync_member_name();

-- 수락과 거절은 이 두 함수로만 한다. 함수 안에서 auth.uid()가 글의 주인인지 확인한다.
alter function public.match_decide_application(uuid, uuid, text) security definer;
alter function public.transfer_decide_interest(uuid, uuid, text) security definer;

-- 앱의 API가 쓰는 칸만 남긴다. API가 새 칸을 쓰면 여기처럼 grant를 추가한다(supabase/tests/columns.test.ts).
revoke insert, update on public.match_posts, public.match_applications, public.court_transfers,
  public.transfer_interests, public.reviews from public, anon, authenticated;

grant insert (author_id, author_name, play_date, play_time_start, play_time_end, location_type, court_id, court_name,
    district, match_type, ntrp_min, ntrp_max, skill_level, max_participants, cost_per_person, title, description),
  update (play_date, play_time_start, play_time_end, location_type, court_id, court_name,
    district, match_type, ntrp_min, ntrp_max, skill_level, max_participants, cost_per_person, title, description,
    status, updated_at)
  on public.match_posts to authenticated;

grant insert (post_id, applicant_id, applicant_name, message) on public.match_applications to authenticated;

grant insert (seller_id, seller_name, court_id, court_name, district, play_date, play_time_start, play_time_end,
    original_price, asking_price, is_free, title, description),
  update (court_name, district, play_date, play_time_start, play_time_end,
    original_price, asking_price, is_free, title, description, status, updated_at)
  on public.court_transfers to authenticated;

grant insert (transfer_id, buyer_id, buyer_name, message) on public.transfer_interests to authenticated;

grant insert (user_id, court_id, court_name, district, place_name, rating, content, images),
  update (rating, content, images, updated_at)
  on public.reviews to authenticated;

commit;
