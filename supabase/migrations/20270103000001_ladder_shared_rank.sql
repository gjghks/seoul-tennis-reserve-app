-- 점수가 같으면 순위도 같게 한다. 전에는 회원 id로 앞뒤를 정해 같은 점수에 다른 메달이 붙었다.
-- 순위가 겹칠 수 있으므로 쪽을 나누는 순서는 점수와 회원 id로 정한다.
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
      rank() over (order by r.elo desc) as rank
    from rated r
    where r.matches_played >= 5
  ),
  page as (
    select * from ranked order by elo desc, user_id
    limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0)
  )
  select jsonb_build_object(
    'players', coalesce((select jsonb_agg(to_jsonb(page) order by page.elo desc, page.user_id) from page), '[]'::jsonb),
    'total', (select count(*) from ranked)
  );
$$;
