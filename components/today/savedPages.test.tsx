import { act, fireEvent, render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SeoulService } from '@/lib/seoulApi';

// 저장된 페이지(/today, /map, /calendar)와 앱이 받아 둔 최신 목록
const live = vi.hoisted(() => ({ data: undefined as unknown, mutate: vi.fn(async () => undefined) }));
const pull = vi.hoisted(() => ({ refresh: async () => {} }));
vi.mock('@/contexts/TennisDataContext', () => ({ useTennisData: () => live }));
vi.mock('@/contexts/ThemeContext', () => ({ useTheme: () => ({ isNeoBrutalism: false }) }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, minimal: string) => minimal, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('react-simple-pull-to-refresh', () => ({
  default: ({ children, onRefresh }: { children: React.ReactNode; onRefresh: () => Promise<void> }) => { pull.refresh = onRefresh; return <div>{children}</div>; },
}));
vi.mock('@/lib/hooks/useKakaoLoaderWithHttps', () => ({ useKakaoLoaderWithHttps: () => [false, undefined] }));
vi.mock('react-kakao-maps-sdk', () => ({
  Map: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  MapMarker: ({ onClick }: { onClick?: () => void }) => <button type="button" onClick={onClick}>marker</button>,
  CustomOverlayMap: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  ZoomControl: () => null,
}));

vi.mock('@/lib/hooks/useInView', () => ({ useInView: () => ({ ref: () => {}, inView: true }) }));

import CalendarContent from '@/components/calendar/CalendarContent';
import MapDiscoveryContent from '@/components/map/MapDiscoveryContent';
import TodayContent from './TodayContent';

const court = (id: string, status: string, begin = '2026-12-01', end = '2026-12-31') => ({
  SVCID: id, SVCNM: `코트 ${id}`, SVCSTATNM: status, AREANM: '중구', PLACENM: '시설', PAYATNM: '유료', X: '127.0', Y: '37.5',
  V_MIN: '06:00', V_MAX: '22:00', RCPTBGNDT: `${begin} 00:00:00.0`, RCPTENDDT: `${end} 23:59:00.0`, SVCOPNBGNDT: '', SVCOPNENDDT: '', DTLCONT: '', SVCURL: '',
}) as SeoulService;
const SAVED_AT = '2026-12-31T14:00:00.000Z'; // 12월 31일 23:00 KST
const setLive = (courts: SeoulService[], lastUpdated: string, extra = {}) => { live.data = { courts, lastUpdated, byDistrict: {}, total: courts.length, ...extra }; };
const text = () => document.body.textContent?.replace(/\s+/g, ' ') ?? '';

beforeEach(() => {
  window.history.replaceState(null, '', '/');
  live.data = undefined;
  vi.clearAllMocks();
  vi.useFakeTimers({ now: new Date('2026-12-31T15:30:00Z'), toFake: ['Date'] }); // 1월 1일 00:30 KST
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

it('오늘 화면의 기준 시각은 날짜와 시간 모두 자료를 받은 때다', () => {
  render(<TodayContent courts={[court('A', '접수중')]} updatedAt={SAVED_AT} />);
  expect(text()).toContain('2026년 12월 31일');
  expect(text()).toContain('23:00 기준');
  expect(text()).not.toContain('2027년 1월 1일');
});

it('오늘 화면은 더 새 목록이 오면 코트와 기준 시각을 함께 바꾼다', () => {
  const page = <TodayContent courts={[court('A', '접수중'), court('B', '접수중')]} updatedAt={SAVED_AT} />;
  const view = render(page);
  setLive([court('A', '예약마감'), court('C', '접수중')], '2026-12-31T15:20:00.000Z');
  view.rerender(<TodayContent courts={[court('A', '접수중'), court('B', '접수중')]} updatedAt={SAVED_AT} />);
  expect(text()).toContain('코트 C');
  expect(text()).not.toMatch(/코트 [AB]/);
  expect(text()).toContain('2027년 1월 1일');
  expect(text()).toContain('00:20 기준');
});

it.each([
  ['더 오래된 목록', '2026-12-31T13:00:00.000Z', {}],
  ['일부가 빠진 목록', '2026-12-31T15:20:00.000Z', { partial: true }],
])('%s은 쓰지 않는다', (_, at, extra) => {
  setLive([court('A', '예약마감')], at, extra);
  render(<TodayContent courts={[court('A', '접수중')]} updatedAt={SAVED_AT} />);
  expect(text()).toContain('코트 A');
  expect(text()).toContain('23:00 기준');
});

it('새 목록을 보여준 뒤 일부가 빠진 응답이 와도 옛 목록으로 돌아가지 않는다', () => {
  const page = () => <TodayContent courts={[court('A', '접수중')]} updatedAt={SAVED_AT} />;
  setLive([court('C', '접수중')], '2026-12-31T15:20:00.000Z');
  const view = render(page());
  setLive([], '2026-12-31T15:25:00.000Z', { partial: true });
  view.rerender(page());
  expect(text()).toContain('코트 C');
  expect(text()).toContain('00:20 기준');
});

it('자정 전에 저장된 캘린더를 자정 뒤에 열면 오늘 칸이 바뀐다', async () => {
  const page = <CalendarContent courts={[]} updatedAt={SAVED_AT} />;
  vi.setSystemTime(new Date('2026-12-30T14:30:00Z')); // 12월 30일 23:30 KST
  const container = document.body.appendChild(document.createElement('div'));
  container.innerHTML = renderToString(page);
  vi.setSystemTime(new Date('2026-12-30T15:30:00Z')); // 12월 31일 00:30 KST
  render(page, { container, hydrate: true });
  const today = Array.from(container.querySelectorAll('button.aspect-square.bg-green-50')).map((b) => b.textContent);
  expect(today).toEqual(['31']);
});

it('지도에서 열어 둔 시설 정보도 최신 상태로 바뀐다', () => {
  vi.stubEnv('NEXT_PUBLIC_KAKAO_MAP_KEY', 'test');
  const page = () => <MapDiscoveryContent courts={[court('A', '접수중'), court('B', '접수중')]} updatedAt={SAVED_AT} />;
  const view = render(page());
  fireEvent.click(screen.getAllByText('marker')[0]);
  expect(text()).toContain('접수중 2/2개');
  setLive([court('A', '예약마감'), court('B', '접수중')], '2026-12-31T15:20:00.000Z');
  view.rerender(page());
  expect(text()).toContain('접수중 1/2개');
});

it('서울시 목록을 받은 시각이 같아도 나중에 온 외부 시설 상태를 쓴다', () => {
  const page = () => <TodayContent courts={[court('INDEP_1', '접수중')]} updatedAt={SAVED_AT} />;
  const view = render(page());
  expect(text()).not.toContain('외부에서 예약하는');
  setLive([court('INDEP_1', '외부예약')], SAVED_AT);
  view.rerender(page());
  expect(text()).toContain('외부에서 예약하는');
  setLive([court('INDEP_1', '예약마감')], SAVED_AT);
  view.rerender(page());
  expect(text()).toContain('오늘 마감');
});

it('캘린더도 더 새 목록의 접수 일정을 쓴다', () => {
  setLive([court('NEW', '접수중', '2027-01-01', '2027-01-31')], '2026-12-31T15:20:00.000Z');
  render(<CalendarContent courts={[court('OLD', '접수중', '2027-01-01', '2027-01-31')]} updatedAt={SAVED_AT} />);
  fireEvent.click(screen.getAllByText('1')[0]);
  expect(text()).toContain('코트 NEW');
  expect(text()).not.toContain('코트 OLD');
});

it('캘린더는 0시에 끝난 접수를 그날 접수 가능으로 세지 않는다', () => {
  const ending = (id: string, end: string) => ({ ...court(id, '접수중'), RCPTENDDT: end });
  render(<CalendarContent courts={[ending('S-MIDNIGHT', '2027-01-01 00:00:00.0'), ending('S-NOON', '2027-01-01 12:00:00.0'), ending('XML-DATE', '2027-01-01 00:00:00.0')]} updatedAt={SAVED_AT} />);
  fireEvent.click(screen.getAllByText('1')[0]);
  expect(text()).toContain('코트 S-NOON');
  expect(text()).toContain('코트 XML-DATE');
  expect(text()).not.toContain('코트 S-MIDNIGHT');
});

it('당겨서 새로고침하면 목록을 다시 받는다', async () => {
  render(<TodayContent courts={[]} updatedAt={SAVED_AT} />);
  await act(() => pull.refresh());
  expect(live.mutate).toHaveBeenCalledTimes(1);
});

it('오늘 화면은 휴장한 외부 시설을 휴장이라고 알린다', () => {
  render(<TodayContent courts={[court('INDEP_GN001', '휴장'), court('INDEP_GN004', '외부예약')]} updatedAt={SAVED_AT} />);
  expect(text()).toContain('시설 · 휴장');
  expect(text()).not.toContain('시설 · 외부예약');
});

it('오늘 화면에서 펼친 지역은 뒤로 와도 펼쳐져 있고, 모두 접은 것도 남는다', () => {
  const courts = ['강남구', '강동구', '강북구', '용산구'].map((district) => ({ ...court(district, '접수중'), AREANM: district }));
  const open = () => render(<TodayContent courts={courts} updatedAt={SAVED_AT} />);
  const shown = () => courts.map((c) => c.SVCID).filter((id) => text().includes(`코트 ${id}`));
  const first = open();
  expect(shown()).toEqual(['강남구', '강동구', '강북구']);
  fireEvent.click(screen.getByRole('button', { name: /용산구/ }));
  fireEvent.click(screen.getByRole('button', { name: /강동구/ }));
  first.unmount();
  const second = open();
  expect(shown()).toEqual(['강남구', '강북구', '용산구']);
  for (const name of [/강남구/, /강북구/, /용산구/]) fireEvent.click(screen.getByRole('button', { name }));
  second.unmount();
  open();
  expect(shown()).toEqual([]);
});

it('오늘 화면의 숫자는 무엇을 센 것인지 알 수 있다', () => {
  render(<TodayContent courts={[court('A', '접수중'), court('B', '접수중')]} updatedAt={SAVED_AT} />);
  expect(text()).toContain('2건예약 가능');
  expect(text()).toContain('1예약 가능 지역');
  expect(text()).not.toContain('운영 지역');
});
