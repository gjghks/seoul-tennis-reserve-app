-- 상대 수준에서 NTRP로 읽는 표기를 늘린다. 20270102000002는 "4.5 NTRP", "NTRP(4.5)", "4.5 정도"를 읽지 못해 1200점으로 계산했다.
-- 1~7의 숫자를 다음 순서로 찾고, 범위는 앞의 숫자를 쓴다.
--   1. 'NTRP' 뒤의 숫자(사이에 콜론, 괄호, '약' 가능)   2. 'NTRP' 바로 앞의 숫자
--   3. 글 전체가 숫자나 범위   4. 단위(년, 부, 대 등)가 붙지 않고 '구력' 뒤가 아닌 소수
-- 찾지 못하면 이전과 같이 초급·중급 같은 말로 정하고, 알 수 없으면 1200. NTRP 1.0 = 800점, 1.0마다 200점.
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
    substring(p_level from '(?i)ntrp[\s:：(（\[약]*([1-7](?:\.[0-9]+)?)(?!\.?[0-9]|\s*(?:년|개월))'),
    substring(p_level from '(?i)(?<![0-9.])([1-7](?:\.[0-9]+)?)\s*(?:[~～〜–-]\s*[1-7](?:\.[0-9]+)?\s*)?[(（\[]?\s*ntrp'),
    substring(p_level from '^\s*([0-9]+(?:\.[0-9]+)?)\s*(?:[~～〜–-]\s*[1-7](?:\.[0-9]+)?\s*)?$'),
    -- 띄어 쓴 한 글자 단위는 낱말의 첫 글자("4.5 대회")일 수 있어 뒤에 한글이 없을 때만 단위로 본다.
    substring(p_level from '(?<![0-9.]|구력[\s:]*)([1-7]\.[0-9]+)(?!\.?[0-9]|\s*(?:[~～〜–-]\s*[0-9.]+\s*)?(?:년|개월|시간|%)|(?:\s*[~～〜–-]\s*[0-9.]+)?(?:부(?!터)|대|세|살|회|번|점|위|승|패)|(?:\s*[~～〜–-]\s*[0-9.]+)?\s+(?:부|대|세|살|회|번|점|위|승|패)(?![가-힣]))')
  )::numeric as n) parsed;
$$;

-- 이미 저장된 경기의 점수를 새 규칙으로 다시 계산한다. 지금 참여를 쉬는 회원의 점수도 함께 맞춘다.
select public.ladder_recompute(user_id)
  from (select distinct user_id from public.game_records where ladder_rated order by user_id) rated;

commit;
