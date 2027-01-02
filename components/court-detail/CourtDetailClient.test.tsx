import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { SeoulService } from '@/lib/seoulApi';
import type { District } from '@/lib/constants/districts';

const asked: SeoulService[] = [];
const live = vi.hoisted(() => ({ data: undefined as unknown, mutate: vi.fn() }));
vi.mock('@/contexts/TennisDataContext', () => ({ useTennisData: () => live }));
vi.mock('next/dynamic', () => ({ default: () => () => null }));
vi.mock('@/contexts/ThemeContext', () => ({ useTheme: () => ({ isNeoBrutalism: false }) }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, minimal: string) => minimal, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));
vi.mock('@/lib/hooks/useOfficialStatus', () => ({ useOfficialStatus: (court: unknown) => { asked.push(court as SeoulService); return { court }; } }));
vi.mock('@/lib/hooks/useReservationTip', () => ({ useReservationTip: () => ({ handleReservationClick: vi.fn() }) }));
vi.mock('@/lib/hooks/useRecentCourts', () => ({ useRecentCourts: () => ({ addRecentCourt: vi.fn() }) }));
vi.mock('@/components/favorite/FavoriteButton', () => ({ default: () => null }));
vi.mock('@/components/ui/ShareButton', () => ({ default: () => null }));
vi.mock('@/components/review/ReviewSection', () => ({ default: () => null }));
vi.mock('@/components/alert/CourtAlertButton', () => ({ default: () => null }));
vi.mock('@/components/weather/WeatherInfoCard', () => ({ default: () => null }));
vi.mock('@/components/court-detail/SimilarCourts', () => ({ default: () => null }));

import CourtDetailClient from './CourtDetailClient';

const court = {
  SVCID: 'INDEP_EP001', SVCNM: '은평 테니스장', SVCSTATNM: '접수중', AREANM: '은평구', PLACENM: '은평', PAYATNM: '유료',
  SVCURL: 'https://example.com', X: '', Y: '', V_MIN: '', V_MAX: '', RCPTBGNDT: '', RCPTENDDT: '', DTLCONT: '', IMGURL: '',
} as unknown as SeoulService;
const SAVED_AT = '2027-01-01T14:50:00.000Z';
const text = (openDates: { dates: string[]; checkedAt: string } | null) => {
  render(<CourtDetailClient court={court} district={{ slug: 'eunpyeong-gu', nameKo: '은평구' } as District} districtSlug="eunpyeong-gu" savedAt={SAVED_AT} similarCourts={[]} openDates={openDates} />);
  return document.body.textContent;
};

it('예약 가능한 날을 보여주면 오늘 자리만 확인된다고 하지 않는다', () => {
  const shown = text({ dates: ['2099-01-01'], checkedAt: new Date().toISOString() });
  expect(shown).toContain('예약 가능한 날');
  expect(shown).not.toContain('오늘 자리만 확인됩니다');
  expect(shown).toContain('시간대별로 남은 자리는 예약 사이트에서 확인해 주세요.');
});

it('예약 가능한 날을 모르면 오늘 자리만 확인된다고 알린다', () => {
  expect(text(null)).toContain('여기서는 오늘 자리만 확인됩니다.');
});

it.each([
  ['이용일', '2', '이용 2일 전까지'],
  ['이용일', '0', '예약처 확인'], // 공식 페이지도 날짜 수를 비워 둔다
  ['이용기간시작일', '1', '예약처 확인'], // 이용하는 날이 아니라 몇 달짜리 이용기간이 기준이다
  ['', '', '예약처 확인'], // 서울시 자료에 없는 코트
])('취소 기한을 예약 기준으로 보이지 않게 적는다: %s %s', (REVSTDDAYNM, REVSTDDAY, shown) => {
  render(<CourtDetailClient court={{ ...court, REVSTDDAYNM, REVSTDDAY }} district={{ slug: 'eunpyeong-gu', nameKo: '은평구' } as District} districtSlug="eunpyeong-gu" savedAt={SAVED_AT} similarCourts={[]} />);
  expect(document.body.textContent).toContain(`취소 기한${shown}`);
  expect(document.body.textContent).not.toContain('예약기준');
});

const show = (shown: SeoulService) => <CourtDetailClient court={shown} savedAt={SAVED_AT} district={{ slug: 'eunpyeong-gu', nameKo: '은평구' } as District} districtSlug="eunpyeong-gu" similarCourts={[]} />;

it('열어 둔 사이에 목록이 새로 오면 코트 상태만 새것으로 바꾼다', () => {
  const closed = { ...court, SVCSTATNM: '예약마감', SVCNM: '받은 이름' };
  const view = render(show(closed));
  expect(document.body.textContent).toContain('오늘 마감');
  live.data = { courts: [{ ...closed, SVCSTATNM: '접수중', SVCNM: '목록 이름' }], lastUpdated: '2027-01-01T14:00:00.000Z' }; // 받은 것보다 오래됨
  view.rerender(show(closed));
  expect(document.body.textContent).toContain('오늘 마감');
  live.data = { courts: [{ ...closed, SVCSTATNM: '접수중', SVCNM: '목록 이름' }], lastUpdated: '2027-01-02T00:00:00.000Z' };
  view.rerender(show(closed));
  expect(document.body.textContent).toContain('오늘 가능');
  expect(document.body.textContent).not.toContain('오늘 마감');
  expect(document.body.textContent).not.toContain('목록 이름');
  live.data = undefined;
});

it('접수 전이던 서울시 코트가 열리면 공식 상태도 확인하고, 새 목록에 없으면 받은 코트를 쓴다', () => {
  const before = { ...court, SVCID: 'S1', SVCSTATNM: '안내중' };
  const view = render(show(before));
  live.data = { courts: [], lastUpdated: '2027-01-02T00:00:00.000Z' };
  view.rerender(show(before));
  expect(asked.at(-1)!.SVCSTATNM).toBe('안내중');
  live.data = { courts: [{ ...before, SVCSTATNM: '접수중' }], lastUpdated: '2027-01-02T00:10:00.000Z' };
  view.rerender(show(before));
  expect(asked.at(-1)!.SVCSTATNM).toBe('접수중');
  live.data = undefined;
});

it.each([
  ['S1', '2026년 12월 31일 20:00 ~ 2027년 1월 31일 00:00'],
  ['XML-1', '2026년 12월 31일 ~ 2027년 1월 31일'],
])('접수 기간은 서울시 코트면 시각까지 적는다: %s', (SVCID, period) => {
  render(show({ ...court, SVCID, RCPTBGNDT: '2026-12-31 20:00:00.0', RCPTENDDT: '2027-01-31 00:00:00.0' }));
  expect(screen.getByText('접수 기간').closest('.mb-6')!.textContent).toBe(`접수 기간${period}`);
});
