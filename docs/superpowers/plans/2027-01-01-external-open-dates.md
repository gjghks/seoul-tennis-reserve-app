# 외부 코트 "예약 가능한 날" 구현 계획

**Spec:** `docs/superpowers/specs/2027-01-01-external-open-dates-design.md`

각 작업은 실패하는 시험 → 구현 → 통과 순서로 한다.

- [x] **1. DB:** `court_status_cache.open_dates date[]` (null=모름, {}=없음). 시험 `supabase/tests/courtStatus.test.ts`: 회원·비로그인은 쓸 수 없고 서버만 쓴다.
- [x] **2. FMCS 수집:** `collectOpenDates(months, slots?, today)`, `resolveTodayStatus` 수정, 대상 9곳 추가(`datesOnly`, 관악 `needsFreeSlot`), 25일부터 다음 달도 읽기, 사이트마다 동시 2개, 대기 12초 초과는 실패(cron-job.org 제한 30초 안에 끝나야 한다).
- [x] **3. 인증서:** `lib/scrapers/intermediateCerts.ts`, 확인 생략 제거.
- [x] **4. 면목:** 달력 칸의 링크에 적힌 날짜로 `openDates`.
- [x] **5. 저장·읽기:** `scrape-external`이 `open_dates`를 저장, `lib/openDates.ts`의 `getOpenDates(svcId)`가 2시간 안의 값만 읽음.
- [x] **6. 화면:** `components/court-detail/OpenDates.tsx`, 상세 화면의 예약 버튼 위.
- [x] **7. 고장 감지:** `check-health.sh`는 같은 시설이 세 번 연속 실패할 때만 실패.
- [ ] **8.** 문서, 전체 점검, 독립 검토, 백업 → 마이그레이션 → 배포 → 공식 사이트와 대조.
