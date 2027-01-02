import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

const push = vi.fn();
let userId = 'seller';
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, back: vi.fn() }) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: userId } }) }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('@/lib/cn', () => ({
  useThemeClass: () => (_neo: string, minimal: string) => minimal,
  cn: (...v: unknown[]) => v.filter(Boolean).join(' '),
}));
vi.mock('@/lib/hooks/useTransferInterest', () => ({ useTransferInterest: () => ({ myInterest: null, interests: [] }) }));
const transfer = {
  id: 't1', seller_id: 'seller', seller_name: '판매자', status: 'expired', title: '제목', district: '중구',
  court_name: '코트', original_price: 1000, asking_price: 1000, is_free: false, play_date: '2026-12-01', play_time_start: '10:00', created_at: '2026-11-01T00:00:00Z',
};
const mutateCache = vi.fn();
vi.mock('swr', () => ({ useSWRConfig: () => ({ mutate: mutateCache }), default: () => ({ data: { transfer }, isLoading: false, mutate: vi.fn() }) }));

afterEach(() => { vi.unstubAllGlobals(); push.mockClear(); userId = 'seller'; });

it('lets the seller delete a transfer post in any status', async () => {
  const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ success: true }) });
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('confirm', () => true);
  const { default: TransferDetail } = await import('@/components/transfers/TransferDetail');
  render(<TransferDetail id="t1" />);
  fireEvent.click(screen.getByRole('button', { name: '삭제하기' }));
  await waitFor(() => expect(push).toHaveBeenCalledWith('/transfers'));
  expect(mutateCache.mock.calls[0][0]('/api/transfers?limit=1')).toBe(true);
  expect(fetchMock).toHaveBeenCalledWith('/api/transfers/t1', { method: 'DELETE' });
});

it('hides the delete button from everyone else', async () => {
  userId = 'buyer';
  const { default: TransferDetail } = await import('@/components/transfers/TransferDetail');
  render(<TransferDetail id="t1" />);
  expect(screen.queryByRole('button', { name: '삭제하기' })).toBeNull();
});

it('shows the ladder nickname, never the social login name', async () => {
  const { default: RankCard } = await import('@/components/ladder/RankCard');
  render(<RankCard player={{ user_id: 'a', nickname: '스매시', full_name: '홍길동', elo: 1300, matches_played: 9, is_provisional: true, rank: 4 } as never} />);
  expect(screen.getByText('스매시')).toBeInTheDocument();
  expect(screen.queryByText('홍길동')).toBeNull();
});
