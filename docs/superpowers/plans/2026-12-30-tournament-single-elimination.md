# 토너먼트 대회 기능 Implementation Plan

> **For agentic workers:** 이 계획은 현재 세션에서 직접 실행하고(superpowers:executing-plans), 마지막에 독립 검토를 받는다.

**Goal:** 만들기 → 참가자 → 추첨 → 점수 → 공유가 끝까지 되는 싱글 엘리미네이션 대회.
**Architecture:** 대진 계산은 TS 순수 함수, 저장은 Postgres 함수(원자적), 공유 조회는 서버에서 토큰 확인.
**Tech Stack:** Next.js 16 App Router, Supabase, SWR, Vitest, PGlite(임시 폴더에서만 SQL 시험)
**Spec:** `docs/superpowers/specs/2026-12-30-tournament-single-elimination-design.md`

## Review Focus
- 3·5·6·7·9명: 결승 전에 우승자가 정해지거나 빈 경기가 남지 않는다.
- 결승까지 끝난 뒤 4강 승자를 고침: 결승 결과가 지워지고 대회가 다시 진행중이 된다.
- 두 기기에서 동시에 저장: 나중 요청은 409, 먼저 저장된 값이 남는다.
- 남의 대회 id로 요청: 조회·저장 모두 404.
- 잡복 홀수 인원, 이름이 같은 두 사람, 빈 줄·앞뒤 공백.

## Tasks
- [x] 1. `lib/bracket-engine.ts`: `generateSingleEliminationBracket(entries, {drawType, random?})`, `pairPlayers(names, random?)`. 테스트: 2~32명 전부 n-1경기, 빈 경기 0, 2라운드 이후 부전승 0.
- [x] 2. `lib/tournament/entries.ts` `parseEntries(text, matchType)`, `lib/tournament/score.ts` `checkScore(sets, side, scoringFormat)`, 테스트.
- [x] 3. `supabase/migrations/20261230000006_tournament_functions.sql`: `tournament_save_participants`, `tournament_draw`, `tournament_record_result`, 조회 정책. PGlite로 RLS 포함 시험.
- [x] 4. API: `[id]`(GET/PUT/DELETE), `participants`(PUT), `draw`(POST), `matches`(PUT), `share`(POST 새 링크), `share/[token]`(GET). 경로별 테스트.
- [x] 5. 화면: 상세, 참가자 편집, 라운드 목록, 점수 입력, 수정·취소·삭제, 공유 페이지. 컴포넌트 테스트.
- [x] 6. 안내·개인정보·소개 문구, 만들기 재개, 전체 테스트와 브라우저 확인.
- [ ] 7. 독립 검토 → 수정 → DB 백업 → 마이그레이션 → 배포 → 운영 확인.
