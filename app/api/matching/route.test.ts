// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const gte = vi.fn();
vi.mock('@/lib/rateLimit', () => ({ createRateLimiter: () => async () => ({ success: true, resetTime: 0 }) }));
vi.mock('@/lib/supabaseServer', () => {
  const query: Record<string, unknown> = {};
  for (const m of ['select', 'order', 'eq']) query[m] = () => query;
  query.gte = (...args: unknown[]) => {
    gte(...args);
    return query;
  };
  query.range = async () => ({ data: [], count: 0, error: null });
  const client = { from: () => query, auth: { getUser: async () => ({ data: { user: null } }) } };
  return { createServerSupabaseClient: async () => client, createAnonSupabaseClient: () => client };
});

afterEach(() => vi.useRealTimers());

it('lists posts from today in KST, not UTC', async () => {
  vi.useFakeTimers({ now: new Date('2026-12-31T23:30:00Z'), toFake: ['Date'] }); // 2027-01-01 08:30 KST
  const { GET } = await import('./route');
  const res = await GET(new NextRequest('http://localhost/api/matching'));
  expect(res.status).toBe(200);
  expect(gte).toHaveBeenCalledWith('play_date', '2027-01-01');
});
