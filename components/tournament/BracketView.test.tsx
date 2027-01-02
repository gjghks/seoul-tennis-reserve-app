import { render } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { BracketMatch } from '@/lib/constants/tournament';

vi.mock('@/contexts/ThemeContext', () => ({ useTheme: () => ({ isNeoBrutalism: true }) }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (neo: string) => neo }));
vi.mock('@/lib/hooks/useInView', () => ({ useInView: () => ({ ref: { current: null }, inView: true }) }));
vi.mock('./MatchCard', () => ({ default: () => null }));
vi.mock('./BracketConnector', () => ({ default: ({ isWinnerPath }: { isWinnerPath: boolean }) => <g data-winner={isWinnerPath} /> }));

import BracketView from './BracketView';

const match = (id: string, round: number, number: number, players: [string, string], next: string | null) => ({
  id, round, match_number: number, participant1_id: players[0], participant2_id: players[1], winner_id: players[0],
  score: null, status: 'completed', next_match_id: next, court_number: null,
}) as BracketMatch;

it('우승자의 선을 마지막에 그려 다른 선이 덮지 않게 한다', () => {
  const { container } = render(
    <BracketView participants={[]} matches={[match('a', 1, 1, ['p1', 'p2'], 'f'), match('b', 1, 2, ['p3', 'p4'], 'f'), match('f', 2, 1, ['p1', 'p3'], null)]} />
  );
  expect([...container.querySelectorAll('[data-winner]')].map((g) => g.getAttribute('data-winner'))).toEqual(['false', 'true']);
});
