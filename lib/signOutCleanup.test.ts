import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { isPersonalApi } from './swCacheRules';
import { clearSignedInCaches } from './signOutCleanup';
import { removePushFromBrowser, removePushFromServer, syncPushSubscription } from './pushSubscriptionSync';

const endpoint = 'https://push.example/abc';
let fetchMock: ReturnType<typeof vi.fn>;
let unsubscribe: ReturnType<typeof vi.fn>;

beforeEach(() => {
  localStorage.clear();
  fetchMock = vi.fn().mockResolvedValue({ ok: true });
  unsubscribe = vi.fn().mockResolvedValue(true);
  vi.stubGlobal('fetch', fetchMock);
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { getRegistration: async () => ({ pushManager: { getSubscription: async () => ({ endpoint, unsubscribe, toJSON: () => ({ endpoint, keys: {} }) }) } }) },
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'serviceWorker');
});

it('drops cached responses and images but keeps the app shell', async () => {
  const names = ['apis', 'others', 'pages', 'external-images', 'next-image', 'static-js-assets', 'next-static-js-assets', 'serwist-precache-v2-https://x/'];
  const remove = vi.fn().mockResolvedValue(true);
  vi.stubGlobal('caches', { keys: async () => names, delete: remove });
  await clearSignedInCaches();
  expect(remove.mock.calls.map(([n]) => n)).toEqual(['apis', 'others', 'pages', 'external-images', 'next-image']);
});

it('does nothing where the Cache API is missing', async () => {
  await expect(clearSignedInCaches()).resolves.toBeUndefined();
});

const record = (userId: string) =>
  localStorage.setItem('push-subscription-sync', JSON.stringify({ userId, endpoint, syncedAt: 1 }));

it('removes the server row first and keeps the browser subscription until sign-out succeeds', async () => {
  record('u1');
  await removePushFromServer('u1');
  expect(fetchMock).toHaveBeenCalledWith('/api/push/subscribe', expect.objectContaining({ method: 'DELETE' }));
  expect(unsubscribe).not.toHaveBeenCalled();
  await removePushFromBrowser('u1');
  expect(unsubscribe).toHaveBeenCalled();
  expect(localStorage.getItem('push-subscription-sync')).toBeNull();
});

it('leaves a subscription another account turned on', async () => {
  record('other');
  await removePushFromServer('u1');
  await removePushFromBrowser('u1');
  expect(fetchMock).not.toHaveBeenCalled();
  expect(unsubscribe).not.toHaveBeenCalled();
  expect(localStorage.getItem('push-subscription-sync')).not.toBeNull();
});

it('never holds up sign-out for long', async () => {
  vi.useFakeTimers();
  fetchMock.mockReturnValue(new Promise(() => {}));
  const done = vi.fn();
  void removePushFromServer('u1').then(done);
  await vi.advanceTimersByTimeAsync(3500);
  expect(done).toHaveBeenCalled();
});

it('waits for a running re-registration so the row is not created again', async () => {
  vi.stubGlobal('Notification', { permission: 'granted' });
  vi.stubGlobal('PushManager', class {});
  const order: string[] = [];
  fetchMock.mockImplementation(async (_url, init) => {
    if (init.method === 'POST') await new Promise((r) => setTimeout(r, 20));
    order.push(init.method);
    return { ok: true };
  });
  void syncPushSubscription('u1');
  await removePushFromServer('u1');
  expect(order).toEqual(['POST', 'DELETE']);
});

it('stores only public API responses on the device', () => {
  for (const p of ['/api/tennis', '/api/weather', '/today']) expect(isPersonalApi(p)).toBe(false);
  for (const p of ['/api/profile/me', '/api/records', '/api/transfers/t1', '/api/alerts', '/api/anything-new']) expect(isPersonalApi(p)).toBe(true);
});
