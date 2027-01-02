-- 1) 글쓰기 요청을 다시 보내도 글이 두 번 저장되지 않도록, 앱이 정한 번호(request_id)를 매칭·양도 글의 id로 쓸 수 있게 한다.
--    경기 기록과 대회는 이미 id를 쓸 수 있다. 남의 글과 같은 id는 기본 키가 막고, id를 나중에 바꾸는 것은 계속 막혀 있다.
--    적용 순서: 이 파일이 먼저, 앱 배포가 다음이다. 이 권한이 없으면 새 앱에서 매칭·양도 글을 쓸 수 없다. 이전 앱은 이 파일을 적용한 뒤에도 그대로 동작한다.
-- 2) 탈퇴하는 순간에 수락된 신청이 있으면 글이 아무도 없이 마감된 채 남던 문제를 고친다.
--    delete_user_account는 2단계만 20261001000001과 다르다.
begin;
set local lock_timeout = '5s';

grant insert (id) on public.match_posts to authenticated;
grant insert (id) on public.court_transfers to authenticated;

create or replace function public.delete_user_account(target_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_counts jsonb := '{}'::jsonb;
  v_n integer;
  v_post_ids uuid[];
  v_post_id uuid;
begin
  if target_user_id is null then
    raise exception 'target_user_id is required' using errcode = '22004';
  end if;

  -- Defense in depth on top of the EXECUTE grants below: never allow an
  -- end-user JWT (anon/authenticated) to run this, even if a grant is added
  -- by mistake later. service_role and direct DB sessions (no JWT) pass.
  if coalesce(auth.role(), '') in ('anon', 'authenticated') then
    raise exception 'permission denied for delete_user_account' using errcode = '42501';
  end if;

  -- 1) Own matching posts (other users' applications on them CASCADE)
  delete from public.match_posts where author_id = target_user_id;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('match_posts', v_n);

  -- 2) Own applications on other users' posts. Take the accepted ones from the deleted rows:
  --    the author may accept one while this function runs. Their posts are recounted afterwards.
  with deleted as (
    delete from public.match_applications
     where applicant_id = target_user_id
    returning post_id, status
  )
  select count(*), coalesce(array_agg(distinct post_id) filter (where status = 'accepted'), '{}'::uuid[])
    into v_n, v_post_ids
    from deleted;
  v_counts := v_counts || jsonb_build_object('match_applications', v_n);

  foreach v_post_id in array v_post_ids loop
    perform public.update_match_accepted_count(v_post_id);
  end loop;

  -- 3) Own transfer listings (other users' interests on them CASCADE)
  delete from public.court_transfers where seller_id = target_user_id;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('court_transfers', v_n);

  -- 4) Own interests on other users' listings
  delete from public.transfer_interests where buyer_id = target_user_id;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('transfer_interests', v_n);

  -- 5) Buyer reference on other users' listings: detach, keep the listing.
  --    A listing 'reserved' for this buyer goes back to 'available' so the
  --    seller is not stuck; 'completed' (and other states) stay as they are.
  update public.court_transfers
     set buyer_id = null,
         buyer_name = null,
         status = case when status = 'reserved' then 'available' else status end
   where buyer_id = target_user_id;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('court_transfers_buyer_detached', v_n);

  -- 6) Own tournaments (participants + matches CASCADE)
  delete from public.tournaments where creator_id = target_user_id;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('tournaments', v_n);

  -- 7) Participation in other users' tournaments: unlink the account only.
  --    Deleting the row would null out participant/winner refs in the
  --    organizer's bracket (tournament_matches FKs are SET NULL).
  update public.tournament_participants
     set user_id = null
   where user_id = target_user_id;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('tournament_participants_detached', v_n);

  -- 8) Own records / ladder data (elo_history before game_records)
  delete from public.elo_history where user_id = target_user_id;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('elo_history', v_n);

  delete from public.game_records where user_id = target_user_id;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('game_records', v_n);

  delete from public.reviews where user_id = target_user_id;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('reviews', v_n);

  delete from public.player_profiles where user_id = target_user_id;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('player_profiles', v_n);

  -- 9) Notifications
  delete from public.push_subscriptions where user_id = target_user_id;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('push_subscriptions', v_n);

  delete from public.alert_settings where user_id = target_user_id;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('alert_settings', v_n);

  -- 10) Legacy tables (exist in prod only, not in migrations; 0 rows today).
  --     notification_logs.alert_id -> alerts is NO ACTION, so logs go first.
  if to_regclass('public.alerts') is not null then
    if to_regclass('public.notification_logs') is not null then
      execute 'delete from public.notification_logs
                where alert_id in (select id from public.alerts where user_id = $1)'
        using target_user_id;
      get diagnostics v_n = row_count;
      v_counts := v_counts || jsonb_build_object('notification_logs', v_n);
    end if;

    execute 'delete from public.alerts where user_id = $1' using target_user_id;
    get diagnostics v_n = row_count;
    v_counts := v_counts || jsonb_build_object('alerts', v_n);
  end if;

  -- 11) Favorites (FK -> public.users)
  delete from public.favorites where user_id = target_user_id;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('favorites', v_n);

  -- 12) Public profile row, last (every other public FK is gone now)
  delete from public.users where id = target_user_id;
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('users', v_n);

  return v_counts;
end;
$$;

-- 권한은 이전과 같다: service_role만 부를 수 있다.
revoke execute on function public.delete_user_account(uuid) from public, anon, authenticated;
grant execute on function public.delete_user_account(uuid) to service_role;

commit;
