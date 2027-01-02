import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { TennisDataProvider, useTennisData } from '@/contexts/TennisDataContext';
import CourtLocationInput from './CourtLocationInput';

vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, minimal: string) => minimal, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));
vi.mock('@/lib/utils/searchAnalytics', () => ({ buildSearchTelemetry: () => ({}), trackSearchEvent: vi.fn() }));

const list = { total: 1, byDistrict: {}, lastUpdated: '2027-01-01T00:00:00.000Z', courts: [{ SVCID: 'S1', SVCNM: '응봉공원 테니스장', PLACENM: '응봉공원', AREANM: '성동구', SVCSTATNM: '접수중' }] };
const Shared = () => <output>{useTennisData().courts.length}</output>;
const show = () => render(<TennisDataProvider><Shared /><CourtLocationInput locationType="seoul_court" courtId={null} courtName="" district="" onChange={vi.fn()} /></TennisDataProvider>);
const flush = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const search = async (value: string) => {
  const input = screen.getByRole('textbox');
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value } });
  await flush(400);
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('오류 응답이 와도 받아 둔 목록에서 찾고, 다른 화면의 목록도 지우지 않는다', async () => {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(list)));
  vi.stubGlobal('fetch', fetchMock);
  show();
  await flush(10);
  fetchMock.mockImplementation(async () => new Response('{"error":"x"}', { status: 429 }));
  await flush(61_000);
  await search('응봉');
  await flush(2_000);
  expect(screen.getByText('성동구')).toBeTruthy();
  expect(document.querySelector('output')).toHaveTextContent('1');
});

it('목록을 받지 못했으면 결과가 없다고 하지 않는다', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{"error":"x"}', { status: 500 })));
  show();
  await flush(10);
  await search('응봉');
  expect(document.body.textContent).toContain('코트 목록을 불러오지 못했습니다');
  expect(document.body.textContent).not.toContain('결과가 없습니다');
});

it('Esc를 누르거나 초점이 밖으로 나가면 목록을 닫는다', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(list))));
  show();
  await flush(10);
  const input = screen.getByRole('textbox');
  const result = () => screen.queryByText('성동구')?.closest('button') ?? null;
  await search('응봉');
  // 사파리는 결과를 누를 때 어디로 초점이 가는지 알려 주지 않는다.
  fireEvent.blur(input, { relatedTarget: null });
  fireEvent.blur(input, { relatedTarget: result() });
  expect(result()).toBeTruthy();
  fireEvent.blur(result()!, { relatedTarget: screen.getByRole('button', { name: '직접 입력' }) });
  expect(result()).toBeNull();

  await search('응봉공원');
  result()!.focus();
  fireEvent.keyDown(result()!, { key: 'Escape' });
  expect(result()).toBeNull();
  expect(document.activeElement).toBe(input);
});
