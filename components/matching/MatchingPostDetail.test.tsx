import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { ApplicationStatus, MatchPost } from '@/lib/constants/matching';

let post: Partial<MatchPost>;

vi.mock('@/lib/hooks/useMatchingPost', () => ({ useMatchingPost: () => ({ post, isLoading: false, error: null, mutate: async () => {} }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }) }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (neo: string) => neo, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));
vi.mock('@/components/auth/LoginPrompt', () => ({ default: () => null }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('@/components/profile/ProfileGate', () => ({ default: ({ children }: { children: React.ReactNode }) => children }));

import MatchingPostDetail from './MatchingPostDetail';

const show = (my_application_status: ApplicationStatus | null, extra: Partial<MatchPost> = {}) => {
  post = { ...post, my_application_status, has_applied: my_application_status !== null, ...extra };
  render(<MatchingPostDetail id="p" />);
};
const WAITING = '작성자가 수락하면 매칭이 성사됩니다.';
const LOCKED = '신청이 수락되면 작성자의 연락처가 공개됩니다.';

beforeEach(() => {
  post = {
    id: 'p', author_id: 'author', author_name: '작성자', title: '같이 쳐요', description: null, court_name: '코트', district: '중구',
    play_date: '2099-01-10', play_time_start: '10:00', play_time_end: null, match_type: 'singles', max_participants: 2, accepted_count: 0,
    status: 'open', contact_type: null, contact_info: null, applications: undefined,
  };
});

it('대기 중이면 수락을 기다린다고 알린다', () => {
  show('pending');
  expect(screen.getByText('이미 신청하셨습니다')).toBeTruthy();
  expect(screen.getByText(WAITING)).toBeTruthy();
  expect(screen.getByText(LOCKED)).toBeTruthy();
  expect(screen.getByRole('button', { name: '신청 취소' })).toBeTruthy();
});

it('수락되면 결과와 연락 방법을 알린다', () => {
  show('accepted', { contact_type: 'kakao', contact_info: 'my-id', status: 'closed' });
  expect(screen.getByText('신청이 수락되었습니다')).toBeTruthy();
  expect(screen.getByText('위 연락처로 작성자에게 연락해 보세요.')).toBeTruthy();
  expect(screen.queryByText(WAITING)).toBeNull();
  expect(screen.getByRole('button', { name: '신청 취소' })).toBeTruthy();
});

it('수락됐지만 연락처가 없으면 없다고 알린다', () => {
  show('accepted');
  expect(screen.getByText('작성자가 아직 연락처를 남기지 않았습니다.')).toBeTruthy();
  expect(screen.queryByText(LOCKED)).toBeNull();
});

it('거절되면 기다리게 하지 않는다', () => {
  show('rejected');
  expect(screen.getByText('신청이 거절되었습니다')).toBeTruthy();
  expect(screen.queryByText(WAITING)).toBeNull();
  expect(screen.queryByText(LOCKED)).toBeNull();
  expect(screen.getByRole('button', { name: '신청 기록 삭제' })).toBeTruthy();
});

it.each([
  ['취소된 글', { status: 'cancelled' }, '작성자가 모집을 취소했습니다.'],
  ['완료된 글', { status: 'completed' }, '이미 끝난 모집입니다.'],
  ['날짜가 지난 글', { play_date: '2020-01-10' }, '이미 끝난 모집입니다.'],
] as [string, Partial<MatchPost>, string][])('%s에서는 수락을 기다리라고 하지 않는다', (_, extra, text) => {
  show('pending', extra);
  expect(screen.getByText(text)).toBeTruthy();
  expect(screen.queryByText(WAITING)).toBeNull();
  expect(screen.queryByText(LOCKED)).toBeNull();
});

it('수락된 뒤 글이 취소되면 취소를 알린다', () => {
  show('accepted', { status: 'cancelled', contact_type: 'kakao', contact_info: 'my-id' });
  expect(screen.getByText('신청이 수락되었습니다')).toBeTruthy();
  expect(screen.getByText('작성자가 모집을 취소했습니다.')).toBeTruthy();
});

it('신청하지 않았으면 신청할 수 있다', () => {
  show(null);
  expect(screen.getByRole('button', { name: '신청하기' })).toBeTruthy();
});

it('경기 취소는 확인한 뒤에만 보낸다', async () => {
  const fetchMock = vi.fn(async () => new Response('{}'));
  vi.stubGlobal('fetch', fetchMock);
  const confirmMock = vi.fn(() => false);
  vi.stubGlobal('confirm', confirmMock);
  show(null, { author_id: 'me', accepted_count: 1, applications: [] });
  fireEvent.click(screen.getByRole('button', { name: '경기 취소' }));
  expect(confirmMock).toHaveBeenCalledWith(expect.stringContaining('알림'));
  expect(fetchMock).not.toHaveBeenCalled();
  confirmMock.mockReturnValue(true);
  fireEvent.click(screen.getByRole('button', { name: '경기 취소' }));
  expect(fetchMock).toHaveBeenCalledTimes(1);
  await screen.findByRole('button', { name: '경기 취소' });
  vi.unstubAllGlobals();
});

it('경기 완료도 되돌릴 수 없다고 알리고 확인한 뒤에만 보낸다', async () => {
  const fetchMock = vi.fn(async () => new Response('{}'));
  vi.stubGlobal('fetch', fetchMock);
  const confirmMock = vi.fn(() => false);
  vi.stubGlobal('confirm', confirmMock);
  show(null, { author_id: 'me', accepted_count: 1, applications: [] });
  fireEvent.click(screen.getByRole('button', { name: '경기 완료' }));
  expect(confirmMock).toHaveBeenCalledWith(expect.stringContaining('되돌릴 수 없'));
  expect(fetchMock).not.toHaveBeenCalled();
  confirmMock.mockReturnValue(true);
  fireEvent.click(screen.getByRole('button', { name: '경기 완료' }));
  expect(fetchMock).toHaveBeenCalledTimes(1);
  await screen.findByRole('button', { name: '경기 완료' });
  vi.unstubAllGlobals();
});
