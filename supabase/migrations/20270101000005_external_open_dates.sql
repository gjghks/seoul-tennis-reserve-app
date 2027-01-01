-- 외부 예약 코트의 예약 가능한 날(KST). scrape-external 작업만 쓴다.
-- null = 읽지 못했거나 수집하지 않는 코트, '{}' = 읽었지만 가능한 날이 없음.
-- 기존 표에 열을 더하는 것이라 권한과 정책은 그대로 적용된다(읽기는 모두, 쓰기는 service_role만).
alter table public.court_status_cache add column if not exists open_dates date[],
  -- updated_at은 상태만 쓰는 예전 코드도 바꾸므로, 날짜를 확인한 시각은 따로 둔다.
  add column if not exists open_dates_at timestamptz;
