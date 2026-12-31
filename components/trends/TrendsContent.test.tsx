import { render } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

vi.mock('swr', () => ({
  default: (key: string) => ({
    isLoading: false,
    mutate: vi.fn(),
    data: key.includes('heatmap')
      ? { basis: 'notOpen', heatmap: {}, hasData: true, insights: { bestTimeToBook: { day: '월', timeSlot: 'morning', avgRate: 1 }, worstTimeToBook: { day: '화', timeSlot: 'night', avgRate: 2 }, weekdayAvg: 1, weekendAvg: 2 } }
      : { basis: 'full', hasHistory: true, dailyTrends: ['2027-01-01', '2027-01-02'].map((day) => ({ day, booking_rate: 30 })) },
  }),
}));
vi.mock('@/contexts/ThemeContext', () => ({ useTheme: () => ({ isNeoBrutalism: false }) }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, minimal: string) => minimal }));
vi.mock('@/lib/hooks/useInView', () => ({ useInView: () => ({ ref: () => {}, inView: true }) }));
vi.mock('react-simple-pull-to-refresh', () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

import TrendsContent from './TrendsContent';

it('차트마다 자기 계산 방식에 맞는 설명을 보여준다', () => {
  render(<TrendsContent />);
  const text = document.body.textContent ?? '';
  const [heatmap, daily] = [text.indexOf('요일별 접수 현황'), text.indexOf('일별 추이')];
  expect(text.slice(heatmap, daily)).toContain('경쟁률과는 다릅니다');
  expect(text.slice(daily)).toContain('마감된 비율입니다');
  expect(text.slice(daily)).not.toContain('경쟁률과는 다릅니다');
});
