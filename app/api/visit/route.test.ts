// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

type Result = { data: unknown; error: { code: string } | null };
const db = vi.hoisted(() => ({ today: {} as unknown, all: {} as unknown, rpc: {} as unknown }));
vi.mock('@/lib/rateLimit', () => ({ createRateLimiter: () => async () => ({ success: true, resetTime: 0 }) }));
vi.mock('@/lib/supabaseServer', () => ({
  createAnonSupabaseClient: () => ({
    from: () => ({ select: () => Object.assign(Promise.resolve(db.all), { eq: () => ({ single: async () => db.today, maybeSingle: async () => db.today }) }) }),
    rpc: async () => db.rpc,
  }),
}));

import { GET, POST } from './route';

const ok = (data: unknown): Result => ({ data, error: null });
const failed: Result = { data: null, error: { code: '08006' } };
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  db.today = ok({ visit_count: 2 });
  db.all = ok([{ visit_count: 2 }, { visit_count: 5 }]);
});

it('오늘과 전체 방문자 수를 준다', async () => {
  expect(await (await GET()).json()).toEqual({ today: 2, total: 7 });
  db.today = ok(null); // 오늘 첫 방문 전
  expect(await (await GET()).json()).toEqual({ today: 0, total: 7 });
});

it.each(['today', 'all'] as const)('%s 조회에 실패하면 0명이라고 하지 않고, 실패를 저장해 두지 않는다', async (which) => {
  db[which] = failed;
  const res = await GET();
  expect(res.status).toBe(500);
  expect(res.headers.get('cache-control') ?? '').not.toContain('s-maxage');
});

it.each([[null], [{ today: 1 }]])('방문을 기록했지만 숫자가 %j이면 오류로 답한다', async (data) => {
  db.rpc = ok(data);
  expect((await POST(new NextRequest('http://localhost/api/visit', { method: 'POST' }))).status).toBe(500);
});
