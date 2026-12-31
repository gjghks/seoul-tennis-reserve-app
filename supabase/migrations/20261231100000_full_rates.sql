-- Rounds open and full (예약마감) per KST day and time slot, only from snapshots that recorded full_courts.
-- Rate = full / (open + full). Rounds that ended or have not started are left out.
create or replace function public.get_full_rates(p_since timestamp with time zone, p_district text default null)
returns table (day date, time_slot text, open_courts bigint, full_courts bigint)
language sql stable
set search_path = ''
as $$
  select (s.snapshot_at at time zone 'Asia/Seoul')::date, s.time_slot, sum(s.available_courts)::bigint, sum(s.full_courts)::bigint
  from public.reservation_snapshots s
  where s.snapshot_at >= p_since
    and s.full_courts is not null
    and s.time_slot is not null
    and (p_district is null or s.district = p_district)
  group by 1, 2
  order by 1, 2;
$$;

grant execute on function public.get_full_rates(timestamp with time zone, text) to anon, authenticated;
