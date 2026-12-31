// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const upsert = vi.fn(async () => ({ error: null }));
const getUser = vi.fn();
vi.mock('@/lib/rateLimit', () => ({ createRateLimiter: () => async () => ({ success: true, resetTime: 0 }) }));
vi.mock('@/lib/supabaseServer', () => ({
  createServerSupabaseClient: async () => ({ auth: { getUser } }),
  createServiceRoleClient: () => ({ from: () => ({ upsert }) }),
}));

import { POST } from './route';

const post = (endpoint: string) =>
  POST(new NextRequest('http://localhost/api/push/subscribe', { method: 'POST', body: JSON.stringify({ endpoint, keys: { p256dh: 'p', auth: 'a' }, user_id: 'other' }) }));

beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ data: { user: { id: 'me' } } });
});

it('moves the browser subscription to the signed-in user, whoever registered it before', async () => {
  expect((await post('https://fcm.googleapis.com/fcm/send/abc')).status).toBe(200);
  expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ user_id: 'me' }), { onConflict: 'endpoint' });
});

it('refuses an address that is not a push service', async () => {
  expect((await post('http://127.0.0.1:3000/api/x')).status).toBe(400);
  expect(upsert).not.toHaveBeenCalled();
});

it('requires a login', async () => {
  getUser.mockResolvedValue({ data: { user: null } });
  expect((await post('https://fcm.googleapis.com/fcm/send/abc')).status).toBe(401);
  expect(upsert).not.toHaveBeenCalled();
});
