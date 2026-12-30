-- 래더 점수를 저장된 경기 기록으로만 계산한다.
-- 이전에는 기록을 저장할 때 calculate_elo로 점수를 더하기만 해서, 기록을 고치거나 지워도 점수가 남았고
-- 상대 점수를 마음대로 넣어 직접 호출할 수도 있었다.
-- 배포 전 코드가 calculate_elo를 불러도 오류만 기록하고 경기 저장은 정상 처리된다(점수는 아래 트리거가 계산).

-- 래더 참여 중에 저장한 기록만 점수에 반영한다. 값은 트리거가 정하며 사용자가 바꿀 수 없다.
alter table public.game_records add column if not exists ladder_rated boolean not null default false;

create or replace function public.game_records_set_ladder_rated()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'UPDATE' then
    new.ladder_rated := old.ladder_rated;
    new.id := old.id;  -- 아래 재계산이 id로 바뀐 기록을 찾는다.
  else
    new.ladder_rated := exists (
      select 1 from public.player_profiles where user_id = new.user_id and ladder_opt_in
    );
  end if;
  return new;
end;
$$;

-- 상대 실력을 적은 글(예: "NTRP 3.5", "중급")을 점수로 바꾼다. 알 수 없으면 1200.
-- NTRP 1.0 = 800점, 1.0마다 200점.
create or replace function public.ladder_opponent_elo(p_level text)
returns integer
language sql
immutable
set search_path = public, pg_temp
as $$
  select case
    when n between 1 and 7 then round(800 + (n - 1) * 200)::integer
    when p_level ~ '중상' then 1400
    when p_level ~* '(입문|초보|초급|beginner)' then 1000
    when p_level ~* '(중급|intermediate)' then 1200
    when p_level ~* '(상급|고급|선수|advanced|expert|pro)' then 1600
    else 1200
  end
  from (select substring(p_level from '([0-9](?:\.[0-9])?)')::numeric as n) parsed;
$$;

