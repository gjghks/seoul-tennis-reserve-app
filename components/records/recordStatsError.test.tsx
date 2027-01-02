import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { User } from '@supabase/supabase-js';
import { SWRConfig } from 'swr';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, min: string) => min, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));
vi.mock('@/contexts/SeasonalContext', () => ({ useSeason: () => ({ season: 'default' }) }));
vi.mock('@/lib/hooks/useInView', () => ({ useInView: () => ({ ref: () => {}, inView: true }) }));
vi.mock('@/lib/hooks/useCountUp', () => ({ useCountUp: (n: number) => n }));
vi.mock('@/components/records/OpponentHistory', () => ({ default: () => null }));
vi.mock('@/components/records/SkillProgressChart', () => ({ default: () => null }));

import RecordsPromoCard from '@/components/home/RecordsPromoCard';
import RecordStats from './RecordStats';

const stats = (total: number) => ({
  total_matches: total, wins: total, losses: 0, draws: 0, win_rate: 100, avg_cost: null, recent_form: [],
  by_match_type: {}, monthly_activity: [], opponents: [], win_rate_trend: [], current_streak: null, most_played_court: null,
});
const fetchMock = vi.fn();
beforeEach(() => vi.stubGlobal('fetch', fetchMock.mockReset()));
afterEach(() => vi.unstubAllGlobals());

const VIEWS = [
  ['홈 카드', () => <RecordsPromoCard user={{ id: 'me' } as User} authLoading={false} />, '7경기'],
  ['기록 화면', () => <RecordStats />, '7전'],
] as const;
const show = (view: React.ReactNode) =>
  render(<SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0, shouldRetryOnError: false }}>{view}</SWRConfig>);

it.each(VIEWS)('%s: 통계를 받지 못하면 기록이 없다고 하지 않고 다시 시도하게 한다', async (_, view, loaded) => {
  fetchMock.mockImplementation(async () => Response.json({}, { status: 500 }));
  show(view());
  expect((await screen.findByRole('alert')).textContent).toContain('불러오지 못했습니다');
  expect(screen.queryByText(/아직 기록된 경기가 없습니다/)).toBeNull();

  let finish = (_: Response) => {};
  fetchMock.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  await screen.findByRole('button', { name: '다시 시도 중' });
  finish(Response.json({ stats: stats(7) }));
  await screen.findByText((text, el) => el?.textContent === loaded && text !== '');
  expect(screen.queryByRole('alert')).toBeNull();
});

it('기록이 정말 없을 때만 첫 경기를 기록하라고 한다', async () => {
  fetchMock.mockImplementation(async () => Response.json({ stats: stats(0) }));
  show(VIEWS[0][1]());
  await waitFor(() => expect(screen.getByText(/아직 기록된 경기가 없습니다/)).toBeTruthy());
});
