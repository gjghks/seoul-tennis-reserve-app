import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SWRConfig, useSWRConfig } from 'swr';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let user: { id: string } | null = { id: 'me' };
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }), useParams: () => ({ id: 'x' }), usePathname: () => '/records/x' }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (neo: string) => neo, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user, loading: false }) }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('@/contexts/ThemeContext', () => ({ useTheme: () => ({ isNeoBrutalism: true }) }));
vi.mock('@/contexts/SeasonalContext', () => ({ useSeason: () => ({ season: 'default' }) }));
vi.mock('@/components/profile/ProfileGate', () => ({ default: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('@/components/auth/LoginPrompt', () => ({ default: () => null }));
vi.mock('@/components/records/RecordDetail', () => ({ default: ({ record }: { record: { title: string } }) => <p>{record.title}</p> }));
vi.mock('@/components/records/RecordForm', () => ({ default: ({ initialData }: { initialData: { title: string } }) => <p>{initialData.title}</p> }));
vi.mock('react-simple-pull-to-refresh', () => ({ default: ({ children }: { children: React.ReactNode }) => children }));

import RecordPage from '@/app/records/[id]/page';
import EditRecordPage from '@/app/records/[id]/edit/page';
import LadderPromoCard from '@/components/home/LadderPromoCard';
import LadderContent from '@/components/ladder/LadderContent';
import MatchingPostDetail from '@/components/matching/MatchingPostDetail';
import TransferDetail from '@/components/transfers/TransferDetail';

const common = { id: 'x', title: '내 글', district: '중구', court_name: '코트', play_date: '2999-01-10', play_time_start: '10:00', created_at: '2026-12-01T00:00:00Z' };
const post = { ...common, author_id: 'a', author_name: '작성자', status: 'open', match_type: 'singles', accepted_count: 0, max_participants: 1 };
const transfer = { ...common, seller_id: 'a', seller_name: '판매자', status: 'available', original_price: 0, asking_price: 0 };
const DETAILS = [
  ['매칭', () => <MatchingPostDetail id="x" />, '/api/matching/x', { post }],
  ['양도', () => <TransferDetail id="x" />, '/api/transfers/x', { transfer }],
  ['경기 기록', () => <RecordPage />, '/api/records/x', { record: common }],
  ['기록 수정', () => <EditRecordPage />, '/api/records/x', { record: common }],
] as const;

type Answer = { status: number; body: object };
const answers = new Map<string, Answer>();
const ok = (body: object): Answer => ({ status: 200, body });
const fail = (status = 500): Answer => ({ status, body: { error: '서버 글' } });
const fetchMock = vi.fn(async (url: string) => {
  const { status, body } = answers.get(url.split('?')[0]) ?? ok({});
  return { ok: status < 400, status, json: async () => body };
});
const Refresh = () => {
  const { mutate } = useSWRConfig();
  return <button type="button" onClick={() => { mutate(() => true).catch(() => {}); }}>모두 새로고침</button>;
};
const show = (screenOf: () => React.ReactNode) =>
  render(<SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0, shouldRetryOnError: false }}><Refresh />{screenOf()}</SWRConfig>);
const refresh = () => act(async () => { fireEvent.click(screen.getByRole('button', { name: '모두 새로고침' })); });

beforeEach(() => {
  user = { id: 'me' };
  answers.clear();
  answers.set('/api/transfers/x/interest', ok({ myInterest: null, interests: [], isSeller: false }));
  fetchMock.mockClear();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

it.each(DETAILS)('%s: 서버 오류를 없다고 하지 않고, 다시 시도하면 보인다', async (_, view, path, body) => {
  answers.set(path, fail());
  show(view);
  expect((await screen.findByRole('alert')).textContent).toContain('불러오지 못했습니다');
  expect(screen.queryByText(/찾을 수 없습니다/)).toBeNull();
  answers.set(path, ok(body));
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  expect(await screen.findByText('내 글')).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
});

it.each(DETAILS)('%s: 정말 없을 때만 없다고 한다', async (_, view, path) => {
  answers.set(path, fail(404));
  show(view);
  expect((await screen.findByRole('alert')).textContent).toContain('찾을 수 없습니다');
  expect(screen.queryByRole('button', { name: '다시 시도' })).toBeNull();
  expect(screen.getByRole('link', { name: '목록으로 돌아가기' })).toBeTruthy();
});

it.each(DETAILS)('%s: 새로고침에 실패해도 보던 내용을 남기고, 지워졌으면 없다고 한다', async (_, view, path, body) => {
  answers.set(path, ok(body));
  show(view);
  await screen.findByText('내 글');
  answers.set(path, fail());
  await refresh();
  expect(screen.getByText('내 글')).toBeTruthy();
  answers.set(path, fail(404));
  await refresh();
  await waitFor(() => expect(screen.queryByText('내 글')).toBeNull());
  expect(screen.getByRole('alert').textContent).toContain('찾을 수 없습니다');
});

it('로그아웃된 채 기록을 열면 로그인하고 돌아오게 한다', async () => {
  answers.set('/api/records/x', fail(401));
  show(() => <RecordPage />);
  expect((await screen.findByRole('alert')).textContent).toContain('로그인이 필요합니다');
  expect(screen.getByRole('link', { name: '로그인하기' }).getAttribute('href')).toBe('/login?redirect=%2Frecords%2Fx');
});

it('내 관심 표시를 받지 못하면 새로 표시하라고 하지 않는다', async () => {
  answers.set('/api/transfers/x', ok({ transfer }));
  answers.set('/api/transfers/x/interest', fail());
  show(() => <TransferDetail id="x" />);
  expect((await screen.findByRole('alert')).textContent).toContain('관심 표시를 불러오지 못했습니다');
  expect(screen.queryByRole('button', { name: /관심 있어요/ })).toBeNull();
  answers.set('/api/transfers/x/interest', ok({ myInterest: null, interests: [], isSeller: false }));
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  expect(await screen.findByRole('button', { name: /관심 있어요/ })).toBeTruthy();
});

it('판매자에게 관심 목록을 받지 못한 것을 0명이라고 하지 않는다', async () => {
  user = { id: 'a' };
  answers.set('/api/transfers/x', ok({ transfer }));
  answers.set('/api/transfers/x/interest', fail());
  show(() => <TransferDetail id="x" />);
  expect((await screen.findByRole('alert')).textContent).toContain('관심 표시를 불러오지 못했습니다');
  expect(screen.queryByText('0명')).toBeNull();
  expect(screen.queryByText('아직 관심 표시한 유저가 없습니다.')).toBeNull();
});

const ladder = { singles_elo: 1200, doubles_elo: 1200, singles_matches: 0, doubles_matches: 0, singles_peak_elo: 1200, doubles_peak_elo: 1200, ladder_opt_in: true };
it.each([
  ['래더 화면', () => <LadderContent />, '래더 시스템에 참여해보세요!', '나의 랭킹'],
  ['홈 카드', () => <LadderPromoCard user={{ id: 'me' } as never} authLoading={false} />, '래더에 참여하세요', '나의 래더 랭킹'],
])('%s: 내 래더 정보를 받지 못하면 참여하라고 하지 않는다', async (_, view, invite, mine) => {
  answers.set('/api/ladder', ok({ players: [], total: 0 }));
  answers.set('/api/ladder/profile', fail());
  show(view);
  expect(await screen.findByText(/내 래더 정보를 불러오지 못했습니다/)).toBeTruthy();
  expect(screen.queryByText(invite)).toBeNull();
  answers.set('/api/ladder/profile', ok({ profile: ladder }));
  fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  expect(await screen.findByText(mine)).toBeTruthy();
  expect(screen.queryByText(/내 래더 정보를 불러오지 못했습니다/)).toBeNull();
});

it('프로필이 아직 없는 회원에게는 그대로 참여를 권한다', async () => {
  answers.set('/api/ladder', ok({ players: [], total: 0 }));
  answers.set('/api/ladder/profile', ok({ profile: null }));
  show(() => <LadderContent />);
  expect(await screen.findByRole('button', { name: '지금 참여하기' })).toBeTruthy();
});

it('이미 참여한 회원의 래더 정보를 새로 받지 못하면 전에 받은 내용이라고 알린다', async () => {
  answers.set('/api/ladder', ok({ players: [], total: 0 }));
  answers.set('/api/ladder/profile', ok({ profile: ladder }));
  show(() => <LadderContent />);
  await screen.findByText('나의 랭킹');
  answers.set('/api/ladder/profile', fail());
  await refresh();
  expect(screen.getByText('나의 랭킹')).toBeTruthy();
  expect(screen.getByRole('alert').textContent).toContain('내 래더 정보를 새로고침하지 못했습니다');
});
