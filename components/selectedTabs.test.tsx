import { render, screen } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams(window.location.search) }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, min: string) => min, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));
vi.mock('react-simple-pull-to-refresh', () => ({ default: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' }, loading: false }) }));
vi.mock('@/contexts/ThemeContext', () => ({ useTheme: () => ({ isNeoBrutalism: false }) }));
vi.mock('@/components/profile/ProfileGate', () => ({ default: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('@/lib/hooks/useEloHistory', () => ({ useEloHistory: () => ({ history: [], mutate: vi.fn() }) }));
vi.mock('@/lib/hooks/useLadderProfile', () => ({ useLadderProfile: () => ({ profile: null, isLoading: false, mutate: vi.fn() }) }));

import LadderContent from '@/components/ladder/LadderContent';
import MatchingContent from '@/components/matching/MatchingContent';
import TransfersContent from '@/components/transfers/TransfersContent';

beforeEach(() => vi.stubGlobal('fetch', vi.fn(async () => Response.json({ posts: [], transfers: [], players: [], total: 0 }))));
afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

// bg-gray-900은 어두운 화면의 바탕과 거의 같은 색이라, 고른 버튼이 사라져 보인다.
it.each([
  ['전체 매칭', MatchingContent, ''],
  ['내 매칭', MatchingContent, '?my=1'],
  ['전체 양도', TransfersContent, ''],
  ['내 양도', TransfersContent, '?my=1'],
  ['전체', TransfersContent, ''],
  ['송파구', TransfersContent, `?district=${encodeURIComponent('송파구')}`],
  ['단식', LadderContent, ''],
])('미니멀 테마의 어두운 화면에서도 고른 %s 버튼이 바탕과 구분된다', async (name, Content, query) => {
  window.history.replaceState(null, '', `/${query}`);
  render(<SWRConfig value={{ provider: () => new Map() }}><Content /></SWRConfig>);
  expect(await screen.findByRole('button', { name })).toHaveClass('bg-gray-900', 'dark:bg-slate-100', 'dark:text-gray-900');
});
