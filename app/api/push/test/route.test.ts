import { NextRequest } from 'next/server';
import { beforeEach, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ user: { id: 'u1' } as { id: string } | null, row: vi.fn(), filters: [] as unknown[][], send: vi.fn() }));
vi.mock('@/lib/supabaseServer', () => ({
  createServerSupabaseClient: async () => ({
    auth: { getUser: async () => ({ data: { user: m.user } }) },
    from: () => {
      const query = { select: () => query, eq: (...args: unknown[]) => { m.filters.push(args); return query; }, maybeSingle: m.row };
      return query;
    },
  }),
}));
vi.mock('@/lib/webPush', () => ({
  getWebPush: () => ({ sendNotification: m.send }),
  isSubscriptionGone: (error: { statusCode?: number }) => error?.statusCode === 410,
}));
import { POST } from './route';

let ip = 0;
const call = (body: unknown = { endpoint: 'https://fcm.googleapis.com/a' }, from = `10.0.0.${++ip}`) =>
  POST(new NextRequest('http://x/api/push/test', { method: 'POST', body: JSON.stringify(body), headers: { 'cf-connecting-ip': from } }));

beforeEach(() => {
  m.user = { id: 'u1' };
  m.filters.length = 0;
  m.row.mockReset().mockResolvedValue({ data: { endpoint: 'https://fcm.googleapis.com/a', keys_p256dh: 'p', keys_auth: 'a' }, error: null });
  m.send.mockReset().mockResolvedValue({});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

it('이 기기에만, 본인이 등록한 것일 때만 보낸다', async () => {
  expect((await call()).status).toBe(200);
  expect(m.filters).toEqual([['user_id', 'u1'], ['endpoint', 'https://fcm.googleapis.com/a']]);
  expect(m.send).toHaveBeenCalledTimes(1);
  expect(m.send.mock.calls[0][0]).toEqual({ endpoint: 'https://fcm.googleapis.com/a', keys: { p256dh: 'p', auth: 'a' } });
});

it('로그인하지 않았거나 기기 주소가 없으면 보내지 않는다', async () => {
  expect((await call({})).status).toBe(400);
  expect((await call(null)).status).toBe(400);
  m.user = null;
  expect((await call()).status).toBe(401);
  expect(m.send).not.toHaveBeenCalled();
});

it('등록이 없거나 만료됐으면 410, 그 밖의 실패는 502', async () => {
  m.send.mockRejectedValue({ statusCode: 410 });
  expect((await call()).status).toBe(410);
  m.send.mockRejectedValue(new Error('timeout'));
  expect((await call()).status).toBe(502);
  m.row.mockResolvedValue({ data: null, error: null });
  expect((await call()).status).toBe(410);
});

it('1분에 5번까지만 보낸다', async () => {
  const codes = [];
  for (let i = 0; i < 6; i++) codes.push((await call(undefined, '10.1.1.1')).status);
  expect(codes).toEqual([200, 200, 200, 200, 200, 429]);
});
