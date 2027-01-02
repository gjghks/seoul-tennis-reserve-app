import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import MatchingPostForm from './MatchingPostForm';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }) }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('@/lib/hooks/useRefreshLists', () => ({ useRefreshLists: () => vi.fn() }));
vi.mock('@/lib/cn', () => ({
  useThemeClass: () => (_neo: string, minimal: string) => minimal,
  cn: (...v: unknown[]) => v.filter(Boolean).join(' '),
}));

it('moves the end time along with the start time', () => {
  render(<MatchingPostForm />);
  fireEvent.change(screen.getByLabelText(/시작 시간/), { target: { value: '19:00' } });
  expect(screen.getByLabelText('종료 시간')).toHaveValue('21:00');
});

it('keeps an end time the member chose while the start is being corrected', () => {
  render(<MatchingPostForm />);
  const start = screen.getByLabelText(/시작 시간/);
  const end = screen.getByLabelText('종료 시간');
  fireEvent.change(end, { target: { value: '19:00' } });
  for (const value of ['17:00', '18:00']) {
    fireEvent.change(start, { target: { value } });
    expect(end).toHaveValue('19:00');
  }
  fireEvent.change(start, { target: { value: '20:00' } });
  expect(end).toHaveValue('22:00');
});

it('accepts no more description than the server does', () => {
  render(<MatchingPostForm />);
  expect(screen.getByLabelText('상세 설명')).toHaveAttribute('maxlength', '500');
});

it('accepts a cost that is not a multiple of 1,000 won', () => {
  render(<MatchingPostForm />);
  const cost = screen.getByPlaceholderText('예: 10000');
  fireEvent.change(cost, { target: { value: '7500' } });
  expect(cost).toBeValid();
});
