import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from './AuthContext';

const m = vi.hoisted(() => ({
  signOut: vi.fn(), server: vi.fn(), browser: vi.fn(), forget: vi.fn(), clear: vi.fn(),
}));
vi.mock('@/lib/supabase', () => ({
  supabase: { auth: {
    getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    signOut: m.signOut,
  } },
}));
vi.mock('@/lib/pushSubscriptionSync', () => ({ removePushFromServer: m.server, removePushFromBrowser: m.browser, forgetPushSync: m.forget }));
vi.mock('@/lib/signOutCleanup', () => ({ clearSignedInCaches: m.clear }));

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
});

it('keeps push working when sign-out fails', async () => {
  m.signOut.mockResolvedValue({ error: new Error('offline') });
  await expect(result.current.signOut()).rejects.toThrow('offline');
  expect(m.browser).not.toHaveBeenCalled();
  expect(m.forget).toHaveBeenCalled();
});
