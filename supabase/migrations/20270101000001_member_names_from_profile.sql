-- 글과 신청에 보이는 이름은 항상 본인의 닉네임이다.
-- 이전에는 API를 거치지 않고 Data API로 직접 쓰면 남의 닉네임이나 아무 이름이나 넣을 수 있었고,
-- 글쓴이가 받은 신청의 신청자를 다른 회원으로 바꿀 수도 있었다. 닉네임은 users에서 고유하다.
-- 닉네임이 없으면 이름이 null이 되어 not null 제약으로 거절된다(API는 먼저 409를 준다).

create or replace function public.set_member_name()
returns trigger
language plpgsql
security definer -- 신청을 고치는 글쓴이는 신청자의 users 행을 읽을 수 없다.
set search_path = ''
as $$
declare
  v_id_column constant text := tg_argv[0];
  v_name_column constant text := tg_argv[1];
  v_member uuid := (to_jsonb(new) ->> v_id_column)::uuid;
begin
  if tg_op = 'UPDATE' and v_member is distinct from (to_jsonb(old) ->> v_id_column)::uuid then
    raise exception 'member_cannot_change' using errcode = '42501';
  end if;
  return jsonb_populate_record(new, jsonb_build_object(
    v_name_column, (select u.nickname from public.users u where u.id = v_member)));
end;
$$;

revoke execute on function public.set_member_name() from public, anon, authenticated;

drop trigger if exists match_posts_member_name on public.match_posts;
create trigger match_posts_member_name before insert or update of author_id, author_name on public.match_posts
  for each row execute function public.set_member_name('author_id', 'author_name');

drop trigger if exists match_applications_member_name on public.match_applications;
create trigger match_applications_member_name before insert or update of applicant_id, applicant_name on public.match_applications
  for each row execute function public.set_member_name('applicant_id', 'applicant_name');

drop trigger if exists court_transfers_member_name on public.court_transfers;
create trigger court_transfers_member_name before insert or update of seller_id, seller_name on public.court_transfers
  for each row execute function public.set_member_name('seller_id', 'seller_name');

drop trigger if exists transfer_interests_member_name on public.transfer_interests;
create trigger transfer_interests_member_name before insert or update of buyer_id, buyer_name on public.transfer_interests
  for each row execute function public.set_member_name('buyer_id', 'buyer_name');

-- 닉네임이 필수가 되기 전에 소셜 계정 이름으로 저장된 글을 닉네임으로 맞춘다.
update public.court_transfers t set seller_name = u.nickname
  from public.users u where u.id = t.seller_id and u.nickname is not null and t.seller_name is distinct from u.nickname;
