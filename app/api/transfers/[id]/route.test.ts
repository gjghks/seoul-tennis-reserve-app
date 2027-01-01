// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const update = vi.fn();
const inFilter = vi.fn();
const push = vi.fn();
let accepted: { buyer_id: string } | null;
let saved: { data: unknown; error: { code: string } | null };
vi.mock('@/lib/rateLimit', () => ({ createRateLimiter: () => async () => ({ success: true, resetTime: 0 }) }));
vi.mock('@/lib/pushNotification', () => ({ sendPushToUser: (...args: unknown[]) => push(...args) }));
vi.mock('@/lib/postContacts', async (original) => ({ ...(await original<object>()), readContact: vi.fn(), writeContact: vi.fn() }));
vi.mock('@/lib/supabaseServer', () => ({
  createServerSupabaseClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'me' } }, error: null }) },
    from: () => ({
      select: () => ({ eq: () => ({ single: async () => ({ data: { seller_id: 'me' } }), eq: () => ({ maybeSingle: async () => ({ data: accepted }) }) }) }),
      update: (row: unknown) => {
        update(row);
        const query = { eq: () => query, in: (...args: unknown[]) => { inFilter(...args); return query; }, select: () => ({ single: async () => saved }) };
        return query;
      },
    }),
  }),
}));

import { PUT } from './route';

const put = (body: object) =>
  PUT(new NextRequest('http://localhost/api/transfers/t', { method: 'PUT', body: JSON.stringify(body) }), { params: Promise.resolve({ id: 't' }) });

beforeEach(() => {
  vi.clearAllMocks();
  saved = { data: { id: 't' }, error: null };
  accepted = null;
});

it.each(['available', 'reserved', 'expired', null])('does not let the seller set status %s', async (status) => {
  expect((await put({ status })).status).toBe(400);
  expect(update).not.toHaveBeenCalled();
});

it('finishes only a transfer that is still open', async () => {
  expect((await put({ status: 'completed' })).status).toBe(200);
  expect(inFilter).toHaveBeenCalledWith('status', ['available', 'reserved']);
  saved = { data: null, error: { code: 'PGRST116' } };
  expect((await put({ status: 'cancelled' })).status).toBe(409);
});

it('never writes a buyer to the public post', async () => {
  await put({ title: '제목', buyer_id: 'b', buyer_name: '홍길동' });
  expect(Object.keys(update.mock.calls[0][0]).sort()).toEqual(['title', 'updated_at']);
  expect(inFilter).not.toHaveBeenCalled();
});

it('tells the accepted buyer when the seller cancels, and nobody otherwise', async () => {
  await put({ status: 'cancelled' });
  accepted = { buyer_id: 'buyer' };
  await put({ status: 'completed' });
  expect(push).not.toHaveBeenCalled();
  await put({ status: 'cancelled' });
  expect(push).toHaveBeenCalledWith('buyer', expect.objectContaining({ title: '양도 취소' }));
});

it('does not let the seller erase the contact', async () => {
  const res = await put({ title: '제목', contact_info: ' ' });
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ error: '연락처를 입력해주세요.' });
  expect(update).not.toHaveBeenCalled();
});
