-- 양도가는 원가를 넘을 수 없다. 앱의 규칙(lib/transferPrice.ts)과 함께 바꾼다.
begin;
set local lock_timeout = '5s';

alter table public.court_transfers
  add constraint court_transfers_price_not_above_original check (asking_price <= original_price);

commit;
