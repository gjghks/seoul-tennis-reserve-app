// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const rpc = vi.fn();
const push = vi.fn();
vi.mock('@/lib/rateLimit', () => ({ createRateLimiter: () => async () => ({ success: true, resetTime: 0 }) }));
vi.mock('@/lib/pushNotification', () => ({ sendPushToUser: (...args: unknown[]) => push(...args) }));
vi.mock('@/lib/supabaseServer', () => ({
  createServerSupabaseClient: async () => ({ rpc, auth: { getUser: async () => ({ data: { user: { id: 'me' } }, error: null }) } }),
}));

import { DELETE, PATCH } from './route';

const url = 'http://localhost/api/transfers/t/interest';
const context = { params: Promise.resolve({ id: 't' }) };
const decide = (status: string) =>
  PATCH(new NextRequest(url, { method: 'PATCH', body: JSON.stringify({ interest_id: 'i', status }) }), context);
const withdraw = () => DELETE(new NextRequest(url, { method: 'DELETE' }), context);

beforeEach(() => {
  vi.clearAllMocks();
});

it.each([
  ['accepted', false, '✅ 양도 수락'],
  ['rejected', false, '양도 거절'],
  ['rejected', true, '양도 수락 취소'],
])('%s (was accepted: %s) tells the buyer "%s"', async (status, wasAccepted, title) => {
  rpc.mockResolvedValue({ data: { buyer_id: 'buyer', was_accepted: wasAccepted }, error: null });
  expect((await decide(status)).status).toBe(200);
  expect(rpc).toHaveBeenCalledWith('transfer_decide_interest', { p_transfer: 't', p_interest: 'i', p_status: status });
  expect(push).toHaveBeenCalledWith('buyer', expect.objectContaining({ title }));
});

it.each([['taken', 409], ['decided', 409], ['not_open', 409], ['not_found', 404], ['connection lost', 500]])(
  'answers %s with %i and sends no push', async (message, status) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    rpc.mockResolvedValue({ data: null, error: { message } });
    const res = await decide('accepted');
    expect(res.status).toBe(status);
    expect((await res.json()).error).not.toContain(message);
    expect(push).not.toHaveBeenCalled();
  });

it('tells the seller only when an accepted buyer withdraws', async () => {
  rpc.mockResolvedValue({ data: null, error: null });
  expect((await withdraw()).status).toBe(200);
  expect(push).not.toHaveBeenCalled();
  rpc.mockResolvedValue({ data: 'seller', error: null });
  await withdraw();
  expect(push).toHaveBeenCalledWith('seller', expect.objectContaining({ title: '양도 철회' }));
});
