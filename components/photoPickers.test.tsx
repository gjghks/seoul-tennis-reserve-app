import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import RecordImageUploader from './records/RecordImageUploader';
import ReviewForm from './review/ReviewForm';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' }, loading: false }) }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('@/lib/cn', () => ({
  useThemeClass: () => (_neo: string, minimal: string) => minimal,
  cn: (...v: unknown[]) => v.filter(Boolean).join(' '),
}));

beforeEach(() => {
  URL.createObjectURL = () => 'blob:x';
  URL.revokeObjectURL = () => {};
});

const choose = (container: HTMLElement) => {
  const big = new File(['x'], 'big.jpg', { type: 'image/jpeg' });
  Object.defineProperty(big, 'size', { value: 21 * 1024 * 1024 });
  const files = [big, new File(['x'], 'ok.jpg', { type: 'image/jpeg' })];
  fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files } });
};

it('tells a member which record photo was left out when another one was fine', async () => {
  const onError = vi.fn();
  const { container } = render(<RecordImageUploader labelClass="" userId="me" onErrorChange={onError} onUploadProgressChange={vi.fn()} />);
  choose(container);
  await waitFor(() => expect(screen.getAllByRole('img')).toHaveLength(1));
  expect(onError).toHaveBeenLastCalledWith('20MB가 넘어 넣지 못했습니다: big.jpg');
});

it('does the same for a review', async () => {
  const { container } = render(<ReviewForm courtId="S1" courtName="코트" district="중구" placeName="코트" onReviewAdded={vi.fn()} />);
  choose(container);
  expect(await screen.findByText('20MB가 넘어 넣지 못했습니다: big.jpg')).toBeInTheDocument();
});
