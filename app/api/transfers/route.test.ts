// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/rateLimit', () => ({ createRateLimiter: () => async () => ({ success: true, resetTime: 0 }) }));
vi.mock('@/lib/supabaseServer', () => {
  const query: Record<string, unknown> = {};
  for (const m of ['select', 'order', 'eq', 'or']) query[m] = () => query;
  query.range = async () => ({ data: null, count: null, error: { code: 'PGRST103', message: 'Requested range not satisfiable' } });
  // 관심 표시 목록 조회는 range 없이 바로 기다린다.
  query.then = (resolve: (v: unknown) => void) => resolve({ data: [], error: null });
  return { createServerSupabaseClient: async () => ({ from: () => query, auth: { getUser: async () => ({ data: { user: { id: 'me' } }, error: null }) } }) };
});

import { GET } from './route';

it.each(['', '&my=true'])('answers a page beyond the end with an empty list, not an error (%s)', async (extra) => {
  const res = await GET(new NextRequest(`http://localhost/api/transfers?offset=20${extra}`));
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ transfers: [], total: 0 });
});
