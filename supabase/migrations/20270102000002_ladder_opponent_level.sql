-- 상대 수준의 숫자를 NTRP로 읽는 경우를 좁힌다. 이전에는 "구력 10년 중급"의 1도 NTRP 1로 읽었다.
-- 숫자는 'NTRP' 바로 뒤에 있거나 글 전체가 1.0~7.0의 숫자(또는 범위)일 때만 읽는다. 범위는 앞의 숫자를 쓴다.
-- 그 밖에는 초급·중급 같은 말로 정하고, 알 수 없으면 1200. NTRP 1.0 = 800점, 1.0마다 200점.
begin;
set local lock_timeout = '5s';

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
  from (select coalesce(
    substring(p_level from '(?i)ntrp\s*:?\s*([0-9]+(?:\.[0-9]+)?)'),
    substring(p_level from '^\s*([0-9]+(?:\.[0-9]+)?)\s*(?:[~～〜–-]\s*[1-7](?:\.[0-9]+)?\s*)?$')
  )::numeric as n) parsed;
$$;

-- 이미 저장된 경기의 점수를 새 규칙으로 다시 계산한다. 지금 참여를 쉬는 회원의 점수도 함께 맞춘다.
select public.ladder_recompute(user_id)
  from (select distinct user_id from public.game_records where ladder_rated order by user_id) rated;

commit;
