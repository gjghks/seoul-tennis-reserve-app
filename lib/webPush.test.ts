// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { getWebPush, isPushEndpoint } from './webPush';

it.each([
  'https://fcm.googleapis.com/fcm/send/abc',
  'https://updates.push.services.mozilla.com/wpush/v2/abc',
  'https://web.push.apple.com/abc',
  'https://wns2-pn1p.notify.windows.com/w/?token=abc',
])('accepts the push service %s', (endpoint) => expect(isPushEndpoint(endpoint)).toBe(true));

it.each([
  'http://fcm.googleapis.com/fcm/send/abc',
  'https://127.0.0.1/x',
  'https://169.254.169.254/opc/v2/instance/',
  'https://fcm.googleapis.com.evil.example/x',
  'https://evilpush.apple.com.example/x',
  'https://xpush.apple.com/x',
  'https://fcm.googleapis.com:8443/x',
  'https://fcm.googleapis.com@127.0.0.1/x',
  'https://127.0.0.1;.fcm.googleapis.com/x', // url.parse(web-push)는 127.0.0.1로 읽는다
  "https://127.0.0.1'.fcm.googleapis.com/x",
  'https://127.0.0.1`.fcm.googleapis.com/x',
  'https://127.0.0.1{.fcm.googleapis.com/x',
  'https://127.0.0.1\t.fcm.googleapis.com/x',
  'not a url',
])('refuses %s', (endpoint) => expect(isPushEndpoint(endpoint)).toBe(false));

it('never sends to a stored address that is not a push service', async () => {
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = 'BHc7ZHs8VNPb0nQzEYNQnVbQ7hBQFVsXYDXBPyqGVZ_7n6JZ0q3o5rGp0r2m7g8L0R6vJ9yq2N0uB1c8zv5kq3E';
  process.env.VAPID_PRIVATE_KEY = 'x';
  const webpush = (await import('web-push')).default;
  webpush.setVapidDetails = () => {};
  await expect(
    getWebPush().sendNotification({ endpoint: 'https://127.0.0.1/x', keys: { p256dh: 'p', auth: 'a' } }, '{}')
  ).rejects.toThrow('Unknown push service');
});

it('gives up on a push service that never answers', async () => {
  vi.useFakeTimers();
  const webpush = (await import('web-push')).default;
  webpush.setVapidDetails = () => {};
  vi.spyOn(webpush, 'sendNotification').mockReturnValue(new Promise(() => {}));
  const sent = expect(
    getWebPush().sendNotification({ endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'p', auth: 'a' } }, '{}')
  ).rejects.toThrow('Push service timed out');
  await vi.advanceTimersByTimeAsync(10_000);
  await sent;
  vi.useRealTimers();
});

it('passes on how long a push stays true', async () => {
  const webpush = (await import('web-push')).default;
  webpush.setVapidDetails = () => {};
  const send = vi.spyOn(webpush, 'sendNotification').mockResolvedValue({} as never);
  await getWebPush().sendNotification({ endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'p', auth: 'a' } }, '{}', { TTL: 3600, urgency: 'high' });
  expect(send.mock.lastCall?.[2]).toMatchObject({ TTL: 3600, urgency: 'high' });
});
