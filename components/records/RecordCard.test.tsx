import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { GameRecord } from '@/lib/constants/tennis';
import { formatPlayedAt } from '@/lib/utils/tennis';

const theme = vi.hoisted(() => ({ neo: true }));
vi.mock('@/contexts/ThemeContext', () => ({ useTheme: () => ({ isNeoBrutalism: theme.neo }) }));

import RecordCard from './RecordCard';

const record = {
  id: 'r1', played_at: '2027-01-01T10:00:00+00:00', court_name: '1월 월드컵공원 테니스장 A면 (평일주간) 이용', district: '마포구',
  score: { sets: [{ my: 6, opp: 3 }] }, result: 'win', match_type: 'singles', opponent_name: 'instagram.com/seoul_tennis_king', duration_minutes: 90, cost: 10000, images: ['a'],
} as unknown as GameRecord;

it.each([[true], [false]])('긴 코트 이름과 상대 이름만 줄이고 날짜·시간·비용은 자르지 않는다 (기본 테마 %s)', (neo) => {
  theme.neo = neo;
  render(<RecordCard record={record} />);
  for (const text of [/월드컵공원/, record.opponent_name!]) {
    expect(screen.getByText(text).className).toMatch(/min-w-0.*truncate/);
  }
  const date = screen.getByText((_, el) => el?.tagName === 'SPAN' && el.textContent === `|${formatPlayedAt(record.played_at)}`);
  expect(date.className).toContain('shrink-0');
  expect(date.closest('.truncate')).toBeNull();
  for (const text of ['VS', '1시간 30분', '10,000원']) expect(screen.getByText(text).className).toContain('shrink-0');
});