-- 한 사람의 점수와 이력을 경기 날짜 순서로 처음부터 다시 계산한다.
create or replace function public.ladder_recompute(p_user uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r record;
  i integer;                                  -- 1 단식, 2 복식
  v_elo integer[] := array[1200, 1200];
  v_peak integer[] := array[1200, 1200];
  v_matches integer[] := array[0, 0];
  v_last timestamptz;
  v_opponent integer;
  v_k double precision;
  v_expected double precision;
  v_actual double precision;
  v_new integer;
begin
  -- 같은 사람의 기록이 동시에 바뀌어도 차례로 계산한다.
  perform 1 from public.player_profiles where user_id = p_user for update;
  if not found then return; end if;

  delete from public.elo_history where user_id = p_user;

  for r in
    select id, played_at, match_type, result, opponent_level
      from public.game_records
     where user_id = p_user and ladder_rated and result <> 'retired'
     order by played_at, created_at, id
  loop
    i := case when r.match_type = 'singles' then 1 else 2 end;
    v_opponent := public.ladder_opponent_elo(r.opponent_level);
    v_k := case
      when v_matches[i] < 20 then 40
      when v_elo[i] < 1400 then 32
      when v_elo[i] < 1600 then 24
      else 16
    end;
    if i = 2 then v_k := v_k * 0.75; end if;
    v_expected := 1.0 / (1.0 + power(10.0, (v_opponent - v_elo[i])::double precision / 400.0));
    v_actual := case r.result when 'win' then 1.0 when 'loss' then 0.0 else 0.5 end;
    v_new := greatest(800, v_elo[i] + round(v_k * (v_actual - v_expected))::integer);

    -- 이력의 시각은 경기 시각이다. 다시 계산해도 그래프 순서가 유지된다.
    insert into public.elo_history (user_id, game_record_id, match_type, elo_before, elo_after, elo_change, opponent_elo, result, created_at)
    values (p_user, r.id, case i when 1 then 'singles' else 'doubles' end, v_elo[i], v_new, v_new - v_elo[i], v_opponent, r.result, r.played_at);

    v_elo[i] := v_new;
    v_peak[i] := greatest(v_peak[i], v_new);
    v_matches[i] := v_matches[i] + 1;
    v_last := r.played_at;
  end loop;

  update public.player_profiles
     set singles_elo = v_elo[1], doubles_elo = v_elo[2],
         singles_peak_elo = v_peak[1], doubles_peak_elo = v_peak[2],
         singles_matches = v_matches[1], doubles_matches = v_matches[2],
         last_match_at = v_last
   where user_id = p_user;
end;
$$;

-- 문장마다 한 번만 실행한다. 여러 기록을 한꺼번에 넣거나 지워도 사람마다 한 번만 계산한다.
create or replace function public.game_records_recompute_ladder()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid;
begin
  if tg_op = 'INSERT' then
    for v_user in select distinct user_id from new_rows where ladder_rated order by 1 loop
      perform public.ladder_recompute(v_user);
    end loop;
  elsif tg_op = 'DELETE' then
    for v_user in select distinct user_id from old_rows where ladder_rated order by 1 loop
      perform public.ladder_recompute(v_user);
    end loop;
  else
    for v_user in
      select distinct n.user_id
        from new_rows n join old_rows o on o.id = n.id
       where n.ladder_rated
         and (n.result, n.match_type, n.opponent_level, n.played_at)
             is distinct from (o.result, o.match_type, o.opponent_level, o.played_at)
       order by 1
    loop
      perform public.ladder_recompute(v_user);
    end loop;
  end if;
  return null;
end;
$$;

-- 삭제는 기록보다 프로필을 먼저 잠근다. 재계산과 잠그는 순서가 다르면 동시에 지울 때 서로 기다리다 실패한다.
create or replace function public.game_records_lock_ladder()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform 1 from public.player_profiles where user_id = auth.uid() for update;
  return null;
end;
$$;

drop trigger if exists game_records_ladder_lock on public.game_records;
create trigger game_records_ladder_lock before delete on public.game_records
  for each statement execute function public.game_records_lock_ladder();

drop trigger if exists game_records_ladder_rated on public.game_records;
create trigger game_records_ladder_rated before insert or update on public.game_records
  for each row execute function public.game_records_set_ladder_rated();

drop trigger if exists game_records_ladder_insert on public.game_records;
create trigger game_records_ladder_insert after insert on public.game_records
  referencing new table as new_rows
  for each statement execute function public.game_records_recompute_ladder();

drop trigger if exists game_records_ladder_update on public.game_records;
create trigger game_records_ladder_update after update on public.game_records
  referencing old table as old_rows new table as new_rows
  for each statement execute function public.game_records_recompute_ladder();

drop trigger if exists game_records_ladder_delete on public.game_records;
create trigger game_records_ladder_delete after delete on public.game_records
  referencing old table as old_rows
  for each statement execute function public.game_records_recompute_ladder();

drop function if exists public.calculate_elo(uuid, integer, text, text, uuid);

revoke execute on function public.game_records_set_ladder_rated() from public, anon, authenticated;
revoke execute on function public.game_records_lock_ladder() from public, anon, authenticated;
revoke execute on function public.ladder_opponent_elo(text) from public, anon, authenticated;
revoke execute on function public.ladder_recompute(uuid) from public, anon, authenticated;
revoke execute on function public.game_records_recompute_ladder() from public, anon, authenticated;

-- 프로필을 처음 만들 때 점수 칸을 직접 채울 수 없게 한다(UPDATE는 20260621000001에서 이미 막음).
-- user_id는 supabase-js upsert에 필요하다.
revoke insert, update on public.player_profiles from anon;
revoke insert on public.player_profiles from authenticated;
grant insert (
  user_id, career_years, ntrp_rating, skill_level, preferred_hand, age_group,
  ladder_opt_in, primary_district, updated_at
) on public.player_profiles to authenticated;

-- 이력은 위 함수만 쓴다.
revoke insert, update, delete, truncate on public.elo_history from anon, authenticated;
