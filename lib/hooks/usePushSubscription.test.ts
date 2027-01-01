import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user }) }));
const user = { id: 'b' };

import { usePushSubscription } from './usePushSubscription';

beforeEach(() => {
  vi.stubGlobal('PushManager', class {});
  vi.stubGlobal('Notification', { permission: 'granted' });
  const registration = { active: { scriptURL: 'http://x/sw-push.js' }, pushManager: { getSubscription: async () => ({ endpoint: 'e' }) } };
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { getRegistration: async () => registration } });
});
it.each([[200, 'sent'], [410, 'gone'], [429, 'limited'], [500, 'failed']])('sendTest asks for this device only and maps %s to %s', async (status, expected) => {
  const fetchMock = vi.fn(async () => new Response('{}', { status }));
  vi.stubGlobal('fetch', fetchMock);
  const { result } = renderHook(() => usePushSubscription());
  expect(await result.current.sendTest()).toBe(expected);
  expect(fetchMock).toHaveBeenCalledWith('/api/push/test', expect.objectContaining({ method: 'POST', body: '{"endpoint":"e"}' }));
  await waitFor(() => expect(result.current.isLoading).toBe(false));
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
