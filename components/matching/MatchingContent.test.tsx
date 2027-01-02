import { render, screen, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import TransfersContent from '@/components/transfers/TransfersContent';
import MatchingContent from './MatchingContent';

let user: { id: string } | null;
vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams(window.location.search) }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (neo: string) => neo, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user }) }));
vi.mock('@/components/profile/ProfileGate', () => ({ default: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('@/components/ui/Skeleton', () => ({ default: () => null }));

const fetchMock = vi.fn();
beforeEach(() => {
  user = { id: 'me' };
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
