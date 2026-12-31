import { act, render } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { SeoulService } from '@/lib/seoulApi';
import { computeAllDistrictStats } from '@/lib/utils/districtStats';

// 저장된 통계(/guide/[district], /compare)와 앱이 받아 둔 최신 목록
const live = vi.hoisted(() => ({ data: undefined as unknown, mutate: vi.fn(async () => undefined) }));
const pull = vi.hoisted(() => ({ refresh: async () => {} }));
vi.mock('@/contexts/TennisDataContext', () => ({ useTennisData: () => live }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, minimal: string) => minimal }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/lib/hooks/useInView', () => ({ useInView: () => ({ ref: () => {}, inView: true }) }));
vi.mock('@/lib/hooks/useCountUp', () => ({ useCountUp: (n: number) => n }));
vi.mock('react-simple-pull-to-refresh', () => ({
  default: ({ children, onRefresh }: { children: React.ReactNode; onRefresh: () => Promise<void> }) => { pull.refresh = onRefresh; return <div>{children}</div>; },
}));

import CompareContent from '@/components/compare/CompareContent';
import GuideContent from './GuideContent';

const court = (id: string, status: string, district = '중구') => ({
  SVCID: id, SVCNM: `코트 ${id}`, SVCSTATNM: status, AREANM: district, PLACENM: `시설 ${id}`, PAYATNM: '유료', V_MIN: '06:00', V_MAX: '22:00',
}) as SeoulService;
const SAVED_AT = '2026-12-31T14:00:00.000Z'; // 12월 31일 23:00 KST
const NEWER = '2026-12-31T15:20:00.000Z'; // 1월 1일 00:20 KST
const saved = computeAllDistrictStats([court('A', '접수중'), court('B', '접수중'), court('G', '접수중', '강남구')], SAVED_AT);
const setLive = (courts: SeoulService[], lastUpdated: string, extra = {}) => { live.data = { courts, lastUpdated, ...extra }; };
const text = () => document.body.textContent?.replace(/\s+/g, ' ') ?? '';
const guide = () => <GuideContent district="jung-gu" savedStats={saved} />;

beforeEach(() => { live.data = undefined; vi.clearAllMocks(); });

it('가이드의 예약 가능 수는 자료를 받은 시각과 함께 보인다', () => {
  render(guide());
  expect(text()).toContain('12월 31일 23:00 기준');
  expect(text()).toContain('예약 가능한 시설은 2곳');
  expect(text()).not.toContain('현재 예약 가능한');
});

it('가이드는 더 새 목록이 오면 숫자, 서울 평균, 시각을 함께 바꾼다', () => {
  const view = render(guide());
  setLive([court('A', '접수중'), court('B', '예약마감'), court('G', '예약마감', '강남구')], NEWER);
  view.rerender(guide());
  expect(text()).toContain('1월 1일 00:20 기준');
  expect(text()).toContain('예약 가능한 시설은 1곳');
  expect(text()).toContain('서울 평균(33%)');
});

it.each([
  ['더 오래된 목록', [court('A', '예약마감')], '2026-12-31T13:00:00.000Z', {}],
  ['일부가 빠진 목록', [court('A', '예약마감')], NEWER, { partial: true }],
  ['이 구가 없는 목록', [court('G', '접수중', '강남구')], NEWER, {}],
])('가이드는 %s을 쓰지 않는다', (_, courts, at, extra) => {
  setLive(courts, at, extra);
  render(guide());
  expect(text()).toContain('12월 31일 23:00 기준');
  expect(text()).toContain('예약 가능한 시설은 2곳');
});

it('구별 비교도 가이드와 같은 최신 숫자와 시각을 쓰고, 당겨서 새로고침하면 목록을 다시 받는다', async () => {
  setLive([court('A', '접수중'), court('B', '예약마감'), court('G', '예약마감', '강남구')], NEWER);
  render(<CompareContent savedStats={saved} />);
  expect(text()).toContain('1월 1일 00:20 기준');
  expect(text()).toContain('1예약 가능');
  await act(() => pull.refresh());
  expect(live.mutate).toHaveBeenCalledTimes(1);
});
