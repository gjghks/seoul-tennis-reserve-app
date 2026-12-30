-- Ladder opt-in used to expose the whole player_profiles row (age group, hand, career) and every
-- rated match (win/loss, opponent rating) to anyone, and the leaderboard returned the social login
-- name and photo. Only the leaderboard is public now, and it shows the nickname.
begin;

drop policy if exists "Anyone can view ladder profiles" on public.player_profiles;

drop policy if exists "View own or opted-in elo history" on public.elo_history;
drop policy if exists "Users can view their own elo history" on public.elo_history;
create policy "Users can view their own elo history"
  on public.elo_history for select
  using ((select auth.uid()) = user_id);

create or replace function public.get_leaderboard(
  p_match_type text default 'singles',
  p_district text default null,
  p_limit integer default 50,
  p_offset integer default 0
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with rated as (
    select
      pp.user_id,
      nullif(u.nickname, '') as nickname,
      case when p_match_type = 'doubles' then pp.doubles_elo else pp.singles_elo end as elo,
      case when p_match_type = 'doubles' then pp.doubles_matches else pp.singles_matches end as matches_played,
      case when p_match_type = 'doubles' then pp.doubles_peak_elo else pp.singles_peak_elo end as peak_elo
    from public.player_profiles pp
    join public.users u on u.id = pp.user_id
    where pp.ladder_opt_in
      and (p_district is null or pp.primary_district = p_district)
  ),
  ranked as (
    select r.*, r.matches_played < 15 as is_provisional,
      row_number() over (order by r.elo desc, r.user_id) as rank
    from rated r
    where r.matches_played >= 5
  ),
  page as (
    select * from ranked order by rank
    limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0)
  )
  select jsonb_build_object(
    'players', coalesce((select jsonb_agg(to_jsonb(page) order by page.rank) from page), '[]'::jsonb),
    'total', (select count(*) from ranked)
  );
$$;

commit;
