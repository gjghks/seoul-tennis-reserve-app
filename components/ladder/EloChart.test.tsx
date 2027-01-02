import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { EloHistoryEntry } from '@/lib/constants/ladder';

vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, min: string) => min, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));

import EloChart from './EloChart';

// 기록은 최근 것부터 온다.
it.each([
  [[800, 800, 800], '유지 중 →'],
  [[1210, 1200], '상승 중 ↑'],
  [[1190, 1200], '하락 중 ↓'],
])('점수 %j는 %s', async (latestFirst, label) => {
  render(<EloChart history={latestFirst.map((elo_after) => ({ elo_after }) as EloHistoryEntry)} />);
  expect((await screen.findByText(/중 [↑↓→]/)).textContent).toBe(label);
});

it('경기가 하나면 추이를 적지 않는다', async () => {
  render(<EloChart history={[{ elo_after: 1200 } as EloHistoryEntry]} />);
  await screen.findByText('1200');
  expect(screen.queryByText(/중 [↑↓→]/)).toBeNull();
});
