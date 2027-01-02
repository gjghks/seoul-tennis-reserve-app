import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

const stats = vi.hoisted(() => ({
  total_matches: 4, wins: 1, losses: 3, draws: 0, win_rate: 25, avg_cost: 0 as number | null, recent_form: [],
  by_match_type: { singles: { total: 1, wins: 0 }, mixed_doubles: { total: 3, wins: 1 } },
  monthly_activity: [], opponents: [], win_rate_trend: [], current_streak: null, most_played_court: null,
}));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, min: string) => min, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));
vi.mock('@/lib/hooks/useRecordStats', () => ({ useRecordStats: () => ({ stats, isLoading: false }) }));
vi.mock('@/lib/hooks/useInView', () => ({ useInView: () => ({ ref: () => {}, inView: true }) }));
vi.mock('@/lib/hooks/useCountUp', () => ({ useCountUp: (n: number) => n }));
vi.mock('@/components/records/OpponentHistory', () => ({ default: () => null }));
vi.mock('@/components/records/SkillProgressChart', () => ({ default: () => null }));

import RecordStats from './RecordStats';

it.each([['0승 / 1전 (0%)', '0%'], ['1승 / 3전 (33%)', '33%']])('경기 유형의 막대는 옆에 적힌 승률과 같다: %s', (text, width) => {
  render(<RecordStats />);
  const row = screen.getByText(text).parentElement!.parentElement!;
  expect(row.querySelector<HTMLElement>('.bg-green-500')!.style.width).toBe(width);
});

it.each([[0, '무료'], [null, '-'], [15000, '15,000원']])('평균 비용 %s은 %s로 보여준다', (cost, text) => {
  stats.avg_cost = cost;
  render(<RecordStats />);
  expect(screen.getByText('평균 비용').parentElement!.textContent).toBe(`평균 비용${text}`);
});
