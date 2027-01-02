import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import TransfersContent from '@/components/transfers/TransfersContent';
import MatchingContent from './MatchingContent';

let user: { id: string } | null;
let authLoading = false;
vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams(window.location.search) }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (neo: string) => neo, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user, loading: authLoading }) }));
vi.mock('@/components/profile/ProfileGate', () => ({ default: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('@/components/ui/Skeleton', () => ({ default: () => null }));

const fetchMock = vi.fn();
beforeEach(() => {
  user = { id: 'me' };
  authLoading = false;
  vi.stubGlobal('fetch', fetchMock.mockReset().mockImplementation(async () => Response.json({ posts: [], transfers: [], total: 0 })));
});
afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

const open = (Content: () => React.ReactNode, query: string) => {
  window.history.replaceState(null, '', `/${query}`);
  render(<SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}><Content /></SWRConfig>);
};
const lastUrl = () => String(fetchMock.mock.calls.at(-1)?.[0]);

it.each([['매칭', MatchingContent], ['양도', TransfersContent]])('마이페이지에서 열면 내 %s 글부터 보여준다', async (_, Content) => {
  open(Content, '?my=1');
  await waitFor(() => expect(lastUrl()).toContain('my=true'));
});

it.each([['매칭', MatchingContent], ['양도', TransfersContent]])('그냥 열거나 로그인하지 않았으면 전체 %s 글을 보여준다', async (_, Content) => {
  open(Content, '');
  await waitFor(() => expect(fetchMock).toHaveBeenCalled());
  expect(screen.getByRole('button', { name: /^전체 / })).toBeTruthy();
  user = null;
  open(Content, '?my=1');
  await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThan(1));
  expect(fetchMock.mock.calls.every(([url]) => !String(url).includes('my=true'))).toBe(true);
});

it('고른 조건과 쪽이 주소에 있으면 그대로 보여주고, 내 글로 바꾸면 첫 쪽부터 보여준다', async () => {
  open(MatchingContent, `?status=closed&district=${encodeURIComponent('중구')}&type=singles&page=2`);
  await waitFor(() => expect(lastUrl()).toContain('offset=20'));
  const query = new URL(lastUrl(), 'http://x').searchParams;
  expect([query.get('status'), query.get('district'), query.get('match_type')]).toEqual(['closed', '중구', 'singles']);
  fireEvent.click(screen.getByRole('button', { name: '내 매칭' }));
  await waitFor(() => expect(lastUrl()).toContain('my=true'));
  expect(lastUrl()).not.toContain('offset');
});

it('쪽을 넘기면 화면 맨 위로 올라간다', async () => {
  const scrollTo = vi.fn();
  vi.stubGlobal('scrollTo', scrollTo);
  fetchMock.mockImplementation(async () => Response.json({
    posts: [{ id: 'p', title: '같이 쳐요', play_date: '2099-01-10', play_time_start: '10:00', status: 'open', match_type: 'singles', district: '중구', accepted_count: 0, max_participants: 2, created_at: '2099-01-01T00:00:00Z' }], total: 45,
  }));
  open(MatchingContent, '');
  for (const name of ['다음', '이전']) {
    scrollTo.mockClear();
    fireEvent.click(await screen.findByRole('button', { name }));
    // 부드럽게 올리면 이미 받은 쪽이 바로 그려지면서 멈춘다.
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'instant' });
  }
});

it.each([['매칭', MatchingContent], ['양도', TransfersContent]])('로그인을 확인하는 동안 전체 목록이 비어 있어도 보던 내 %s 쪽을 잊지 않는다', async (_, Content) => {
  user = null;
  authLoading = true;
  window.history.replaceState(null, '', '/?my=1&page=2');
  const view = () => <SWRConfig value={{ provider: () => cache, dedupingInterval: 0 }}><Content /></SWRConfig>;
  const cache = new Map();
  const { rerender } = render(view());
  await waitFor(() => expect(fetchMock).toHaveBeenCalled());
  await act(async () => { await new Promise((done) => setTimeout(done, 50)); });
  user = { id: 'me' };
  authLoading = false;
  // 이 쪽에 글이 있어야 첫 쪽으로 돌아가지 않는다.
  fetchMock.mockImplementation(() => new Promise(() => {}));
  rerender(view());
  await waitFor(() => expect(lastUrl()).toContain('my=true'));
  expect(lastUrl()).toContain('offset=20');
  expect(window.location.search).toContain('page=2');
});
