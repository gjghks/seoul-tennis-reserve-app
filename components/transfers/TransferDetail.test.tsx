import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { InterestStatus, TransferStatus } from '@/lib/constants/transfers';

let userId = 'seller';
let status: TransferStatus = 'available';
let interests: { id: string; buyer_name: string; status: InterestStatus; message: null; created_at: string }[] = [];
let mine: { id: string; status: InterestStatus; message: null } | null = null;
const refetch = vi.fn(async () => {});
const update = vi.fn(async () => {});
const withdraw = vi.fn(async () => {});
const toast = vi.fn();

vi.mock('swr', () => ({
  default: () => ({
    data: { transfer: { id: 't', seller_id: 'seller', seller_name: '판매자', court_name: '코트', district: '강남구', play_date: '2027-01-10', play_time_start: '10:00', play_time_end: null, asking_price: 0, original_price: 0, is_free: true, title: '양도', description: null, status, created_at: '2026-12-30T00:00:00Z' }, myInterestStatus: null },
    isLoading: false, mutate: refetch,
  }),
  useSWRConfig: () => ({ mutate: vi.fn(async () => {}) }),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }) }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (neo: string) => neo, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: userId } }) }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ showToast: toast }) }));
vi.mock('@/components/profile/ProfileGate', () => ({ default: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('@/lib/hooks/useTransferInterest', () => ({
  useTransferInterest: () => ({ myInterest: mine, interests, expressInterest: vi.fn(), withdrawInterest: withdraw, updateInterestStatus: update, mutate: vi.fn(async () => {}) }),
}));

import TransferDetail from './TransferDetail';

const interest = (id: string, s: InterestStatus) => ({ id, buyer_name: id, status: s, message: null, created_at: '2026-12-30T00:00:00Z' });
const buttons = (name: string) => screen.queryAllByRole('button', { name }).length;

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ now: new Date('2027-01-09T00:00:00Z'), toFake: ['Date'] });
  userId = 'seller';
  status = 'available';
  interests = [];
  mine = null;
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});

afterEach(() => { vi.useRealTimers(); });

it('lets the seller accept while nobody is accepted', () => {
  interests = [interest('a', 'pending'), interest('b', 'pending')];
  render(<TransferDetail id="t" />);
  expect([buttons('수락'), buttons('거절'), buttons('수락 취소')]).toEqual([2, 2, 0]);
});

it('offers no second acceptance once reserved, but can cancel the first and finish the deal', async () => {
  status = 'reserved';
  interests = [interest('a', 'accepted'), interest('b', 'pending')];
  render(<TransferDetail id="t" />);
  expect([buttons('수락'), buttons('거절'), buttons('수락 취소'), buttons('양도 완료 처리')]).toEqual([0, 1, 1, 1]);
  fireEvent.click(screen.getByRole('button', { name: '수락 취소' }));
  await waitFor(() => expect(update).toHaveBeenCalledWith('a', 'rejected'));
  await waitFor(() => expect(refetch).toHaveBeenCalled());
});

it('shows no controls on a finished transfer', () => {
  status = 'completed';
  interests = [interest('a', 'accepted'), interest('b', 'pending')];
  render(<TransferDetail id="t" />);
  expect([buttons('수락'), buttons('거절'), buttons('수락 취소'), buttons('양도 완료 처리')]).toEqual([0, 0, 0, 0]);
});

it('lets an accepted buyer withdraw and reloads the post so the contact disappears', async () => {
  userId = 'buyer';
  status = 'reserved';
  mine = { id: 'a', status: 'accepted', message: null };
  render(<TransferDetail id="t" />);
  fireEvent.click(screen.getByRole('button', { name: '철회' }));
  await waitFor(() => expect(withdraw).toHaveBeenCalled());
  await waitFor(() => expect(refetch).toHaveBeenCalled());
  expect(vi.mocked(window.confirm).mock.calls[0][0]).toContain('연락처');
});

it('reloads after a failed decision and shows the reason', async () => {
  interests = [interest('a', 'pending')];
  update.mockRejectedValueOnce(new Error('이미 처리된 관심 표시입니다.'));
  render(<TransferDetail id="t" />);
  fireEvent.click(screen.getByRole('button', { name: '수락' }));
  await waitFor(() => expect(toast).toHaveBeenCalledWith('이미 처리된 관심 표시입니다.', 'error'));
  await waitFor(() => expect(refetch).toHaveBeenCalled());
});

