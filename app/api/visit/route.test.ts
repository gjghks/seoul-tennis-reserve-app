// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

type Result = { data: unknown; error: { code: string } | null };
const db = vi.hoisted(() => ({ get_visit_counts: {} as unknown, increment_site_visit: {} as unknown }));
vi.mock('@/lib/rateLimit', () => ({ createRateLimiter: () => async () => ({ success: true, resetTime: 0 }) }));
vi.mock('@/lib/supabaseServer', () => ({
  createAnonSupabaseClient: () => ({
    rpc: async (name: keyof typeof db) => db[name],
  }),
}));

import { GET, POST } from './route';

const ok = (data: unknown): Result => ({ data, error: null });
const failed: Result = { data: null, error: { code: '08006' } };
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  db.get_visit_counts = ok({ today: 2, total: 7 });
});

it('오늘과 전체 방문자 수를 준다', async () => {
  expect(await (await GET()).json()).toEqual({ today: 2, total: 7 });
});

it.each([['조회 실패', failed], ['빈 응답', ok(null)]])('%s이면 0명이라고 하지 않고, 실패를 저장해 두지 않는다', async (_, result) => {
  db.get_visit_counts = result;
  const res = await GET();
  expect(res.status).toBe(500);
  expect(res.headers.get('cache-control') ?? '').not.toContain('s-maxage');
});

it.each([[null], [{ today: 1 }]])('방문을 기록했지만 숫자가 %j이면 오류로 답한다', async (data) => {
  db.increment_site_visit = ok(data);
  expect((await POST(new NextRequest('http://localhost/api/visit', { method: 'POST' }))).status).toBe(500);
});
