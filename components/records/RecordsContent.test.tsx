import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ loading: false }));
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(window.location.search) }));
vi.mock('react-simple-pull-to-refresh', () => ({ default: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, min: string) => min, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));
vi.mock('@/contexts/ThemeContext', () => ({ useTheme: () => ({ isNeoBrutalism: false }) }));
vi.mock('@/lib/hooks/useGameRecords', () => ({
  useGameRecords: ({ offset }: { offset: number }) => ({ records: m.loading ? [] : [{ id: `r${offset}` }], total: 45, isLoading: m.loading, isValidating: m.loading, mutate: vi.fn() }),
}));
vi.mock('@/components/records/RecordStats', () => ({ default: () => null }));
vi.mock('@/components/records/RecordCard', () => ({ default: ({ record }: { record: { id: string } }) => <p>{record.id}</p> }));

import RecordsContent from './RecordsContent';

const scroll = vi.fn();
beforeEach(() => {
  m.loading = false;
  scroll.mockReset();
  Element.prototype.scrollIntoView = scroll;
});
afterEach(() => window.history.replaceState(null, '', '/'));

it('쪽을 넘기면 불러오는 동안과 새 쪽이 온 뒤에 목록의 처음을 보여준다', () => {
  const { rerender } = render(<RecordsContent />);
  expect(scroll).not.toHaveBeenCalled();
  m.loading = true;
  fireEvent.click(screen.getByRole('button', { name: '다음' }));
  expect(scroll).toHaveBeenCalledTimes(1);
  m.loading = false;
  rerender(<RecordsContent />);
  expect(screen.getByText('r20')).toBeTruthy();
  expect(scroll).toHaveBeenCalledTimes(2);
  expect(scroll.mock.contexts[1]).toContainElement(screen.getByText('r20'));
  rerender(<RecordsContent />);
  expect(scroll).toHaveBeenCalledTimes(2);
});

it('기록을 보고 뒤로 오면 보던 쪽을 그대로 보여준다', () => {
  const { unmount } = render(<RecordsContent />);
  fireEvent.click(screen.getByRole('button', { name: '다음' }));
  expect(window.location.search).toBe('?page=2');
  unmount();
  render(<RecordsContent />);
  expect(screen.getByText('r20')).toBeTruthy();
});
