import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ query: '', signIn: vi.fn(async () => ({ error: null })), replace: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: state.replace, push: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(state.query),
}));
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { signInWithOAuth: state.signIn } } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: null, loading: false }) }));
vi.mock('@/contexts/ThemeContext', () => ({ useTheme: () => ({ isNeoBrutalism: false }) }));
vi.mock('@/lib/cn', () => ({ useThemeClass: () => (_: string, minimal: string) => minimal, cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));

import LoginPage from './page';

const start = async (query: string, button = /카카오로 계속하기/) => {
  state.query = query;
  const view = render(<LoginPage />);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: button })); });
  expect(state.signIn).toHaveBeenCalled();
  view.unmount();
  return localStorage.getItem('auth_redirect');
};

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

it('가려던 화면을 기억한다', async () => {
  expect(await start('redirect=%2Fmatching%2Fnew')).toBe('/matching/new');
});

it('그만둔 로그인의 화면을 다음 로그인에 쓰지 않는다', async () => {
  await start('redirect=%2Fmatching%2Fnew');
  expect(await start('')).toBeNull();
});

it.each(['error=access_denied', 'error=auth_error'])('실패한 뒤(%s) 다시 시도하면 원래 가려던 화면을 유지한다', async (query) => {
  await start('redirect=%2Fmatching%2Fnew');
  expect(await start(query, /Google/i)).toBe('/matching/new');
});

it('새로 받은 화면이 이전 화면보다 먼저다', async () => {
  await start('redirect=%2Fmatching%2Fnew');
  expect(await start('redirect=%2Fmy')).toBe('/my');
  expect(await start('redirect=%2F%2Fevil.example')).toBeNull();
});
