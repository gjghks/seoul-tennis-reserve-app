import { act, cleanup, render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { DistrictStats } from '@/contexts/TennisDataContext';

type Stats = Record<string, DistrictStats>;
const data = vi.hoisted(() => ({ stats: {} as unknown, isLoading: true, error: undefined as unknown }));
vi.mock('@/contexts/TennisDataContext', () => ({ useTennisData: () => ({ ...data, mutate: vi.fn(), lastUpdated: null, stale: false }) }));
vi.mock('@/contexts/ThemeContext', () => ({ useTheme: () => ({ isNeoBrutalism: true }) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: null, loading: false }) }));
vi.mock('@/hooks/useFavorites', () => ({ useFavorites: () => ({ favorites: [], loading: false }) }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (neo: string) => neo, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));
vi.mock('next/dynamic', () => ({ default: () => () => null }));
vi.mock('react-simple-pull-to-refresh', () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock('@/components/home/CourtSearch', () => ({ default: () => null }));
vi.mock('@/components/weather/HomeWeatherCard', () => ({ default: () => null }));
vi.mock('@/components/weather/DustAlertBanner', () => ({ default: () => null }));
vi.mock('@/components/favorite/FavoriteCourtSection', () => ({ default: () => null }));
vi.mock('@/components/district/DistrictGrid', () => ({ default: () => null }));
vi.mock('@/components/seasonal/SeasonBanner', () => ({ default: () => null }));

import HomeContent from './HomeContent';

const stats = (count: number, available: number, availableSlots: number) =>
  ({ 강남구: { count, available, availableSlots } }) as unknown as Stats;
const numbers = (html: string) => html.replace(/<!--.*?-->/g, '').replace(/<[^>]+>/g, '').replace(/\s+/g, '');

beforeEach(() => {
  Object.assign(data, { stats: {}, isLoading: true, error: undefined });
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

it('서버가 보내는 첫 HTML에 0이 아니라 실제 숫자가 들어 있다', () => {
  expect(numbers(renderToString(<HomeContent initialStats={stats(80, 31, 129)} />))).toContain('31곳·129건예약가능80곳공공테니스장');
});

it('새 숫자를 받으면 0으로 떨어지지 않고 보이던 숫자에서 이어진다', () => {
  const page = <HomeContent initialStats={stats(80, 30, 100)} />;
  const { container, rerender } = render(page);
  Object.assign(data, { stats: stats(90, 40, 200), isLoading: false });
  rerender(<HomeContent initialStats={stats(80, 30, 100)} />);
  const seen: number[] = [];
  for (let i = 0; i < 80; i++) {
    act(() => { vi.advanceTimersByTime(16); });
    seen.push(Number(/공공테니스장.*?(\d+)곳·/.exec(numbers(container.innerHTML))?.[1]));
  }
  expect(Math.min(...seen)).toBeGreaterThanOrEqual(30);
  expect(seen.at(-1)).toBe(40);
});

it('첫 자료를 받지 못했으면 0곳 대신 불러오는 중으로 보인다', () => {
  render(<HomeContent initialStats={{}} />);
  expect(screen.queryByText('예약 가능')).toBeNull();
});
