-- Seoul issues a new SVCID for every booking round, so alerts and reviews keyed only by SVCID
-- stop working when a round ends. Store the facility (PLACENM) next to it. Favorites already have it.
begin;

alter table public.alert_settings add column if not exists place_name text;

update public.alert_settings a
set place_name = (
  select min(f.place_name) from public.favorites f where f.svc_id = a.target_id
)
where a.alert_type = 'favorite_available' and a.place_name is null;

-- Old rounds that no favorite refers to.
update public.alert_settings
set place_name = case
  when target_name like '%신도림테니스장%' then '신도림테니스장'
  when target_name like '%계남테니스%' then '계남근린공원'
end
where alert_type = 'favorite_available' and place_name is null and district_slug = 'guro-gu';

alter table public.reviews add column if not exists place_name text;

-- One review per member and facility, whichever round it was written on.
create unique index if not exists reviews_user_facility_unique
  on public.reviews (user_id, district, place_name);
create index if not exists reviews_facility_idx on public.reviews (district, place_name);

commit;
