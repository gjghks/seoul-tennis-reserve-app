// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const upsert = vi.fn();
vi.mock('@/lib/rateLimit', () => ({ createRateLimiter: () => async () => ({ success: true, resetTime: 0 }) }));
vi.mock('@/lib/supabaseServer', () => ({
  createServerSupabaseClient: async () => ({ from: () => ({ upsert }), auth: { getUser: async () => ({ data: { user: { id: 'me' } }, error: null }) } }),
}));

import { PUT } from './route';

const put = async (body: object) => {
  const res = await PUT(new NextRequest('http://localhost/api/profile/tennis', { method: 'PUT', body: JSON.stringify(body) }));
  expect(res.status).toBe(200);
  const { updated_at, ...row } = upsert.mock.calls[0][0];
  expect(updated_at).toBeTruthy();
  return row;
};

beforeEach(() => {
  upsert.mockReset().mockReturnValue({ select: () => ({ single: async () => ({ data: {}, error: null }) }) });
});

it('writes only the fields that were sent', async () => {
  expect(await put({ ntrp_rating: 3 })).toEqual({ user_id: 'me', ntrp_rating: 3 });
});

it('still clears a field sent as null or empty', async () => {
  expect(await put({ career_years: null, skill_level: '', age_group: '30s' })).toEqual({ user_id: 'me', career_years: null, skill_level: null, age_group: '30s' });
});
