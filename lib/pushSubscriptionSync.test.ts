import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { forgetPushResume, needsPushResume, removePushFromBrowser, removePushFromServer, syncPushSubscription } from './pushSubscriptionSync';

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

describe('로그아웃했던 회원이 다시 로그인', () => {
  let held: boolean;
  const subscribe = vi.fn();
  const unsubscribe = vi.fn();
  const RESUME = 'push-resume-users';
  const methods = () => fetchMock.mock.calls.map(([, init]) => init.method);
  const signOut = async (userId: string) => {
    await removePushFromServer(userId);
    await removePushFromBrowser(userId);
  };

  beforeEach(() => {
    vi.useRealTimers();
    held = true;
    const sub = { ...browserSubscription, endpoint: 'https://push.example/abc', unsubscribe };
    unsubscribe.mockReset().mockImplementation(async () => { held = false; return true; });
    subscribe.mockReset().mockImplementation(async () => { held = true; return sub; });
    vi.stubEnv('NEXT_PUBLIC_VAPID_PUBLIC_KEY', 'AAAA');
    const registration = { active: { scriptURL: 'http://x/sw-push.js' }, pushManager: { getSubscription: async () => (held ? sub : null), subscribe } };
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { getRegistration: async () => registration } });
  });
  afterEach(() => vi.unstubAllEnvs());

  it('같은 회원이면 알림을 다시 켜고, 사이에 로그인한 다른 회원은 켜지 않는다', async () => {
    await syncPushSubscription('kakao');
    await signOut('kakao');
    expect(held).toBe(false);

    await syncPushSubscription('google');
    await signOut('google');
    expect(subscribe).not.toHaveBeenCalled();
    expect(needsPushResume('google')).toBe(false);

    fetchMock.mockClear();
    const changed = vi.fn();
    window.addEventListener('push-subscription-change', changed);
    await syncPushSubscription('kakao');
    window.removeEventListener('push-subscription-change', changed);
    expect(subscribe).toHaveBeenCalledTimes(1);
    expect(methods()).toEqual(['POST']);
    expect(changed).toHaveBeenCalled();
    expect(needsPushResume('kakao')).toBe(false);
  });

  it('알림을 끈 채 로그아웃했거나 직접 해제했으면 켜지 않는다', async () => {
    held = false;
    await signOut('u1');
    await syncPushSubscription('u1');
    expect(subscribe).not.toHaveBeenCalled();

    held = true;
    await signOut('u1');
    forgetPushResume('u1');
    await syncPushSubscription('u1');
    expect(subscribe).not.toHaveBeenCalled();
  });

  it('서버 등록에 실패하면 브라우저 구독을 되돌리고 다음에 다시 시도한다', async () => {
    await syncPushSubscription('u1');
    await signOut('u1');
    fetchMock.mockResolvedValueOnce({ ok: false });
    const heldWhenTold: boolean[] = [];
    const listen = () => heldWhenTold.push(held);
    window.addEventListener('push-subscription-change', listen);
    await syncPushSubscription('u1');
    window.removeEventListener('push-subscription-change', listen);
    expect(heldWhenTold).toEqual([false]); // 그사이 열린 화면이 켜진 것으로 남지 않게 한다
    expect(held).toBe(false);
    expect(needsPushResume('u1')).toBe(true);
    await syncPushSubscription('u1');
    expect(held).toBe(true);
    expect(needsPushResume('u1')).toBe(false);
  });

  it('브라우저가 막으면(사용자가 눌러야 하는 경우) 표시를 남겨 안내할 수 있게 한다', async () => {
    await syncPushSubscription('u1');
    await signOut('u1');
    subscribe.mockRejectedValue(new DOMException('user gesture', 'NotAllowedError'));
    await syncPushSubscription('u1');
    expect(needsPushResume('u1')).toBe(true);
  });

  it('기기에 남기는 회원은 최근 5명까지이고, 깨진 값은 무시한다', async () => {
    for (let i = 1; i <= 6; i++) { held = true; localStorage.removeItem('push-subscription-sync'); await signOut(`u${i}`); }
    expect(JSON.parse(localStorage.getItem(RESUME)!)).toEqual(['u2', 'u3', 'u4', 'u5', 'u6']);
    for (const broken of ['{', '{"a":1}', 'null', '"u1"']) {
      localStorage.setItem(RESUME, broken);
      expect(needsPushResume('u1')).toBe(false);
    }
  });
});
