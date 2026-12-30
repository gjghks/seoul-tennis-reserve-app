// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const from = vi.fn();
const rpc = vi.fn();
const insert = vi.fn();
vi.mock('@/lib/rateLimit', () => ({ createRateLimiter: () => async () => ({ success: true, resetTime: 0 }) }));
vi.mock('@/lib/supabaseServer', () => ({
  createServerSupabaseClient: async () => ({ from, rpc, auth: { getUser: async () => ({ data: { user: { id: 'me' } }, error: null }) } }),
}));

import { POST } from './route';

beforeEach(() => {
  vi.clearAllMocks();
  insert.mockReturnValue({ select: () => ({ single: async () => ({ data: { id: 'r1' }, error: null }) }) });
  from.mockReturnValue({ insert });
});

it('only saves the record and leaves the ladder rating to the database', async () => {
  const res = await POST(
    new NextRequest('http://localhost/api/records', {
      method: 'POST',
      body: JSON.stringify({
        played_at: '2027-01-01T10:00:00+09:00', court_name: 'c', match_type: 'singles', match_format: '6game_1set',
        score: { sets: [{ my: 6, opp: 3 }] }, result: 'win', ladder_rated: true,
      }),
    })
  );
  expect(res.status).toBe(201);
  expect(await res.json()).toEqual({ record: { id: 'r1' } });
  expect(from.mock.calls).toEqual([['game_records']]);
  expect(insert.mock.calls[0][0][0]).not.toHaveProperty('ladder_rated');
  expect(rpc).not.toHaveBeenCalled();
});
