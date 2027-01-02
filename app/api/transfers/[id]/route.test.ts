// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const update = vi.fn();
const inFilter = vi.fn();
const push = vi.fn();
let existing: object;
let accepted: { buyer_id: string } | null;
let saved: { data: unknown; error: { code: string } | null };
vi.mock('@/lib/rateLimit', () => ({ createRateLimiter: () => async () => ({ success: true, resetTime: 0 }) }));
vi.mock('@/lib/pushNotification', () => ({ sendPushToUser: (...args: unknown[]) => push(...args) }));
vi.mock('@/lib/postContacts', async (original) => ({ ...(await original<object>()), readContact: vi.fn(), writeContact: vi.fn() }));
vi.mock('@/lib/supabaseServer', () => ({
  createServerSupabaseClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'me' } }, error: null }) },
    from: () => ({
      select: () => ({ eq: () => ({ single: async () => ({ data: existing }), eq: () => ({ maybeSingle: async () => ({ data: accepted }) }) }) }),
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
  existing = { seller_id: 'me', original_price: 10000, asking_price: 8000, is_free: false };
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

it.each([{ asking_price: 10001 }, { original_price: 7000 }, { original_price: 5000, asking_price: 6000 }, { original_price: 0 }])(
  'refuses an edit that puts the price above the original, counting the saved values (%j)',
  async (price) => {
    expect((await put(price)).status).toBe(400);
    expect(update).not.toHaveBeenCalled();
  },
);

it('does not let a free transfer become a paid one above the original', async () => {
  existing = { seller_id: 'me', original_price: 0, asking_price: 0, is_free: true };
  expect((await put({ is_free: false, asking_price: 5000 })).status).toBe(400);
  expect((await put({ asking_price: 5000 })).status).toBe(200);
  expect(update.mock.calls[0][0]).toMatchObject({ asking_price: 0 });
});

it('saves an allowed price, and lets an old post above the original still be closed', async () => {
  expect((await put({ asking_price: 9000 })).status).toBe(200);
  existing = { seller_id: 'me', original_price: 1000, asking_price: 8000, is_free: false };
  expect((await put({ status: 'cancelled' })).status).toBe(200);
});

it.each([{ asking_price: null }, { original_price: null }, { is_free: null }])('refuses an empty price with a reason, not a server error (%j)', async (price) => {
  expect((await put(price)).status).toBe(400);
  expect(update).not.toHaveBeenCalled();
});

it('날짜를 바꿀 때는 달력에 있는 날짜만 받는다', async () => {
  expect((await put({ play_date: '202701-10-02' })).status).toBe(400);
  expect(update).not.toHaveBeenCalled();
  expect((await put({ play_date: '2027-01-10' })).status).toBe(200);
});
