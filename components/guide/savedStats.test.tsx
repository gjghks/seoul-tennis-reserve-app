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

it('예약 현황을 아는 외부 시설만 예약 가능률에 넣는다', () => {
  const external = (id: string, status: string) => court(id, status, '은평구');
  const stats = computeAllDistrictStats([external('INDEP_1', '접수중'), external('INDEP_2', '예약마감'), external('INDEP_3', '외부예약')], SAVED_AT);
  render(<GuideContent district="eunpyeong-gu" savedStats={stats} />);
  expect(text()).toContain('예약 가능한 시설은 현황을 알 수 있는 2곳 중 1곳으로 예약 가능률은 50%');
});

it('예약 현황을 모르는 시설뿐이면 0%나 경쟁이 치열하다고 하지 않는다', () => {
  const stats = computeAllDistrictStats([court('INDEP_1', '외부예약', '은평구'), court('G', '접수중', '강남구')], SAVED_AT);
  const view = render(<GuideContent district="eunpyeong-gu" savedStats={stats} />);
  expect(text()).toContain('각 시설의 예약 사이트에서 확인');
  expect(text()).not.toMatch(/가능률은|0%입니다|치열한 편/);
  view.unmount();
  render(<CompareContent savedStats={stats} />);
  expect(text()).not.toContain('null');
});

it.each([
  ['접수가 끝난 회차뿐이면', ['접수종료', '접수종료'], '지금 접수 중인 회차가 없습니다'],
  ['안내중인 회차가 있으면', ['접수종료', '안내중'], '아직 예약을 받지 않는 회차가 있습니다'],
  ['자리가 다 찼으면', ['접수종료', '예약마감'], '접수 중이던 회차는 모두 마감되었습니다.'],
  ['마감된 회차와 안내중인 회차가 함께 있으면', ['예약마감', '안내중'], '모두 마감되었고, 아직 예약을 받지 않는 회차가 있습니다'],
])('예약 가능한 곳이 없을 때 %s 그 이유를 말하고, 마감된 적이 없으면 치열하다고 하지 않는다', (_, statuses, reason) => {
  const stats = computeAllDistrictStats([...statuses.map((s, i) => court(`S${i}`, s)), court('G', '접수중', '강남구')], SAVED_AT);
  render(<GuideContent district="jung-gu" savedStats={stats} />);
  expect(text()).toContain('보다 낮습니다');
  expect(text()).toContain(reason);
  expect(text().includes('치열')).toBe(statuses.includes('예약마감'));
});

// 외부 시설의 '예약마감'은 오늘 자리가 없다는 뜻이다. 다른 날짜는 비어 있을 수 있다.
it('외부 시설의 마감은 오늘 자리로만 말하고 예약 사이트를 안내한다', () => {
  const stats = computeAllDistrictStats([court('INDEP_1', '예약마감', '동대문구'), court('G', '접수중', '강남구')], SAVED_AT);
  render(<GuideContent district="dongdaemun-gu" savedStats={stats} />);
  expect(text()).toContain('오늘 예약할 수 있는 자리가 없습니다');
  expect(text()).toContain('외부 예약 시설 1곳의 다른 날짜나 현황은 각 시설의 예약 사이트에서');
  expect(text()).not.toContain('마감');
});

it('현황을 모르는 시설이 섞여 있으면 몇 곳 중 몇 곳인지와 두 가지 예약 방법을 알려준다', () => {
  const stats = computeAllDistrictStats([court('S1', '접수중'), court('INDEP_1', '외부예약'), court('INDEP_2', '외부예약')], SAVED_AT);
  render(<GuideContent district="jung-gu" savedStats={stats} />);
  expect(text()).toContain('예약 가능한 시설은 현황을 알 수 있는 1곳 중 1곳으로');
  expect(text()).toContain('외부 예약 시설 2곳의');
  expect(text()).toContain('시설에 따라 서울시 공공서비스예약 시스템 또는 각 시설의 예약 사이트');
});

it('시설 수가 같은 구는 순위와 설명이 같다', () => {
  const stats = computeAllDistrictStats([court('A', '접수중'), court('G', '접수중', '강남구')], SAVED_AT);
  for (const district of ['jung-gu', 'gangnam-gu']) {
    const view = render(<GuideContent district={district} savedStats={stats} />);
    expect(text()).toContain('서울 2개 구 중 1번째이며, 서울 평균(1곳)과 비슷합니다');
    view.unmount();
  }
});

it('예약 가능률이 평균보다 높아도 마감된 회차가 많으면 여유롭다고 하지 않는다', () => {
  const rows = ['접수중', '예약마감', '예약마감'].map((s, i) => ({ ...court(`S${i}`, s), PLACENM: '같은 시설' }));
  const stats = computeAllDistrictStats([...rows, court('G', '예약마감', '강남구')], SAVED_AT);
  render(<GuideContent district="jung-gu" savedStats={stats} />);
  expect(text()).toContain('보다 높습니다');
  expect(text()).not.toContain('여유롭게');
});

it('구별 비교도 가이드와 같은 최신 숫자와 시각을 쓰고, 당겨서 새로고침하면 목록을 다시 받는다', async () => {
  setLive([court('A', '접수중'), court('B', '예약마감'), court('G', '예약마감', '강남구')], NEWER);
  render(<CompareContent savedStats={saved} />);
  expect(text()).toContain('1월 1일 00:20 기준');
  expect(text()).toContain('1곳예약 가능');
  await act(() => pull.refresh());
  expect(live.mutate).toHaveBeenCalledTimes(1);
});

it('가이드는 모든 구에 맞지 않는 예약일, 예약 방법, 무료 이용 대상을 단정하지 않는다', () => {
  const stats = computeAllDistrictStats([
    { ...court('INDEP_1', '외부예약', '강북구'), PAYATNM: '무료' }, court('A', '예약마감'),
  ], SAVED_AT);
  const view = render(<GuideContent district="gangbuk-gu" savedStats={stats} />);
  expect(text()).toContain('시설마다 예약 방법(온라인·전화)이 다릅니다');
  expect(text()).toContain('해당 구나 동 주민만 예약할 수 있는 곳도 있으니');
  expect(text()).not.toMatch(/시설관리공단 예약 시스템|비용 부담 없이/);
  view.unmount();
  render(<GuideContent district="jung-gu" savedStats={stats} />);
  expect(text()).toContain('예약 오픈일은 코트마다 다르니');
  expect(text()).not.toMatch(/매월 1일|전월 말/);
});
