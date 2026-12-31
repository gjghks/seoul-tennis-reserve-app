import { render } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ basis: 'full' }));
vi.mock('swr', () => ({ default: () => ({ data: { basis: m.basis, dailyTrends: [], hasHistory: false, hasData: false, insights: null }, isLoading: false, mutate: vi.fn() }) }));
vi.mock('@/contexts/ThemeContext', () => ({ useTheme: () => ({ isNeoBrutalism: false }) }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, minimal: string) => minimal }));
vi.mock('react-simple-pull-to-refresh', () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

import TrendsContent from './TrendsContent';

it.each([['full', '마감된 비율입니다'], ['notOpen', '경쟁률과는 다릅니다']])('비율의 뜻을 계산 방식에 맞게 설명한다: %s', (basis, text) => {
  m.basis = basis;
  render(<TrendsContent />);
  expect(document.body.textContent).toContain(text);
});
