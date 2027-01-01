import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import MatchingPostDetail from './matching/MatchingPostDetail';
import TransferDetail from './transfers/TransferDetail';
import TransferForm from './transfers/TransferForm';
import NewMatchingPage from '@/app/matching/new/page';

let user: { id: string } | null;
let profile: { nickname: string | null; full_name: string } | null;
let profileError: Error | undefined;
const retry = vi.fn();
// SWR처럼 같은 객체를 돌려준다. 매번 새로 만들면 ProfileGate가 끝없이 다시 그려진다.
const tennis = { ntrp_rating: 3 };
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }), usePathname: () => '/matching' }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user, loading: false }) }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('@/lib/cn', () => ({
  useThemeClass: () => (_neo: string, minimal: string) => minimal,
  cn: (...v: unknown[]) => v.filter(Boolean).join(' '),
}));
vi.mock('@/components/auth/LoginPrompt', () => ({ default: () => null }));
vi.mock('@/lib/hooks/useUserProfile', () => ({ useUserProfile: () => ({ profile, error: profileError, mutate: retry, isLoading: false }) }));
vi.mock('@/lib/hooks/useTennisProfile', () => ({ useTennisProfile: () => ({ profile: tennis, mutate: vi.fn(), isLoading: false }) }));
vi.mock('@/lib/hooks/useTransferInterest', () => ({ useTransferInterest: () => ({ myInterest: null, interests: [] }) }));
const common = { title: '공유된 글', district: '중구', court_name: '코트', play_date: '2999-01-10', play_time_start: '10:00', created_at: '2026-12-01T00:00:00Z' };
vi.mock('@/lib/hooks/useMatchingPost', () => ({
  useMatchingPost: () => ({ post: { ...common, id: 'p', author_id: 'a', author_name: '작성자', status: 'open', match_type: 'singles', accepted_count: 0, max_participants: 1 }, mutate: vi.fn() }),
}));
vi.mock('swr', () => ({
  useSWRConfig: () => ({ mutate: vi.fn() }),
  default: () => ({ data: { transfer: { ...common, id: 't', seller_id: 'a', seller_name: '판매자', status: 'available', original_price: 0, asking_price: 0 } }, mutate: vi.fn() }),
}));

beforeEach(() => {
  user = { id: 'me' };
  profileError = undefined;
  profile = { nickname: null, full_name: '홍길동' };
});

const screens = [
  ['matching detail', () => <MatchingPostDetail id="p" />, '신청하기'],
  ['transfer detail', () => <TransferDetail id="t" />, '관심 있어요 💛'],
  ['new matching post', () => <NewMatchingPage />, /모집글 (등록|작성|올리기)|등록하기/],
  ['new transfer post', () => <TransferForm />, '양도글 등록'],
] as const;

it.each(screens)('%s asks for a nickname instead of the action', (_name, view, action) => {
  render(view());
  expect(screen.getByLabelText('닉네임')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: action })).toBeNull();
});

it.each(screens)('%s shows the action once a nickname is set', (_name, view, action) => {
  profile = { nickname: '스매시', full_name: '홍길동' };
  render(view());
  expect(screen.queryByLabelText('닉네임')).toBeNull();
  expect(screen.getByRole('button', { name: action })).toBeInTheDocument();
});

it.each(screens.slice(0, 2))('%s stays readable from a shared link without login', (_name, view) => {
  user = null;
  render(view());
  expect(screen.getByText('공유된 글')).toBeInTheDocument();
  expect(screen.queryByLabelText('닉네임')).toBeNull();
});

it('offers a retry, not the setup form, when the profile cannot be loaded', () => {
  profile = null;
  profileError = new Error('500');
  render(<MatchingPostDetail id="p" />);
  expect(screen.queryByLabelText('닉네임')).toBeNull();
  expect(screen.queryByRole('button', { name: '신청하기' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  expect(retry).toHaveBeenCalled();
});

it('keeps the typed nickname when the profile is reloaded without one', () => {
  const { rerender } = render(<MatchingPostDetail id="p" />);
  fireEvent.change(screen.getByLabelText('닉네임'), { target: { value: '스매시' } });
  profile = { nickname: null, full_name: '홍길동' };
  rerender(<MatchingPostDetail id="p" />);
  expect(screen.getByLabelText('닉네임')).toHaveValue('스매시');
});
