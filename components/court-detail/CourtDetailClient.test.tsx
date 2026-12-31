import { render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { beforeEach, expect, it, vi } from 'vitest';
import type { District } from '@/lib/constants/districts';
import type { SeoulService } from '@/lib/seoulApi';
import type { SimilarCourt } from '@/lib/utils/similarCourts';

const live = vi.hoisted(() => ({ courts: [] as unknown[], stale: false }));
vi.mock('@/contexts/TennisDataContext', () => ({ useTennisData: () => live }));
vi.mock('@/contexts/ThemeContext', () => ({ useTheme: () => ({ isNeoBrutalism: false }) }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, minimal: string) => minimal, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));
vi.mock('next/dynamic', () => ({ default: () => () => null }));
vi.mock('next/image', () => ({ default: () => null }));
vi.mock('@/lib/hooks/useRecentCourts', () => ({ useRecentCourts: () => ({ addRecentCourt: () => {} }) }));
vi.mock('@/lib/hooks/useReservationTip', () => ({ useReservationTip: () => ({ handleReservationClick: () => {} }) }));
vi.mock('@/components/favorite/FavoriteButton', () => ({ default: () => null }));
vi.mock('@/components/ui/ShareButton', () => ({ default: () => null }));
vi.mock('@/components/review/ReviewSection', () => ({ default: () => null }));
vi.mock('@/components/ads/AdBanner', () => ({ default: () => null }));
vi.mock('@/components/weather/WeatherInfoCard', () => ({ default: () => null }));
vi.mock('@/components/alert/CourtAlertButton', () => ({ default: () => null }));
vi.mock('@/components/reservation/ReservationNotice', () => ({ default: () => null }));

import CourtDetailClient from './CourtDetailClient';

const court = (SVCID: string, SVCSTATNM: string) => ({
  SVCID, SVCSTATNM, SVCNM: `코트 ${SVCID}`, AREANM: '중구', PLACENM: `시설 ${SVCID}`, PAYATNM: '유료', SVCURL: 'https://example.com',
  X: '', Y: '', V_MIN: '06:00', V_MAX: '22:00', DTLCONT: '', IMGURL: '', TELNO: '',
}) as SeoulService;
const page = (status = '접수중', id = 'S1') => (
  <CourtDetailClient court={court(id, status)} district={{ nameKo: '중구' } as District} districtSlug="jung-gu" similarCourts={[court('S2', '접수중') as SimilarCourt]} />
);

const bookable = () => screen.queryAllByText('지금 예약하기').length; // 화면 위아래의 예약 버튼

beforeEach(() => Object.assign(live, { courts: [], stale: false }));

it('저장된 화면의 상태가 오래됐으면 최신 상태와 예약 버튼으로 바꾼다', () => {
  const view = render(page());
  expect(bookable()).toBe(2); // 목록을 받기 전에는 저장된 상태
  live.courts = [court('S1', '예약마감'), court('S2', '안내중')];
  view.rerender(page());
  expect(bookable()).toBe(0);
  expect(screen.getByText('예약 마감')).toBeTruthy();
  expect(screen.getByText('예약마감')).toBeTruthy();
  expect(screen.queryByText('접수중')).toBeNull(); // 비슷한 테니스장 카드도 최신 상태
  expect(screen.getByText('안내중')).toBeTruthy();
});

it('자리가 다시 나면 예약할 수 있게 바뀐다', () => {
  live.courts = [court('S1', '접수중')];
  render(page('예약마감'));
  expect(bookable()).toBe(2);
});

it('휴장이 시작되거나 끝난 외부 예약 코트도 최신 상태로 보인다', () => {
  live.courts = [court('INDEP_X', '외부예약')];
  render(page('휴장', 'INDEP_X'));
  expect(screen.queryByText('휴장')).toBeNull();
  expect(screen.getByText('외부예약')).toBeTruthy();
});

it('목록에 없거나 서울시 장애로 옛 목록을 받았으면 저장된 상태를 그대로 둔다', () => {
  live.courts = [court('S9', '예약마감')];
  const view = render(page());
  expect(bookable()).toBe(2);
  Object.assign(live, { courts: [court('S1', '예약마감')], stale: true });
  view.rerender(page());
  expect(bookable()).toBe(2);
});

it('서버가 보내는 HTML은 저장된 상태로 그린다', () => {
  expect(renderToString(page())).toContain('지금 예약하기');
});
