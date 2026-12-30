import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { syncPushSubscription } from './pushSubscriptionSync';

const DAY = 24 * 60 * 60 * 1000;
const browserSubscription = {
  toJSON: () => ({ endpoint: 'https://push.example/abc', keys: { p256dh: 'p', auth: 'a' } }),
};
let fetchMock: ReturnType<typeof vi.fn>;
let getSubscription: ReturnType<typeof vi.fn>;

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ now: new Date('2026-12-30T00:00:00Z') });
  fetchMock = vi.fn().mockResolvedValue({ ok: true });
  getSubscription = vi.fn().mockResolvedValue(browserSubscription);
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('Notification', { permission: 'granted' });
  vi.stubGlobal('PushManager', class {});
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { getRegistration: async () => ({ active: {}, pushManager: { getSubscription } }) },
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'serviceWorker');
});

describe('syncPushSubscription', () => {
  it('re-registers the subscription this browser still holds', async () => {
    await syncPushSubscription('u1');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/push/subscribe');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ endpoint: 'https://push.example/abc', keys: { p256dh: 'p', auth: 'a' } });
  });

  it('runs at most once a day per user', async () => {
    await syncPushSubscription('u1');
    await syncPushSubscription('u1');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(DAY + 1);
    await syncPushSubscription('u1');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('retries on the next load when the server refused', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false });
    await syncPushSubscription('u1');
    await syncPushSubscription('u1');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not hand a device over to another account', async () => {
    await syncPushSubscription('u1');
    await syncPushSubscription('u2');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['notifications are off', () => getSubscription.mockResolvedValue(null)],
    ['permission was withdrawn', () => vi.stubGlobal('Notification', { permission: 'denied' })],
  ])('does nothing when %s', async (_name, arrange) => {
    arrange();
    await syncPushSubscription('u1');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('never throws', async () => {
    fetchMock.mockRejectedValue(new Error('offline'));
    await expect(syncPushSubscription('u1')).resolves.toBeUndefined();
  });
});
