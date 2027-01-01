import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from './AuthContext';

const m = vi.hoisted(() => ({
  signOut: vi.fn(), server: vi.fn(), browser: vi.fn(), forget: vi.fn(), clear: vi.fn(), reload: vi.fn(),
  auth: { notify: (() => {}) as (event: string, session: unknown) => void },
}));
vi.mock('@/lib/supabase', () => ({
  supabase: { auth: {
    getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }),
    onAuthStateChange: (callback: typeof m.auth.notify) => {
      m.auth.notify = callback;
      return { data: { subscription: { unsubscribe: () => {} } } };
    },
    signOut: m.signOut,
  } },
}));
vi.mock('@/lib/pushSubscriptionSync', () => ({ removePushFromServer: m.server, removePushFromBrowser: m.browser, forgetPushSync: m.forget }));
vi.mock('@/lib/signOutCleanup', () => ({ clearSignedInCaches: m.clear, reloadPage: m.reload }));

let result: { current: ReturnType<typeof useAuth> };
beforeEach(async () => {
  vi.clearAllMocks();
  ({ result } = renderHook(() => useAuth(), { wrapper: AuthProvider }));
  await waitFor(() => expect(result.current.user?.id).toBe('u1'));
});

it('cleans the device after signing out', async () => {
  m.signOut.mockResolvedValue({ error: null });
  await act(() => result.current.signOut());
  expect(m.server.mock.invocationCallOrder[0]).toBeLessThan(m.signOut.mock.invocationCallOrder[0]);
  expect(m.browser).toHaveBeenCalledWith('u1');
  expect(m.clear).toHaveBeenCalled();
  // 메모리에 남은 회원 데이터까지 비우도록, 정리가 모두 끝난 뒤 페이지를 새로 연다.
  expect(m.reload).toHaveBeenCalledTimes(1);
  expect(m.clear.mock.invocationCallOrder[0]).toBeLessThan(m.reload.mock.invocationCallOrder[0]);
});

it('keeps push working when sign-out fails', async () => {
  m.signOut.mockResolvedValue({ error: new Error('offline') });
  await expect(result.current.signOut()).rejects.toThrow('offline');
  expect(m.browser).not.toHaveBeenCalled();
  expect(m.forget).toHaveBeenCalled();
  expect(m.reload).not.toHaveBeenCalled();
});

it('keeps the same user object when the tab returns and the session is announced again', () => {
  const before = result.current.user;
  act(() => m.auth.notify('SIGNED_IN', { user: { id: 'u1' } }));
  expect(result.current.user).toBe(before);
});

it('ignores timestamps that change on every token refresh', () => {
  act(() => m.auth.notify('SIGNED_IN', { user: { id: 'u1', updated_at: 'a', identities: [{ id: 'i', last_sign_in_at: 'a' }] } }));
  const before = result.current.user;
  act(() => m.auth.notify('TOKEN_REFRESHED', { user: { id: 'u1', updated_at: 'b', identities: [{ id: 'i', last_sign_in_at: 'b' }] } }));
  expect(result.current.user).toBe(before);
});

it('follows changed details, another account and sign-out', () => {
  act(() => m.auth.notify('USER_UPDATED', { user: { id: 'u1', email: 'new@example.com' } }));
  expect(result.current.user?.email).toBe('new@example.com');
  act(() => m.auth.notify('SIGNED_IN', { user: { id: 'u2', email: 'new@example.com' } }));
  expect(result.current.user?.id).toBe('u2');
  act(() => m.auth.notify('SIGNED_OUT', null));
  expect(result.current.user).toBeNull();
});
