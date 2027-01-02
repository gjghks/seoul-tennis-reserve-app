import { fireEvent, render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SeoulService } from '@/lib/seoulApi';

const live = vi.hoisted(() => ({ data: undefined as unknown, courts: [] as unknown[], isLoading: false, error: undefined as unknown, lastUpdated: undefined as unknown, stale: false, mutate: vi.fn(async () => undefined) }));
vi.mock('@/contexts/TennisDataContext', () => ({ useTennisData: () => live }));
vi.mock('@/contexts/ThemeContext', () => ({ useTheme: () => ({ isNeoBrutalism: false }) }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, minimal: string) => minimal, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));
vi.mock('next/dynamic', () => ({ default: (_: unknown, options: { loading: React.ComponentType }) => options.loading }));
vi.mock('react-simple-pull-to-refresh', () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock('@/lib/hooks/useReservationTip', () => ({ useReservationTip: () => ({ handleReservationClick: vi.fn() }) }));
vi.mock('@/components/weather/WeatherBadge', () => ({ default: () => null }));
vi.mock('@/components/ui/MapAppSelector', () => ({ default: () => null }));
vi.mock('@/lib/data/facilityEnrichment', async (original) => ({
  ...(await original<object>()),
  findEnrichment: (name: string) => (name.includes('잔디') ? { surfaceCategory: 'artificial_grass', surfaces: [] } : null),
}));

import DistrictContent from './DistrictContent';

const court = (id: string, status = '접수중', district = '중구') => ({
  SVCID: id, SVCNM: `잔디 ${id}`, SVCSTATNM: status, AREANM: district, PLACENM: `시설 ${id}`, PAYATNM: '유료', X: '', Y: '',
  V_MIN: '', V_MAX: '', RCPTBGNDT: '', RCPTENDDT: '', SVCOPNBGNDT: '', SVCOPNENDDT: '', DTLCONT: '', SVCURL: '',
}) as unknown as SeoulService;
const SAVED_AT = '2027-01-01T01:00:00.000Z';
const page = (courts = [court('A'), court('B')]) => <DistrictContent district="jung-gu" districtName="중구" initialCourts={courts} updatedAt={SAVED_AT} />;
const receive = (courts: SeoulService[], lastUpdated: string, extra: { partial?: boolean; stale?: boolean } = {}) =>
  Object.assign(live, { data: { courts, lastUpdated, total: courts.length, byDistrict: {}, ...extra }, courts, lastUpdated, stale: !!extra.stale });
const text = () => document.body.textContent ?? '';

beforeEach(() => {
  window.history.replaceState(null, '', '/');
  Object.assign(live, { data: undefined, courts: [], isLoading: false, error: undefined, lastUpdated: undefined, stale: false });
  vi.clearAllMocks();
  vi.useFakeTimers({ now: new Date('2027-01-01T03:00:00Z'), toFake: ['Date'] });
});
afterEach(() => vi.useRealTimers());

it('일부가 빠진 목록이 와도 온전한 목록과 그 기준 시각을 유지한다', () => {
  receive([court('A')], '2027-01-01T02:55:00.000Z', { partial: true });
  render(page());
  expect(text()).toContain('시설 B');
  expect(text()).toContain('자료 확인: 2시간 전');
});

it('더 새롭고 온전한 목록이 오면 코트와 기준 시각을 함께 바꾼다', () => {
  const view = render(page());
  expect(text()).toContain('자료 확인: 2시간 전');
  receive([court('C'), court('X', '접수중', '강남구')], '2027-01-01T02:55:00.000Z');
  view.rerender(page());
  expect(text()).toContain('시설 C');
  expect(text()).not.toMatch(/시설 [ABX]/);
  expect(text()).toContain('자료 확인: 5분 전');
});

it('보여주는 목록이 지연된 자료일 때만 지연이라고 알린다', () => {
  receive([court('C')], '2027-01-01T02:00:00.000Z', { stale: true });
  const view = render(page());
  expect(text()).toContain('데이터 지연');
  view.unmount();
  receive([court('C')], '2027-01-01T00:00:00.000Z', { stale: true }); // 저장된 목록보다 오래됨
  render(page());
  expect(text()).toContain('시설 A');
  expect(text()).not.toContain('데이터 지연');
});

it('저장되는 HTML에는 지난 시간을 넣지 않는다', () => {
  expect(renderToString(page())).not.toContain('자료 확인');
});

it('지도가 오기 전에도 같은 높이의 자리를 두어 목록이 밀리지 않게 한다', () => {
  const box = document.createElement('div');
  box.innerHTML = renderToString(page());
  expect(box.textContent).toContain('지도를 불러오는 중');
  expect(box.querySelector('.h-\\[400px\\]')).not.toBeNull();
});

it('바닥 종류가 맞는 코트가 없으면 등록된 코트가 없다고 하지 않는다', () => {
  render(page());
  fireEvent.click(screen.getByRole('button', { name: '클레이' }));
  expect(text()).toContain('조건에 맞는 테니스장이 없습니다');
  expect(text()).toContain('중구에서 바닥이 클레이로 확인된 테니스장이 없습니다.');
  expect(text()).not.toContain('등록되지 않았습니다');
  fireEvent.click(screen.getByRole('button', { name: '필터 해제' }));
  expect(text()).toContain('시설 A');
});

it('두 필터를 함께 켰으면 둘 다 해제한다', () => {
  render(page([court('A', '예약마감')]));
  fireEvent.click(screen.getByRole('button', { name: /접수중만/ }));
  expect(text()).toContain('접수중인 테니스장이 없습니다');
  fireEvent.click(screen.getByRole('button', { name: '하드코트' }));
  expect(text()).toContain('중구에 바닥이 하드코트로 확인되고 현재 접수중인 테니스장이 없습니다.');
  fireEvent.click(screen.getByRole('button', { name: '필터 해제' }));
  expect(text()).toContain('시설 A');
});

it.each([
  ['목록을 받지 못했으면', { error: new Error('x') }],
  ['일부만 받았으면', { data: { courts: [], lastUpdated: '2027-01-01T02:55:00.000Z', partial: true } }],
])('%s 등록된 코트가 없다고 하지 않고 다시 시도하게 한다', (_, state) => {
  Object.assign(live, state);
  render(page([]));
  expect(text()).toContain('테니스장 목록을 불러오지 못했습니다');
  expect(text()).not.toContain('등록');
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  expect(live.mutate).toHaveBeenCalledTimes(1);
});

it('코트를 보고 뒤로 와도 고른 필터가 남는다', () => {
  const courts = [court('A'), court('B', '예약마감')];
  const view = render(page(courts));
  fireEvent.click(screen.getByRole('button', { name: /접수중만/ }));
  fireEvent.click(screen.getByRole('button', { name: '인조잔디' }));
  view.unmount();
  const back = render(page(courts));
  expect(text()).toContain('접수중만 ✓');
  expect(text()).not.toContain('시설 B');
  expect(screen.getByRole('button', { name: '인조잔디' }).className).toContain('bg-green-600');
  fireEvent.click(screen.getByRole('button', { name: /접수중만/ }));
  fireEvent.click(screen.getByRole('button', { name: '전체' }));
  expect(window.location.search).toBe('');
  back.unmount();
});

it('주소에 모르는 바닥 종류가 있으면 전체를 보여준다', () => {
  window.history.replaceState(null, '', '/?surface=ice');
  render(page());
  expect(text()).toContain('시설 A');
});

it('지도에서 목록으로 내려가도 시설 이름이 위에 붙은 줄에 가리지 않는다', () => {
  render(page());
  expect(document.getElementById('place-group-시설 A')!.className).toMatch(/scroll-mt-/);
});
