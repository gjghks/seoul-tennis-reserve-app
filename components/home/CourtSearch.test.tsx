import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const live = vi.hoisted(() => ({ data: undefined as unknown, courts: [] as unknown[], isLoading: true, error: undefined as unknown, mutate: vi.fn(async () => undefined) }));
const track = vi.hoisted(() => vi.fn());
vi.mock('@/contexts/TennisDataContext', () => ({ useTennisData: () => live }));
vi.mock('@/contexts/ThemeContext', () => ({ useTheme: () => ({ isNeoBrutalism: false }) }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, minimal: string) => minimal }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/lib/utils/searchAnalytics', () => ({ buildSearchTelemetry: () => ({}), trackSearchEvent: track }));

import CourtSearch from './CourtSearch';

const receive = (extra = {}) => {
  const courts = [{ SVCID: 'S1', SVCNM: '응봉공원 테니스장', PLACENM: '응봉공원', AREANM: '성동구', SVCSTATNM: '접수중' }];
  Object.assign(live, { data: { courts, ...extra }, courts, isLoading: false, error: undefined });
};
const type = (value: string) => {
  fireEvent.change(screen.getByRole('combobox'), { target: { value } });
  act(() => { vi.advanceTimersByTime(300); });
};
const text = () => document.body.textContent ?? '';
const noResultEvents = () => track.mock.calls.filter(([name]) => name === 'search_no_results').length;

beforeEach(() => {
  Object.assign(live, { data: undefined, courts: [], isLoading: true, error: undefined });
  vi.clearAllMocks();
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

it('목록을 불러오는 중에는 결과가 없다고 하지 않고, 받으면 바로 결과를 보여준다', () => {
  const view = render(<CourtSearch />);
  type('응봉');
  expect(screen.getAllByText('테니스장 목록을 불러오는 중입니다').length).toBeGreaterThan(0);
  expect(text()).not.toContain('없');
  expect(noResultEvents()).toBe(0);
  receive();
  view.rerender(<CourtSearch />);
  expect(screen.getByRole('option')).toHaveTextContent('응봉공원');
});

it('목록을 받지 못하면 그렇게 알리고 다시 시도하게 한다', () => {
  Object.assign(live, { isLoading: false, error: new Error('x') });
  render(<CourtSearch />);
  type('응봉');
  expect(screen.getAllByText('테니스장 목록을 불러오지 못했습니다').length).toBeGreaterThan(0);
  expect(text()).not.toContain('결과');
  expect(noResultEvents()).toBe(0);
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  expect(live.mutate).toHaveBeenCalledTimes(1);
});

it('받아 둔 목록이 있으면 새로 받기에 실패해도 그 목록에서 찾는다', () => {
  receive();
  live.error = new Error('x');
  render(<CourtSearch />);
  type('응봉');
  expect(screen.getByRole('option')).toHaveTextContent('응봉공원');
});

it('정말 없을 때만 결과가 없다고 하고, 일부가 빠진 목록이면 그 사실을 알린다', () => {
  receive();
  const view = render(<CourtSearch />);
  type('마라도');
  expect(text()).toContain("'마라도'에 대한 검색 결과가 없습니다");
  expect(text()).not.toContain('빠진 코트');
  expect(noResultEvents()).toBe(1);
  view.unmount();
  receive({ partial: true });
  render(<CourtSearch />);
  type('한라산');
  expect(document.querySelector('[aria-live]')).toHaveTextContent('빠진 코트가 있을 수 있습니다');
  expect(text()).toContain('빠진 코트가 있을 수 있습니다');
  expect(noResultEvents()).toBe(1);
});

it('아직 찾아보지 않은 말을 결과가 없다고 하지 않는다', () => {
  receive();
  render(<CourtSearch />);
  type('마라도');
  fireEvent.change(screen.getByRole('combobox'), { target: { value: '응봉' } });
  expect(text()).not.toContain("'응봉'에 대한 검색 결과가 없습니다");
});

it('글자를 막 입력한 순간에 0개라고 하지 않는다', () => {
  receive();
  render(<CourtSearch />);
  fireEvent.change(screen.getByRole('combobox'), { target: { value: '응봉' } });
  expect(text()).not.toContain('0개');
});

it('한 시설의 회차가 많아도 다른 시설을 함께 보여주고, 모두 몇 개인지 알린다', () => {
  const rows = ['광나루', '이촌', '뚝섬'].flatMap((park, p) => Array.from({ length: p === 0 ? 12 : 4 }, (_, i) => (
    { SVCID: `S${p}-${i}`, SVCNM: `${park} 한강공원 ${i}`, PLACENM: `${park} 한강공원`, AREANM: '성동구', SVCSTATNM: '접수중' })));
  Object.assign(live, { data: { courts: rows }, courts: rows, isLoading: false });
  render(<CourtSearch />);
  type('한강');
  const shown = screen.getAllByRole('option').map((o) => o.textContent ?? '');
  expect(shown).toHaveLength(8);
  for (const park of ['이촌', '뚝섬']) expect(shown.filter((o) => o.includes(park)).length).toBeGreaterThanOrEqual(2);
  expect(screen.getAllByText('검색 결과 20개 중 8개')).toHaveLength(2); // 화면과 화면 낭독기
});

it('초점이 검색 밖으로 나가면 결과를 닫고, 갈 곳을 모르면 그대로 둔다', () => {
  receive();
  render(<><CourtSearch /><button type="button">밖</button></>);
  type('응봉');
  fireEvent.blur(screen.getByRole('combobox'), { relatedTarget: null });
  fireEvent.blur(screen.getByRole('combobox'), { relatedTarget: screen.getByRole('option') });
  expect(screen.getByRole('option')).toBeTruthy();
  fireEvent.blur(screen.getByRole('option'), { relatedTarget: screen.getByRole('button', { name: '밖' }) });
  expect(screen.queryByRole('option')).toBeNull();
});
