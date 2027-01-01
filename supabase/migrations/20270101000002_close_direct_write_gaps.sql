-- 앱을 거치지 않고 Data API로 직접 쓸 때 앱의 규칙을 피하던 네 가지를 DB에서도 막는다.
begin;

-- 1. 닉네임 문자 규칙(lib/constants/profile.ts의 NICKNAME_REGEX와 같다).
--    앱에만 있어서 보이지 않는 글자나 외국 글자로 다른 회원과 똑같아 보이는 이름을 만들 수 있었다.
alter table public.users add constraint users_nickname_chars
  check (nickname ~ '^[가-힣a-zA-Z0-9_]+$');

-- 2. 신청 취소는 match_withdraw_application으로만 한다.
--    수락된 신청을 직접 지우거나 되돌리면 수락 인원을 다시 세지 않아 글이 마감된 채로 남았다.
drop policy if exists "Applicants can delete own applications" on public.match_applications;
drop policy if exists "Applicants update own application (limited)" on public.match_applications;

-- 3. 누구나 읽는 양도 글에는 구매자를 적지 않는다. 구매자는 transfer_interests에만 있다.
alter table public.court_transfers add constraint court_transfers_no_public_buyer
  check (buyer_id is null and buyer_name is null);

-- 4. 시설 이름이 비거나 앞뒤에 공백이 있으면 회원·시설당 하나라는 고유 인덱스를 피할 수 있었다.
--    실제로 있는 시설인지는 DB가 알 수 없어, 인기 순위(lib/popularCourts.ts)는 현재 목록에 있는 코트의 후기만 센다.
alter table public.reviews alter column place_name set not null;
alter table public.reviews add constraint reviews_place_name_trimmed
  check (place_name <> '' and place_name = btrim(place_name));

commit;
