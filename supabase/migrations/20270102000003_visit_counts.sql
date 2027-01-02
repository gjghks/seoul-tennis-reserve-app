-- 방문자 합계를 DB에서 더한다. API로 행을 받아 더하면 1,000일이 넘는 날부터 일부가 빠진다.
create function public.get_visit_counts()
returns json
language sql
stable
set search_path = public, pg_temp
as $$
  select json_build_object(
    'today', coalesce(sum(visit_count) filter (where visit_date = (now() at time zone 'Asia/Seoul')::date), 0),
    'total', coalesce(sum(visit_count), 0)
  )
  from public.site_visits;
$$;

grant execute on function public.get_visit_counts() to anon, authenticated;
