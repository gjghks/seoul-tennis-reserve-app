import { render, screen } from '@testing-library/react';
import { NextRequest } from 'next/server';
import { expect, it, vi } from 'vitest';

const insert = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' }, loading: false }) }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('@/contexts/ThemeContext', () => ({ useTheme: () => ({ isNeoBrutalism: false }) }));
vi.mock('@/lib/cn', () => ({
  useThemeClass: () => (_neo: string, minimal: string) => minimal,
  cn: (...v: unknown[]) => v.filter(Boolean).join(' '),
}));
const swrData: { current: unknown } = { current: { tournaments: [], total: 0 } };
vi.mock('swr', () => ({ default: () => ({ data: swrData.current, isLoading: false, error: undefined, mutate: vi.fn() }) }));
vi.mock('@/components/tournament/TournamentLifecycleDemo', () => ({ default: () => null }));
vi.mock('@/components/ui/KakaoShareButton', () => ({ default: () => null }));
vi.mock('@/components/ui/ShareButton', () => ({ default: () => null }));
vi.mock('@/lib/rateLimit', () => ({ createRateLimiter: () => async () => ({ success: true, resetTime: 0 }) }));
vi.mock('@/lib/supabaseServer', () => ({
  createServerSupabaseClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } }, error: null }) },
    from: () => ({ insert }),
  }),
}));

it('refuses to create a tournament through the API', async () => {
  const { POST } = await import('@/app/api/tournaments/route');
  const res = await POST(new NextRequest('http://localhost/api/tournaments', { method: 'POST', body: JSON.stringify({ title: 't' }) }));
  expect(res.status).toBe(503);
  expect((await res.json()).error).toContain('준비 중');
  expect(insert).not.toHaveBeenCalled();
});

it('shows a notice instead of the form on /tournaments/new', async () => {
  const { default: Page } = await import('./new/page');
  const { container } = render(<Page />);
  expect(screen.getByText(/준비 중/)).toBeInTheDocument();
  expect(container.querySelector('form')).toBeNull();
});

it('offers no way to start a tournament from the list', async () => {
  const { default: TournamentContent } = await import('@/components/tournament/TournamentContent');
  const { container } = render(<TournamentContent />);
  expect(container.querySelector('a[href*="/tournaments/new"]')).toBeNull();
  expect(screen.queryByText('새 대진표 만들기')).toBeNull();
  expect(screen.getByText(/준비 중/)).toBeInTheDocument();
});

it('tells the owner of an existing draft why it cannot proceed', async () => {
  swrData.current = {
    tournament: { id: 't1', creator_id: 'u1', title: '내 대회', status: 'draft', match_type: 'singles', format: 'single_elimination', scoring_format: 'games_6', max_participants: 8, play_date: null },
  };
  const { default: TournamentDetail } = await import('@/components/tournament/TournamentDetail');
  render(<TournamentDetail id="t1" />);
  expect(screen.getByText('내 대회')).toBeInTheDocument();
  expect(screen.getByText(/준비 중/)).toBeInTheDocument();
  expect(screen.queryByText('참가자 관리')).toBeNull();
});
