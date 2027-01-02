import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ModeProvider, useMode } from './ModeContext';
import { SeasonalProvider, useSeason } from './SeasonalContext';
import VisitorCounter from '@/components/layout/VisitorCounter';
import SeasonBanner from '@/components/seasonal/SeasonBanner';
import { useRecentCourts } from '@/lib/hooks/useRecentCourts';

vi.mock('@/lib/cn', () => ({ useThemeClass: () => (neo: string) => neo }));

// 사이트 데이터를 막은 브라우저에서는 저장소를 읽기만 해도 오류가 난다.
beforeEach(() => {
  for (const name of ['localStorage', 'sessionStorage'] as const) {
    vi.spyOn(window, name, 'get').mockImplementation(() => { throw new DOMException('denied', 'SecurityError'); });
  }
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ today: 12, total: 3456 }) })));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function Controls() {
  const { mode, setMode } = useMode();
  const { season, isAutoSeason, toggleSeason, setSeasonOverride, setSeasonAuto } = useSeason();
  return (
    <>
      <p data-testid="state">{`${mode} ${isAutoSeason ? 'auto' : season}`}</p>
      <button type="button" onClick={() => setMode('dark')}>dark</button>
      <button type="button" onClick={() => setSeasonOverride('tennis-winter')}>winter</button>
      <button type="button" onClick={setSeasonAuto}>auto</button>
      <button type="button" onClick={toggleSeason}>toggle</button>
    </>
  );
}

it('저장소가 막혀 있어도 화면이 나오고 설정을 바꿀 수 있다', async () => {
  render(<ModeProvider><SeasonalProvider><Controls /><VisitorCounter /></SeasonalProvider></ModeProvider>);
  await act(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
  const state = () => screen.getByTestId('state').textContent;
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  expect(await screen.findByText('3,456')).toBeTruthy();
  expect(fetch).toHaveBeenCalledWith('/api/visit', { method: 'POST' });
  click('dark');
  click('winter');
  expect(state()).toBe('dark tennis-winter');
  click('auto');
  expect(state()).toBe('dark auto');
  click('toggle');
  expect(state()).not.toContain('auto');
});

it('저장소가 막혀 있어도 계절 안내를 보여주고 닫을 수 있다', async () => {
  render(<ModeProvider><SeasonalProvider><Controls /><SeasonBanner /></SeasonalProvider></ModeProvider>);
  fireEvent.click(screen.getByRole('button', { name: 'winter' }));
  expect(await screen.findByText(/겨울 코트 시즌/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /닫기/ }));
  expect(screen.queryByText(/겨울 코트 시즌/)).toBeNull();
});

it('저장소가 막혀 있어도 최근 본 코트를 화면에서 더하고 지운다', () => {
  const { result } = renderHook(() => useRecentCourts());
  const court = { svcId: 'S1', svcName: '코트', district: '중구', placeName: '', districtSlug: 'jung-gu', viewedAt: 0 };
  act(() => result.current.addRecentCourt(court));
  act(() => result.current.addRecentCourt({ ...court, svcId: 'S2' }));
  expect(result.current.recentCourts.map((c) => c.svcId)).toEqual(['S2', 'S1']);
  act(() => result.current.clearRecentCourts());
  expect(result.current.recentCourts).toEqual([]);
});