it('tells other visitors that the court is reserved', () => {
  userId = 'other';
  status = 'reserved';
  render(<TransferDetail id="t" />);
  expect(screen.getByText('다른 분과 거래 중인 글입니다.')).toBeInTheDocument();
});

it('does not cancel the whole deal without confirmation, and points to the way to pick someone else', () => {
  status = 'reserved';
  const fetchMock = vi.spyOn(globalThis, 'fetch');
  const confirm = vi.mocked(window.confirm).mockReturnValue(false);
  render(<TransferDetail id="t" />);
  fireEvent.click(screen.getByRole('button', { name: '거래 취소' }));
  expect(confirm.mock.calls[0][0]).toContain('수락 취소');
  expect(fetchMock).not.toHaveBeenCalled();
});

it('does not promise a new choice when an accepted buyer clears a finished transfer', () => {
  userId = 'buyer';
  status = 'completed';
  mine = { id: 'a', status: 'accepted', message: null };
  render(<TransferDetail id="t" />);
  fireEvent.click(screen.getByRole('button', { name: '철회' }));
  expect(vi.mocked(window.confirm).mock.calls[0][0]).not.toContain('다른 분');
});

it.each([
  ['reserved', true],
  ['available', false],
  ['completed', false],
] as const)('%s 글을 지울 때 수락한 분께 알림이 가는지 알린다', (s, mentioned) => {
  status = s;
  const confirm = vi.mocked(window.confirm).mockReturnValue(false);
  render(<TransferDetail id="t" />);
  fireEvent.click(screen.getByRole('button', { name: '삭제하기' }));
  expect(String(confirm.mock.calls[0][0]).includes('수락한 분')).toBe(mentioned);
});

it.each(['seller', 'buyer'])('%s에게 양도를 금지하는 코트가 많다고 알린다', (who) => {
  userId = who;
  render(<TransferDetail id="t" />);
  expect(screen.getByRole('note')).toHaveTextContent('예약 양도를 금지');
});

it.each([
  ['reserved', '다른 분과 거래 중인 글입니다.', true],
  ['completed', '거래가 완료된 글입니다.', false],
  ['cancelled', '취소된 글입니다.', false],
  ['expired', '기간이 만료된 글입니다.', false],
] as const)('기다리던 구매자에게 %s 글의 결과를 알린다', (s, notice, stillWaiting) => {
  userId = 'buyer';
  status = s;
  mine = { id: 'b', status: 'pending', message: null };
  render(<TransferDetail id="t" />);
  expect(screen.getByText(notice)).toBeInTheDocument();
  expect(screen.queryByText('승인 대기') !== null).toBe(stillWaiting);
});

it('거래가 진행 중이면 기다리는 구매자에게 승인 대기만 보여준다', () => {
  userId = 'buyer';
  mine = { id: 'b', status: 'pending', message: null };
  render(<TransferDetail id="t" />);
  expect(screen.getByText('승인 대기')).toBeInTheDocument();
  expect(screen.queryByText(/글입니다/)).toBeNull();
});

it.each([
  ['cancelled', true],
  ['reserved', false],
  ['completed', false],
] as const)('수락된 구매자에게 %s 글의 결과를 알린다', (s, cancelled) => {
  userId = 'buyer';
  status = s;
  mine = { id: 'a', status: 'accepted', message: null };
  render(<TransferDetail id="t" />);
  expect(screen.queryByText('판매자가 양도를 취소했습니다.') !== null).toBe(cancelled);
  expect(screen.queryByText('승인됨') === null).toBe(cancelled);
});

it.each([
  ['2027-01-10T00:59:00Z', true],
  ['2027-01-10T01:00:00Z', false],
])('10:00 경기: %s에 관심 표시를 받는지', (now, open) => {
  vi.setSystemTime(new Date(now));
  userId = 'buyer';
  render(<TransferDetail id="t" />);
  expect(buttons('관심 있어요 💛')).toBe(open ? 1 : 0);
  expect(screen.queryByText('기간이 만료된 글입니다.') === null).toBe(open);
});

it('이미 시작한 글도 판매자는 거래를 끝낼 수 있다', () => {
  vi.setSystemTime(new Date('2027-01-10T02:00:00Z'));
  interests = [interest('a', 'pending')];
  render(<TransferDetail id="t" />);
  expect([buttons('수락'), buttons('양도 완료 처리')]).toEqual([1, 1]);
});
