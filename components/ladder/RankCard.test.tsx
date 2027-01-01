import { render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

const theme = vi.hoisted(() => ({ neo: true }));
vi.mock('@/contexts/ThemeContext', () => ({ useTheme: () => ({ isNeoBrutalism: theme.neo }) }));

import RankCard from './RankCard';

const player = { user_id: 'me', nickname: '나래', elo: 1300, matches_played: 20, peak_elo: 1350, is_provisional: false, rank: 4 };
beforeEach(() => { theme.neo = true; });

// 같은 성격의 클래스가 둘이면 어느 색이 이길지 CSS 순서에 달려 강조가 보이지 않는다.
it.each([[true], [false]])('내 카드는 배경과 테두리 색이 하나씩이고 글자로도 구분된다 (기본 테마 %s)', (neo) => {
  theme.neo = neo;
  const { container, rerender } = render(<RankCard player={player} isCurrentUser />);
  const classes = (container.firstElementChild as HTMLElement).className.split(/\s+/);
  expect(classes.filter((c) => c.startsWith('bg-'))).toEqual([neo ? 'bg-[#facc15]' : 'bg-yellow-50']);
  expect(classes.filter((c) => c.startsWith('dark:bg-')).length).toBeLessThanOrEqual(1);
  expect(classes.filter((c) => /^border-(black|gray|yellow)/.test(c))).toHaveLength(1);
  expect(screen.getByText('나')).toBeTruthy();
  // 노란 배경은 어두운 화면에서도 노란색이므로 밝은 글자를 쓰지 않는다.
  if (neo) expect(container.innerHTML).not.toContain('dark:text-slate');
  // 등급 색은 흰 바탕에서 읽기 어려워 점에만 쓴다.
  expect(screen.getByText('중급').style.color).toBe('');

  rerender(<RankCard player={player} />);
  expect(screen.queryByText('나')).toBeNull();
  expect((container.firstElementChild as HTMLElement).className).toContain('bg-white');
});
