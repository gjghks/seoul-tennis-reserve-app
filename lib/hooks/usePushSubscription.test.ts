import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user }) }));
const user = { id: 'b' };

import { usePushSubscription } from './usePushSubscription';

beforeEach(() => {
  vi.stubGlobal('PushManager', class {});
  vi.stubGlobal('Notification', { permission: 'granted' });
  const registration = { active: {}, pushManager: { getSubscription: async () => ({ endpoint: 'e' }) } };
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { getRegistration: async () => registration } });
});
afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'serviceWorker');
});

it.each([['b', true], ['a', false]])('with a browser subscription registered by %s, account b sees push on = %s', async (userId, on) => {
  localStorage.setItem('push-subscription-sync', JSON.stringify({ userId, endpoint: 'e', syncedAt: 1 }));
  const { result } = renderHook(() => usePushSubscription());
  await waitFor(() => expect(result.current.isLoading).toBe(false));
  expect(result.current.isSubscribed).toBe(on);
});
