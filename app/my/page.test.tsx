import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ showToast: vi.fn(), removeLocal: vi.fn(), error: null as unknown, user: { id: 'me', user_metadata: {}, app_metadata: {} } }));
vi.mock('next/dynamic', () => ({ default: () => () => null }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: m.user, loading: false }) }));
vi.mock('@/contexts/ThemeContext', () => ({ useTheme: () => ({ isNeoBrutalism: false }) }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ showToast: m.showToast }) }));
vi.mock('@/contexts/TennisDataContext', () => ({ useTennisData: () => ({ courts: [] }) }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, min: string) => min, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));
vi.mock('@/lib/hooks/useRecentCourts', () => ({ useRecentCourts: () => ({ recentCourts: [], clearRecentCourts: vi.fn(), isHydrated: true }) }));
vi.mock('@/lib/hooks/useMatchingPosts', () => ({ useMatchingPosts: () => ({ posts: [], total: 0 }) }));
vi.mock('@/lib/hooks/useTransfers', () => ({ useTransfers: () => ({ transfers: [], total: 0 }) }));
vi.mock('@/lib/supabase', () => ({
  supabase: { from: () => ({ delete: () => ({ eq: () => ({ in: async () => ({ error: m.error }) }) }) }) },
}));
vi.mock('@/hooks/useFavorites', async (original) => ({
  ...(await original<typeof import('@/hooks/useFavorites')>()),
  useFavorites: () => ({
    favorites: [{ id: 'f1', user_id: 'me', svc_id: 'S1', svc_name: '정릉테니스장', district: '성북구', place_name: null, created_at: '2026-12-01T00:00:00Z' }],
    loading: false, error: undefined, refetch: vi.fn(), removeLocal: m.removeLocal,
  }),
}));

import MyPage from './page';

it('즐겨찾기를 지우지 못하면 알려 준다', async () => {
  m.error = { message: 'x' };
  render(<MyPage />);
  fireEvent.click(screen.getByRole('button', { name: /즐겨찾기.*(삭제|제거|해제)/ }));
  await waitFor(() => expect(m.showToast).toHaveBeenCalledWith(expect.stringContaining('못했습니다'), 'error'));
  expect(m.removeLocal).not.toHaveBeenCalled();
});
