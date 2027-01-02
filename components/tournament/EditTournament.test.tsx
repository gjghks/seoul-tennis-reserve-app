import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import ClearMemberData from '@/contexts/ClearMemberData';
import EditTournament from './EditTournament';

const auth = vi.hoisted(() => ({ user: { id: 'me' } as { id: string } | null }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }) }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, minimal: string) => minimal, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: auth.user, loading: false }) }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));

vi.mock('@/lib/signOutCleanup', () => ({ reloadPage: vi.fn() }));

const fetchMock = vi.fn();
const saved = (title: string, updated_at: string) => Response.json({
  tournament: { id: 't', title, match_type: 'singles', scoring_format: 'games_6', max_participants: 8, play_date: '2099-01-10', updated_at },
  participants: [], matches: [], share_token: null,
});
const loaded = async () => (auth.user ? saved('신년 대회', 'v1') : Response.json({ error: 'x' }, { status: 401 }));
const provider = () => new Map();
const page = () => (
  <SWRConfig value={{ provider, dedupingInterval: 0, shouldRetryOnError: false }}><ClearMemberData /><EditTournament id="t" /></SWRConfig>
);

beforeEach(() => {
  auth.user = { id: 'me' };
  vi.stubGlobal('fetch', fetchMock.mockReset().mockImplementation(loaded));
});
afterEach(() => vi.unstubAllGlobals());

it('고치는 중에 로그인이 풀려도 쓰던 내용이 남고, 다시 로그인해도 그대로다', async () => {
  const { rerender } = render(page());
  fireEvent.change(await screen.findByDisplayValue('신년 대회'), { target: { value: '고친 이름' } });
  for (const user of [null, { id: 'me' }]) {
    const calls = fetchMock.mock.calls.length;
    auth.user = user;
    rerender(page());
    await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThan(calls));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.getByDisplayValue('고친 이름')).toBeTruthy();
    expect(screen.queryAllByText(/로그인이 풀렸습니다/)).toHaveLength(user ? 0 : 1);
  }
});

it('로그인하지 않고 열면 로그인 링크를 보여준다', () => {
  auth.user = null;
  render(page());
  expect(screen.getByRole('link', { name: '로그인하기' }).getAttribute('href')).toBe('/login?redirect=%2Ftournaments%2Ft%2Fedit');
  expect(fetchMock).not.toHaveBeenCalled();
});

it('불러오지 못하면 다시 시도할 수 있다', async () => {
  fetchMock.mockImplementation(async () => Response.json({ error: '서버 오류가 발생했습니다.' }, { status: 500 }));
  render(page());
  const retry = await screen.findByRole('button', { name: '다시 시도' });
  fetchMock.mockImplementation(loaded);
  fireEvent.click(retry);
  await screen.findByDisplayValue('신년 대회');
});

it('다른 기기에서 먼저 고쳤으면 새로 받은 내용으로 다시 연다', async () => {
  const { container } = render(page());
  await screen.findByDisplayValue('신년 대회');
  fetchMock.mockImplementation(async (_: string, init?: RequestInit) => (init?.method === 'PUT'
    ? Response.json({ error: '먼저 바뀌었습니다.', code: 'stale' }, { status: 409 })
    : saved('새 이름', 'v2')));
  fireEvent.submit(container.querySelector('form')!);
  await screen.findByDisplayValue('새 이름');
});
