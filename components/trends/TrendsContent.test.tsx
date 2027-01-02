import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

const observed = vi.hoisted(() => [] as (HTMLElement | null)[]);
const swr = vi.hoisted(() => ({ days: ['2027-01-01', '2027-01-02'], error: undefined as Error | undefined, mutate: vi.fn() }));
vi.mock('swr', () => ({
  default: (key: string) => ({
    isLoading: false,
    mutate: () => swr.mutate(key),
    error: swr.error,
    data: swr.error ? undefined : key.includes('heatmap')
      ? { basis: 'notOpen', heatmap: {}, hasData: true, insights: { bestTimeToBook: { day: '월', timeSlot: 'morning', avgRate: 1 }, worstTimeToBook: { day: '화', timeSlot: 'night', avgRate: 2 }, weekdayAvg: 1, weekendAvg: 2 } }
      : { basis: 'full', hasHistory: true, dailyTrends: swr.days.map((day) => ({ day, booking_rate: 30 })) },
  }),
}));
vi.mock('@/contexts/ThemeContext', () => ({ useTheme: () => ({ isNeoBrutalism: false }) }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, minimal: string) => minimal }));
vi.mock('@/lib/hooks/useInView', () => ({ useInView: () => ({ ref: (el: HTMLElement | null) => { observed.push(el); }, inView: true }) }));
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

it('불러오지 못했을 때 다시 시도를 누르면 자료를 다시 받는다', () => {
  swr.error = new Error('down');
  render(<TrendsContent />);
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  expect(swr.mutate.mock.calls.flat()).toEqual(['/api/trends?days=7', '/api/trends?analysis=heatmap&days=7']);
  swr.error = undefined;
});

it('일별 추이는 가장 최근 날이 보이게 열리고, 막대가 모두 같은 높이에서 시작한다', () => {
  swr.days = Array.from({ length: 30 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`);
  const width = vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(732);
  render(<TrendsContent />);
  const box = screen.getByText('12/1').closest('.overflow-x-auto')!;
  expect(box.scrollLeft).toBe(732);
  expect(box.innerHTML).not.toContain('min-w-[400px]');
  const bars = Array.from(box.querySelectorAll('.anim-bar-y'));
  expect(bars).toHaveLength(30);
  expect(bars.every((bar) => bar.nextElementSibling)).toBe(true);
  width.mockRestore();
});

it('막대를 그릴 때를 옆으로 밀리지 않는 요소로 정한다', () => {
  // 밀리는 상자 안쪽을 지켜보면, 최근 날로 밀어 둔 휴대폰에서는 화면 밖이라 막대가 그려지지 않는다.
  observed.length = 0;
  render(<TrendsContent />);
  const targets = observed.filter((el) => el !== null);
  expect(targets.some((el) => el.textContent?.includes('12/1'))).toBe(true);
  expect(targets.filter((el) => el.parentElement?.closest('.overflow-x-auto'))).toEqual([]);
});

it('요일별 표는 좁은 휴대폰에서도 일요일까지 보이게 최소 너비를 두지 않는다', () => {
  render(<TrendsContent />);
  const box = screen.getByText('일').closest('.overflow-x-auto')!;
  expect(box.innerHTML).not.toContain('min-w-[');
});
